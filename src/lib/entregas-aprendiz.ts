// Entregas de un aprendiz que dependen de él (bitácoras y Momentos): las mismas que usan los avisos
// de plazo por correo. Las comparten el llamado de atención y el recordatorio masivo del instructor,
// para que los tres digan siempre lo mismo (`calcularVencimientos` es el único cálculo).
import type { Prisma } from "@/generated/prisma/client";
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
  llamadosAtencion: { select: { createdAt: true }, orderBy: { createdAt: "desc" } },
} satisfies Prisma.UserSelect;

export type AprendizEntregas = Prisma.UserGetPayload<{ select: typeof ENTREGAS_SELECT }>;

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
