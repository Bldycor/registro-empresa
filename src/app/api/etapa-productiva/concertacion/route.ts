import { requireApiUser } from "@/lib/auth-guards";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ConcertacionSchema } from "@/lib/validations";
import { rangesOverlap } from "@/lib/time";
import { sendCitacionEmail } from "@/lib/mailer";
import { getVideoConferenceUrl } from "@/lib/video";
import { cambioDeHorario } from "@/lib/citacion-correo";
import { destinatariosReunion } from "@/lib/reuniones";
import {
  isGoogleCalendarConfigured,
  createCalendarMeetEvent,
  updateCalendarMeetEvent,
} from "@/lib/google-calendar";

function toDateOnly(fecha: string) {
  return new Date(`${fecha}T00:00:00.000Z`);
}

export async function GET() {
  const { user: sesion, response } = await requireApiUser(["APRENDIZ"]);
  if (!sesion) return response;

  const concertacion = await prisma.concertacionFuncion.findUnique({
    where: { userId: sesion.id },
  });

  return NextResponse.json({
    concertacion: concertacion
      ? {
          fecha: concertacion.fecha.toISOString().slice(0, 10),
          horaInicio: concertacion.horaInicio,
          horaFin: concertacion.horaFin,
          videollamadaUrl: concertacion.videollamadaUrl,
        }
      : null,
  });
}

export async function POST(request: Request) {
  const { user: sesion, response } = await requireApiUser(["APRENDIZ"]);
  if (!sesion) return response;

  const body = await request.json();
  const parsed = ConcertacionSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const { fecha, horaInicio, horaFin } = parsed.data;
  const fechaDate = toDateOnly(fecha);

  const [citasDelDia, existing, user, companyProfile] = await Promise.all([
    prisma.concertacionFuncion.findMany({
      where: { fecha: fechaDate, userId: { not: sesion.id } },
    }),
    prisma.concertacionFuncion.findUnique({ where: { userId: sesion.id } }),
    prisma.user.findUnique({
      where: { id: sesion.id },
      include: { ficha: { select: { instructor: { select: { email: true, correoCalendario: true } } } } },
    }),
    prisma.companyProfile.findUnique({ where: { userId: sesion.id } }),
  ]);

  const hayConflicto = citasDelDia.some((cita) =>
    rangesOverlap(horaInicio, horaFin, cita.horaInicio, cita.horaFin)
  );

  if (hayConflicto) {
    return NextResponse.json(
      {
        error: {
          horaInicio: [
            "Ya existe una cita de otro aprendiz que se cruza con esa fecha y franja horaria.",
          ],
        },
      },
      { status: 409 }
    );
  }

  if (existing?.sesionGrupalId && existing.estado !== "APROBADA") {
    return NextResponse.json({ error: "Esta reunión es grupal: la programó tu instructor para varios aprendices. Si no puedes asistir, escríbele para que la ajuste." }, { status: 409 });
  }
  if (existing?.estado === "APROBADA") {
    return NextResponse.json(
      { error: "Tu instructor ya finalizó la valoración de este momento — no se puede reagendar." },
      { status: 409 }
    );
  }
  if (!user) {
    return NextResponse.json({ error: "Usuario no encontrado." }, { status: 404 });
  }
  if (!companyProfile) {
    return NextResponse.json(
      { error: "Debes completar primero la información de la empresa." },
      { status: 409 }
    );
  }

  // Horario que tenía antes, para avisar el cambio si se está reprogramando (requisito §3.2).
  const anterior = existing
    ? {
        fecha: existing.fecha.toISOString().slice(0, 10),
        horaInicio: existing.horaInicio,
        horaFin: existing.horaFin,
      }
    : null;

  const concertacion = await prisma.concertacionFuncion.upsert({
    where: { userId: sesion.id },
    update: { fecha: fechaDate, horaInicio, horaFin },
    create: { userId: sesion.id, fecha: fechaDate, horaInicio, horaFin },
  });

  const aprendizNombre = `${user.nombres} ${user.apellidos}`;
  // Coordinación, el instructor de la ficha (valora el Momento 1, decisión de Coordinación del 14
  // sep 2026), el aprendiz y el coformador, depurados como en el resto de reuniones (7 dic 2026).
  const attendees = destinatariosReunion({
    tipo: "CONCERTACION",
    aprendizEmail: user.email,
    instructorEmail: user.ficha?.instructor?.email,
    instructorCorreoCalendario: user.ficha?.instructor?.correoCalendario,
    coformadorEmail: companyProfile.correoCoformador,
  });

  let videollamadaUrl: string | null = null;
  // Si Google falla al reprogramar se conserva el id del evento que ya existía: perderlo haría que
  // la siguiente vez se creara un evento nuevo y el viejo quedara huérfano en el calendario.
  let googleEventId: string | null = existing?.googleEventId ?? null;
  // Google creó o movió el evento en esta petición: su invitación reemplaza al .ics del correo.
  let invitacionGoogle = false;

  // Mismo criterio que en los Momentos 2 y 3: Google Calendar solo resuelve el enlace de Meet. Si
  // falla (token vencido, API caída), la reunión ya quedó guardada y no debe perderse: se cae al
  // enlace Jitsi de respaldo en vez de tumbar la petición. Antes, aquí un fallo de Google
  // devolvía error 500 aunque la reunión ya estuviera guardada.
  if (isGoogleCalendarConfigured()) {
    const eventInput = {
      summary: `Concertación de funciones - ${aprendizNombre}`,
      description: `Videollamada de concertación de funciones (etapa productiva) del aprendiz ${aprendizNombre}.`,
      fecha,
      horaInicio,
      horaFin,
      attendees,
    };
    try {
      const result = existing?.googleEventId
        ? await updateCalendarMeetEvent({ ...eventInput, eventId: existing.googleEventId })
        : await createCalendarMeetEvent(eventInput);
      videollamadaUrl = result.meetLink ?? result.eventLink ?? null;
      googleEventId = result.eventId;
      invitacionGoogle = Boolean(result.eventId);
    } catch (err) {
      console.error("[concertacion] No se pudo crear/actualizar el evento de Google Calendar:", err);
    }
  }
  if (!videollamadaUrl) {
    videollamadaUrl = getVideoConferenceUrl(concertacion.id);
  }

  // Correo propio de la institución, siempre. Antes, con Google Calendar configurado (el caso de
  // producción) la Concertación no enviaba correo propio: dependía solo de la invitación de
  // Google. Al reprogramar, el correo lo dice y muestra el horario anterior y el nuevo.
  try {
    await sendCitacionEmail({
      reunionId: concertacion.id,
      aprendizNombre,
      destinatarios: attendees,
      fecha,
      horaInicio,
      horaFin,
      videollamadaUrl,
      anterior: cambioDeHorario(anterior, { fecha, horaInicio, horaFin }),
      invitacionGoogle,
    });
  } catch (err) {
    console.error("[concertacion] No se pudo enviar el correo de citación:", err);
  }

  const actualizada = await prisma.concertacionFuncion.update({
    where: { userId: sesion.id },
    data: { videollamadaUrl, googleEventId },
  });

  return NextResponse.json(
    {
      concertacion: {
        fecha: actualizada.fecha.toISOString().slice(0, 10),
        horaInicio: actualizada.horaInicio,
        horaFin: actualizada.horaFin,
        videollamadaUrl: actualizada.videollamadaUrl,
      },
    },
    { status: 200 }
  );
}
