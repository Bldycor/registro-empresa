import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireApiUser } from "@/lib/auth-guards";
import { registrarAuditoria } from "@/lib/auditoria";
import { ENTREGAS_SELECT, entregasDeAprendiz } from "@/lib/entregas-aprendiz";
import { sendAvisoPlazosEmail } from "@/lib/mailer";

export const dynamic = "force-dynamic";
// Un correo por aprendiz, por SMTP y uno tras otro.
export const maxDuration = 300;

// Recordatorio de entregas por correo, masivo (13 dic 2026): el instructor elige a todo un grupo o a
// los aprendices que quiera. Cada uno recibe el mismo aviso de plazos de la tarea diaria, con lo que
// SEPA calcula que le falta entregar (bitácoras y Momentos) —el servidor lo calcula de nuevo, no se
// fía de la pantalla—; a quien no le falta nada se le salta. Se registra en `AvisoPlazo`, así la
// tarea diaria no repite el mismo aviso.

const MAXIMO = 200;

const RecordatoriosSchema = z.object({
  aprendizIds: z.array(z.string().min(1)).min(1, "Elige al menos un aprendiz.").max(MAXIMO, `Máximo ${MAXIMO} aprendices por envío.`),
});

const tipoAviso = (estado: "proxima" | "vencida") => (estado === "vencida" ? "VENCIDO" : "PROXIMO");

export async function POST(request: Request) {
  const { user, response } = await requireApiUser(["INSTRUCTOR"]);
  if (!user) return response;

  const parsed = RecordatoriosSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten().fieldErrors }, { status: 400 });
  }
  const ids = [...new Set(parsed.data.aprendizIds)];

  const aprendices = await prisma.user.findMany({
    where: { id: { in: ids }, role: "APRENDIZ", ficha: { instructorId: user.id } },
    select: ENTREGAS_SELECT,
    orderBy: [{ nombres: "asc" }, { apellidos: "asc" }],
  });

  const hoy = new Date();
  let enviados = 0;
  let sinPendientes = 0;
  const errores: { aprendiz: string; error: string }[] = [];

  for (const a of aprendices) {
    const entregas = entregasDeAprendiz(a, hoy);
    if (entregas.length === 0) {
      sinPendientes += 1;
      continue;
    }
    const nombre = `${a.nombres} ${a.apellidos}`;
    try {
      const resultado = await sendAvisoPlazosEmail({
        aprendizNombre: nombre,
        aprendizEmail: a.email,
        instructorEmail: a.ficha?.instructor?.email ?? null,
        coformadorEmail: a.companyProfile?.correoCoformador ?? null,
        avisos: entregas,
      });
      await prisma.avisoPlazo.createMany({
        data: entregas.map((v) => ({
          userId: a.id,
          clave: v.clave,
          tipo: tipoAviso(v.estado),
          fechaLimite: v.fechaLimite,
          destinatarios: resultado.destinatarios.join(", "),
        })),
        skipDuplicates: true,
      });
      enviados += 1;
    } catch (error) {
      console.error(`[recordatorios] No se pudo avisar a ${nombre}:`, error);
      errores.push({ aprendiz: nombre, error: "No se pudo enviar el correo." });
    }
  }

  await registrarAuditoria({
    accion: "RECORDATORIO_ENTREGAS_ENVIADO",
    entidad: "User",
    entidadId: user.id,
    detalle: { pedidos: ids.length, enviados, sinPendientes, conError: errores.length },
  });

  return NextResponse.json({
    ok: true,
    enviados,
    sinPendientes,
    noEncontrados: ids.length - aprendices.length,
    errores,
  });
}
