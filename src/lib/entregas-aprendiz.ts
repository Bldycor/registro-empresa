// Entregas de un aprendiz que dependen de él (bitácoras y Momentos). Las usan la tarea diaria de avisos
// de plazo, el recordatorio masivo y el llamado de atención del instructor, para que los tres digan
// siempre lo mismo (`calcularVencimientos` es el único cálculo), y el envío y registro del aviso es
// uno solo (`avisarEntregas`).
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { sendAvisoPlazosEmail } from "@/lib/mailer";
import { calcularVencimientos, type VencimientoEntrega } from "@/lib/seguimiento-evidencias";

export const ENTREGAS_SELECT = {
  id: true,
  nombres: true,
  apellidos: true,
  email: true,
  estado: true,
  fechaInicioEtapaProductiva: true,
  fechaFinEtapaProductiva: true,
  totalBitacoras: true,
  bitacoraInicioTramo: true,
  ficha: { select: { codigo: true, instructorId: true, instructor: { select: { email: true } } } },
  companyProfile: { select: { correoCoformador: true } },
  concertacionFuncion: { select: { id: true } },
  bitacoras: { select: { numero: true, estado: true } },
  evaluaciones: {
    // Un momento devuelto por el instructor no cuenta como agendado (igual que en los avisos).
    where: { numero: { in: [2, 3] }, esExtraordinario: false, estado: { not: "RECHAZADA" } },
    select: { numero: true },
  },
} satisfies Prisma.UserSelect;

type AprendizEntregas = Prisma.UserGetPayload<{ select: typeof ENTREGAS_SELECT }>;

export function entregasDeAprendiz(a: AprendizEntregas, hoy: Date): VencimientoEntrega[] {
  return calcularVencimientos({
    hoy,
    estadoAprendiz: a.estado,
    fechaInicioEP: a.fechaInicioEtapaProductiva,
    fechaFinEP: a.fechaFinEtapaProductiva,
    concertacionAgendada: Boolean(a.concertacionFuncion),
    bitacoras: a.bitacoras,
    totalBitacoras: a.totalBitacoras,
    bitacoraInicioTramo: a.bitacoraInicioTramo,
    momento2Agendado: a.evaluaciones.some((e) => e.numero === 2),
    momento3Agendado: a.evaluaciones.some((e) => e.numero === 3),
  });
}

export const tipoAviso = (v: Pick<VencimientoEntrega, "estado">): "VENCIDO" | "PROXIMO" =>
  v.estado === "vencida" ? "VENCIDO" : "PROXIMO";

// Envía el aviso de plazos (al aprendiz, con copia al instructor y, si hay algo vencido, al coformador)
// y solo después lo registra en `AvisoPlazo`: si el correo falla no queda registrado y se reintenta.
// La clave del registro es la que mira la tarea diaria para no repetir avisos.
export async function avisarEntregas(a: AprendizEntregas, entregas: VencimientoEntrega[]): Promise<string[]> {
  const { destinatarios } = await sendAvisoPlazosEmail({
    aprendizNombre: `${a.nombres} ${a.apellidos}`,
    aprendizEmail: a.email,
    instructorEmail: a.ficha?.instructor?.email ?? null,
    coformadorEmail: a.companyProfile?.correoCoformador ?? null,
    avisos: entregas,
  });
  await prisma.avisoPlazo.createMany({
    data: entregas.map((v) => ({
      userId: a.id,
      clave: v.clave,
      tipo: tipoAviso(v),
      fechaLimite: v.fechaLimite,
      destinatarios: destinatarios.join(", "),
    })),
    skipDuplicates: true,
  });
  return destinatarios;
}
