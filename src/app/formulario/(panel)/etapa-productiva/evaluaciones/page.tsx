import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth-guards";
import { ConcertacionForm } from "@/components/concertacion-form";
import { EvaluacionMomento, type EvaluacionMomentoData } from "@/components/evaluacion-momento";
import { ReunionExtraordinaria } from "@/components/reunion-extraordinaria";
import { PlantillaEnlace, PLANTILLA_EVALUACION } from "@/components/plantilla-enlace";
import { PlanesAprendiz } from "@/components/plan-mejoramiento";
import { FormatoEP } from "@/components/formato-ep";
import { mensajeOrden } from "@/lib/orden-momentos";
import { AnotacionesPdf } from "@/components/anotaciones-pdf";

export const dynamic = "force-dynamic";

export default async function EtapaProductivaPage() {
  const currentUser = await requireUser(["APRENDIZ"]);

  const [profile, concertacion, evaluaciones, aprendiz, extraordinarias] = await Promise.all([
    prisma.companyProfile.findUnique({ where: { userId: currentUser.id } }),
    prisma.concertacionFuncion.findUnique({
      where: { userId: currentUser.id },
      include: { variables: true, sesionGrupal: { select: { modalidad: true, lugar: true } } },
    }),
    prisma.evaluacion.findMany({
      where: { userId: currentUser.id, numero: { in: [2, 3] }, esExtraordinario: false },
      include: { variables: true, sesionGrupal: { select: { modalidad: true, lugar: true } } },
      orderBy: { numero: "asc" },
    }),
    prisma.user.findUnique({
      where: { id: currentUser.id },
      select: {
        estado: true,
        ficha: { select: { instructor: { select: { nombres: true, apellidos: true } } } },
      },
    }),
    prisma.evaluacion.findMany({
      where: { userId: currentUser.id, esExtraordinario: true },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        fecha: true,
        horaInicio: true,
        horaFin: true,
        modalidad: true,
        motivoExtraordinario: true,
        solicitadaPor: true,
        estado: true,
        observaciones: true,
        videollamadaUrl: true,
      },
    }),
  ]);

  if (!profile) {
    redirect("/formulario");
  }

  const instructorNombre = aprendiz?.ficha?.instructor
    ? `${aprendiz.ficha.instructor.nombres} ${aprendiz.ficha.instructor.apellidos}`
    : null;

  function mapEvaluacion(numero: 2 | 3): EvaluacionMomentoData | null {
    const e = evaluaciones.find((ev) => ev.numero === numero);
    if (!e) return null;
    return {
      id: e.id,
      numero: e.numero,
      fecha: e.fecha?.toISOString() ?? null,
      horaInicio: e.horaInicio,
      horaFin: e.horaFin,
      modalidad: e.modalidad,
      videollamadaUrl: e.videollamadaUrl,
      sesionGrupal: e.sesionGrupal,
      juicioFinal: e.juicioFinal,
      retroalimentacionCoformador: e.retroalimentacionCoformador,
      retroalimentacionInstructor: e.retroalimentacionInstructor,
      retroalimentacionAprendiz: e.retroalimentacionAprendiz,
      estado: e.estado as "PENDIENTE" | "APROBADA" | "RECHAZADA",
      motivoDevolucion: e.estado === "RECHAZADA" ? e.observaciones : null,
      fechaDevolucion: e.estado === "RECHAZADA" ? (e.fechaAval?.toISOString() ?? null) : null,
      variables: e.variables.map((v) => ({
        variable: v.variable,
        categoria: v.categoria,
        valoracion: v.valoracion,
        observaciones: v.observaciones,
      })),
    };
  }

  // Orden de los momentos (9 oct 2026): uno solo se hace cuando el anterior está evaluado.
  const m2 = evaluaciones.find((e) => e.numero === 2);
  const m3 = evaluaciones.find((e) => e.numero === 3);
  const bloqueoM2 = concertacion?.estado === "APROBADA" ? null : mensajeOrden(2);
  const bloqueoM3 = m2?.estado === "APROBADA" ? null : mensajeOrden(3);

  return (
    <div className="flex flex-1 flex-col items-center gap-8 px-4 py-10">
      <div className="w-full max-w-2xl">
        <h1 className="mb-1 text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          Evaluaciones
        </h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Formato GFPI-F-023 — 3 momentos: Planeación (concertación), Seguimiento y Cierre. Tu
          instructor registra la rúbrica de cada momento tras la reunión.
        </p>
        <div className="mt-2">
          <PlantillaEnlace plantilla={PLANTILLA_EVALUACION} />
        </div>
      </div>

      <div className="w-full max-w-2xl">
        <PlanesAprendiz />
      </div>

      <div className="w-full max-w-2xl">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
          Momento 1 — Planeación
        </h2>
        <ConcertacionForm
          initialData={
            concertacion
              ? {
                  fecha: concertacion.fecha.toISOString().slice(0, 10),
                  horaInicio: concertacion.horaInicio,
                  horaFin: concertacion.horaFin,
                }
              : null
          }
          videollamadaUrl={concertacion?.videollamadaUrl ?? null}
          sesionGrupal={concertacion?.sesionGrupal ?? null}
          estado={(concertacion?.estado as "PENDIENTE" | "APROBADA" | "RECHAZADA") ?? "PENDIENTE"}
          competenciasDesarrollar={concertacion?.competenciasDesarrollar ?? null}
          resultadosAprendizaje={concertacion?.resultadosAprendizaje ?? null}
          variables={
            concertacion?.variables.map((v) => ({
              variable: v.variable,
              valoracion: v.valoracion,
              observaciones: v.observaciones,
            })) ?? []
          }
        />
        {concertacion && <AnotacionesPdf tipo="CONCERTACION" id={concertacion.id} soloSiHay />}
        <FormatoEP momento={1} />
      </div>

      <div className="w-full max-w-2xl">
        <EvaluacionMomento numero={2} data={mapEvaluacion(2)} instructorNombre={instructorNombre} bloqueoOrden={bloqueoM2} />
        {m2 && <AnotacionesPdf tipo="EVALUACION" id={m2.id} soloSiHay />}
        {(!bloqueoM2 || m2?.estado === "APROBADA") && <FormatoEP momento={2} />}
      </div>

      <div className="w-full max-w-2xl">
        <EvaluacionMomento numero={3} data={mapEvaluacion(3)} instructorNombre={instructorNombre} bloqueoOrden={bloqueoM3} />
        {m3 && <AnotacionesPdf tipo="EVALUACION" id={m3.id} soloSiHay />}
        {(!bloqueoM3 || m3?.estado === "APROBADA") && <FormatoEP momento={3} />}
      </div>

      <div className="w-full max-w-2xl">
        <ReunionExtraordinaria
          instructorNombre={instructorNombre}
          procesoCerrado={aprendiz?.estado === "CERTIFICADO" || aprendiz?.estado === "DESERTADO"}
          reuniones={extraordinarias.map((r) => ({
            id: r.id,
            fecha: r.fecha?.toISOString() ?? null,
            horaInicio: r.horaInicio,
            horaFin: r.horaFin,
            modalidad: r.modalidad,
            motivo: r.motivoExtraordinario,
            solicitadaPor: r.solicitadaPor,
            estado: r.estado,
            observaciones: r.observaciones,
            videollamadaUrl: r.videollamadaUrl,
          }))}
        />
      </div>
    </div>
  );
}
