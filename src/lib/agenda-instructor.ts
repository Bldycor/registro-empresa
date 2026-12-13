import { prisma } from "@/lib/prisma";
import { ocupaFranja, tituloReunion } from "@/lib/reuniones";

// Agenda del instructor (13 dic 2026, decisión del usuario): lo que SEPA sabe de su tiempo ocupado
// —Concertaciones, Momentos 2 y 3, reuniones extraordinarias aprobadas o pendientes y sesiones
// grupales—, sin leer su Google Calendar. Una sesión grupal sale como UN solo bloque, no uno por
// cada aprendiz convocado.

export type EventoAgenda = {
  id: string;
  tipo: "CONCERTACION" | "MOMENTO" | "EXTRAORDINARIA" | "SESION_GRUPAL";
  titulo: string;
  // Día de calendario («2026-12-14») y horas «HH:mm» de Colombia.
  fecha: string;
  horaInicio: string;
  horaFin: string;
  modalidad: string | null;
  lugar: string | null;
  // Aprendices citados: uno en las reuniones individuales, varios en una sesión grupal.
  aprendices: string[];
  // La extraordinaria que el instructor todavía no responde.
  porResponder: boolean;
};

export const MAXIMO_DIAS_AGENDA = 62;

const dia = (d: Date) => d.toISOString().slice(0, 10);

export async function agendaDelInstructor(instructorId: string, desde: Date, hasta: Date): Promise<EventoAgenda[]> {
  const rango = { gte: desde, lte: hasta };
  const deSusFichas = { ficha: { instructorId } };

  const [evaluaciones, concertaciones, sesiones] = await Promise.all([
    prisma.evaluacion.findMany({
      where: { fecha: rango, user: deSusFichas, sesionGrupalId: null, AND: [ocupaFranja] },
      select: {
        id: true,
        numero: true,
        esExtraordinario: true,
        estado: true,
        fecha: true,
        horaInicio: true,
        horaFin: true,
        modalidad: true,
        user: { select: { nombres: true, apellidos: true } },
      },
    }),
    prisma.concertacionFuncion.findMany({
      where: { fecha: rango, user: deSusFichas, sesionGrupalId: null },
      select: {
        id: true,
        fecha: true,
        horaInicio: true,
        horaFin: true,
        user: { select: { nombres: true, apellidos: true } },
      },
    }),
    prisma.sesionGrupal.findMany({
      where: { instructorId, fecha: rango },
      select: {
        id: true,
        momento: true,
        fecha: true,
        horaInicio: true,
        horaFin: true,
        modalidad: true,
        lugar: true,
        concertaciones: { select: { user: { select: { nombres: true, apellidos: true } } } },
        evaluaciones: {
          where: { estado: { not: "RECHAZADA" } },
          select: { user: { select: { nombres: true, apellidos: true } } },
        },
      },
    }),
  ]);

  const nombre = (u: { nombres: string; apellidos: string }) => `${u.nombres} ${u.apellidos}`;
  const eventos: EventoAgenda[] = [];

  for (const e of evaluaciones) {
    if (!e.fecha || !e.horaInicio || !e.horaFin) continue;
    eventos.push({
      id: `ev-${e.id}`,
      tipo: e.esExtraordinario ? "EXTRAORDINARIA" : "MOMENTO",
      titulo: tituloReunion("EVALUACION", e.numero, e.esExtraordinario),
      fecha: dia(e.fecha),
      horaInicio: e.horaInicio,
      horaFin: e.horaFin,
      modalidad: e.modalidad,
      lugar: null,
      aprendices: [nombre(e.user)],
      porResponder: e.esExtraordinario && e.estado === "PENDIENTE",
    });
  }
  for (const c of concertaciones) {
    if (!c.horaInicio || !c.horaFin) continue;
    eventos.push({
      id: `co-${c.id}`,
      tipo: "CONCERTACION",
      titulo: tituloReunion("CONCERTACION", 1, false),
      fecha: dia(c.fecha),
      horaInicio: c.horaInicio,
      horaFin: c.horaFin,
      modalidad: null,
      lugar: null,
      aprendices: [nombre(c.user)],
      porResponder: false,
    });
  }
  for (const s of sesiones) {
    eventos.push({
      id: `sg-${s.id}`,
      tipo: "SESION_GRUPAL",
      titulo: `Sesión grupal · Momento ${s.momento}`,
      fecha: dia(s.fecha),
      horaInicio: s.horaInicio,
      horaFin: s.horaFin,
      modalidad: s.modalidad,
      lugar: s.lugar,
      aprendices: [...s.concertaciones, ...s.evaluaciones].map((x) => nombre(x.user)),
      porResponder: false,
    });
  }

  return eventos.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.horaInicio.localeCompare(b.horaInicio));
}
