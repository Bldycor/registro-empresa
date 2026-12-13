import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiUser } from "@/lib/auth-guards";
import { ENTREGAS_SELECT, entregasDeAprendiz } from "@/lib/entregas-aprendiz";
import { causalDelLlamado, detalleDelLlamado, resumenLlamadosParaPlan } from "@/lib/llamado-atencion";
import { sendLlamadoAtencionEmail } from "@/lib/mailer";
import { correoCoordinacionCitaciones } from "@/lib/reuniones";

export const dynamic = "force-dynamic";

// Llamado de atención verbal del instructor por entregas atrasadas (Acuerdo 009; 13 dic 2026). El
// servidor vuelve a calcular la causal: no confía en lo que muestre la pantalla. El correo sale al
// aprendiz con copia al instructor y a Coordinación, y queda una constancia (`LlamadoAtencion`).

const MS_DIA = 24 * 60 * 60 * 1000;

const LlamadoSchema = z.object({
  aprendizId: z.string().min(1),
  observacion: z.string().trim().max(1000, "La observación no puede pasar de 1000 caracteres.").optional(),
});

// Los llamados ya registrados de un aprendiz, para precargar el plan de mejoramiento.
export async function GET(request: Request) {
  const { user, response } = await requireApiUser(["INSTRUCTOR"]);
  if (!user) return response;

  const aprendizId = new URL(request.url).searchParams.get("aprendiz");
  if (!aprendizId) return NextResponse.json({ error: "Falta el aprendiz." }, { status: 400 });

  const llamados = await prisma.llamadoAtencion.findMany({
    where: { userId: aprendizId, user: { role: "APRENDIZ", ficha: { instructorId: user.id } } },
    select: { createdAt: true, causal: true, detalle: true },
    orderBy: { createdAt: "asc" },
  });
  return NextResponse.json({ cantidad: llamados.length, texto: resumenLlamadosParaPlan(llamados) });
}

export async function POST(request: Request) {
  const { user, response } = await requireApiUser(["INSTRUCTOR"]);
  if (!user) return response;

  const parsed = LlamadoSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten().fieldErrors }, { status: 400 });
  }
  const { aprendizId, observacion } = parsed.data;

  const aprendiz = await prisma.user.findFirst({
    where: { id: aprendizId, role: "APRENDIZ", ficha: { instructorId: user.id } },
    select: ENTREGAS_SELECT,
  });
  if (!aprendiz) {
    return NextResponse.json({ error: "Ese aprendiz no está en tus fichas." }, { status: 404 });
  }

  const hoy = new Date();
  const motivo = causalDelLlamado(entregasDeAprendiz(aprendiz, hoy));
  if (!motivo) {
    return NextResponse.json(
      { error: "Este aprendiz no tiene una entrega vencida hace más de 15 días ni dos vencidas a la vez." },
      { status: 409 },
    );
  }

  // Un solo llamado por día: evita el doble clic y los llamados repetidos por el mismo motivo.
  const ultimo = aprendiz.llamadosAtencion[0];
  if (ultimo && hoy.getTime() - ultimo.createdAt.getTime() < MS_DIA) {
    return NextResponse.json({ error: "Ya se le envió un llamado de atención en las últimas 24 horas." }, { status: 409 });
  }

  const instructor = await prisma.user.findUnique({
    where: { id: user.id },
    select: { nombres: true, apellidos: true, email: true },
  });
  if (!instructor) return NextResponse.json({ error: "No autenticado." }, { status: 401 });

  const propio = aprendiz.email.trim().toLowerCase();
  const copias = [instructor.email, correoCoordinacionCitaciones()].filter(
    (c, i, todos) => c && c.trim().toLowerCase() !== propio && todos.findIndex((x) => x.toLowerCase() === c.toLowerCase()) === i,
  );

  try {
    await sendLlamadoAtencionEmail({
      aprendizNombre: `${aprendiz.nombres} ${aprendiz.apellidos}`,
      aprendizEmail: aprendiz.email,
      copias,
      instructorNombre: `${instructor.nombres} ${instructor.apellidos}`,
      causal: motivo.causal,
      vencidas: motivo.vencidas,
      numeroLlamado: aprendiz.llamadosAtencion.length + 1,
      observacion: observacion || null,
    });
  } catch (error) {
    console.error("[llamados] No se pudo enviar el llamado de atención:", error);
    return NextResponse.json({ error: "No se pudo enviar el correo. No se registró el llamado; inténtalo de nuevo." }, { status: 502 });
  }

  // Se registra solo después de enviar: sin correo no hay llamado.
  await prisma.llamadoAtencion.create({
    data: {
      userId: aprendiz.id,
      enviadoPorId: user.id,
      causal: motivo.causal,
      detalle: detalleDelLlamado(motivo.vencidas),
      observacion: observacion || null,
    },
  });

  return NextResponse.json({
    ok: true,
    numeroLlamado: aprendiz.llamadosAtencion.length + 1,
    destinatarios: [aprendiz.email, ...copias],
  });
}
