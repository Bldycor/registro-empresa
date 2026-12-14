import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiUser } from "@/lib/auth-guards";
import { SEGUIMIENTO_SELECT, checklistDeAprendiz } from "@/lib/seguimiento-aprendiz";
import { ENTREGAS_SELECT, entregasDeAprendiz } from "@/lib/entregas-aprendiz";
import { causalDelLlamado } from "@/lib/llamado-atencion";

// Semáforo de cumplimiento de las 6 evidencias para cada aprendiz de las fichas asignadas al
// instructor — resume en un vistazo a quién hay que hacerle seguimiento, sin entrar evidencia
// por evidencia. Cálculo en memoria (no hay muchos aprendices por instructor); si eso cambia,
// se puede empujar a SQL más adelante.
export async function GET() {
  const { user, response } = await requireApiUser(["INSTRUCTOR"]);
  if (!user) return response;

  // Dos consultas en paralelo sobre los mismos aprendices: el semáforo de las seis evidencias y lo que
  // le falta entregar a cada uno (bitácoras y Momentos), con sus llamados de atención. Lo segundo
  // alimenta el recordatorio por correo y el botón del llamado en el panel.
  const dondeMios = { role: "APRENDIZ" as const, ficha: { instructorId: user.id } };
  const [aprendices, conEntregas] = await Promise.all([
    prisma.user.findMany({
      where: dondeMios,
      select: SEGUIMIENTO_SELECT,
      orderBy: [{ nombres: "asc" }, { apellidos: "asc" }],
    }),
    prisma.user.findMany({
      where: dondeMios,
      select: {
        ...ENTREGAS_SELECT,
        _count: { select: { llamadosAtencion: true } },
        llamadosAtencion: { select: { createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 },
      },
    }),
  ]);
  const entregasPorId = new Map(conEntregas.map((a) => [a.id, a]));

  const hoy = new Date();

  const resultado = aprendices.map((a) => {
    const checklist = checklistDeAprendiz(a, hoy);

    const atrasos = checklist.filter((c) => c.estado === "atrasada").length;

    // Paz y salvo: las 6 evidencias ya avaladas/aprobadas — elegible para que el instructor lo
    // marque como "Por certificar" (casilla en el panel). No es lo mismo que `estado ===
    // "POR_CERTIFICAR"`: esto último es la confirmación explícita del instructor, la que dispara
    // el correo con la ficha de requisitos y la que ve Coordinación.
    const evidenciasCompletas = checklist.every((c) => c.estado === "completa");

    const datosEntregas = entregasPorId.get(a.id);
    const entregas = datosEntregas ? entregasDeAprendiz(datosEntregas, hoy) : [];
    const llamado = causalDelLlamado(entregas);

    return {
      id: a.id,
      nombres: a.nombres,
      apellidos: a.apellidos,
      cedula: a.cedula,
      ficha: a.ficha?.codigo ?? null,
      programa: a.ficha?.programa ?? null,
      estadoAprendiz: a.estado,
      fechaInicioEtapaProductiva: a.fechaInicioEtapaProductiva?.toISOString() ?? null,
      checklist,
      atrasos,
      evidenciasCompletas,
      // Entregas que dependen del aprendiz: vencidas o que vencen en los próximos 5 días.
      entregas: entregas.map((e) => ({ etiqueta: e.etiqueta, estado: e.estado, dias: e.dias })),
      // Causal del llamado de atención, o null si todavía no procede.
      llamadoCausal: llamado?.causal ?? null,
      llamadosPrevios: datosEntregas?._count.llamadosAtencion ?? 0,
      // Cuándo se le envió el último, para no ofrecer otro mientras el servidor no lo aceptaría.
      ultimoLlamado: datosEntregas?.llamadosAtencion[0]?.createdAt.toISOString() ?? null,
    };
  });

  // Atrasados primero (más atrasos arriba); entre los que no tienen atrasos, los que ya están
  // listos para certificar (o ya se marcaron) suben antes que los que solo van al día — es la
  // lista más accionable para el instructor en un vistazo.
  resultado.sort((x, y) => {
    if (y.atrasos !== x.atrasos) return y.atrasos - x.atrasos;
    return Number(y.evidenciasCompletas) - Number(x.evidenciasCompletas);
  });

  return NextResponse.json({ aprendices: resultado });
}
