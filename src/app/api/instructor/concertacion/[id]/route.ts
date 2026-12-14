import { after, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiUser } from "@/lib/auth-guards";
import { publicarAnotaciones } from "@/lib/anotaciones-pdf";
import { ConcertacionRubricaSchema } from "@/lib/validations";
import { catalogoDelAprendiz, problemaEnPlan } from "@/lib/competencias-validas";
import { copiaSellada, datosFirma, huellaArchivo } from "@/lib/firma-aval";
import { declaracionFirma, MENSAJE_FALTA_DECLARACION } from "@/lib/firma-aval-texto";

// El instructor valora el Momento 1 (Concertación): 6 variables sobre la calidad de la
// planeación acordada. Mismo patrón que la evaluación de Momentos 2/3 — "Guardar borrador" deja
// todo editable (estado PENDIENTE); "Avalar y firmar" la cierra (estado APROBADA) y exige
// las 6 variables valoradas. Usa upsert por variable porque, a diferencia de `EvaluacionVariable`,
// las filas de `ConcertacionVariable` no se precrean al agendar la cita.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireApiUser(["INSTRUCTOR"]);
  if (!user) return response;

  const { id } = await params;

  const existing = await prisma.concertacionFuncion.findUnique({
    where: { id },
    select: {
      id: true,
      userId: true,
      estado: true,
      archivoUrl: true,
      competenciasDesarrollar: true,
      resultadosAprendizaje: true,
      user: { select: { nombres: true, apellidos: true, ficha: { select: { instructorId: true } } } } },
  });
  if (!existing) {
    return NextResponse.json({ error: "Concertación no encontrada." }, { status: 404 });
  }
  if (existing.user.ficha?.instructorId !== user.id) {
    return NextResponse.json(
      { error: "Solo puedes valorar a aprendices de tus fichas asignadas." },
      { status: 403 }
    );
  }

  // Avalada y firmada, ya no se edita (8 dic 2026): cambiarla dejaría la firma sobre otra cosa.
  if (existing.estado === "APROBADA") {
    return NextResponse.json(
      { error: { _root: ["Esta valoración ya está avalada y firmada: no se puede cambiar."] } },
      { status: 409 },
    );
  }

  const body = await request.json();
  const parsed = ConcertacionRubricaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten().fieldErrors }, { status: 400 });
  }
  const d = parsed.data;

  // Solo competencias y resultados del catálogo que cargó Coordinación (2 oct 2026).
  const problema = problemaEnPlan(
    await catalogoDelAprendiz(existing.userId),
    d.competenciasDesarrollar,
    d.resultadosAprendizaje,
    { competencias: existing.competenciasDesarrollar, resultados: existing.resultadosAprendizaje },
  );
  if (problema) {
    return NextResponse.json({ error: { _root: [problema] } }, { status: 400 });
  }

  if (d.finalizar) {
    const faltantes = d.variables.filter((v) => !v.valoracion);
    if (faltantes.length > 0) {
      return NextResponse.json(
        { error: { _root: ["Valora las 6 variables antes de finalizar."] } },
        { status: 400 }
      );
    }
  }

  // Firma electrónica de aval: la declaración es obligatoria al finalizar, y la constancia se
  // guarda en la misma transacción que el aval.
  if (d.finalizar && !d.firmaDeclarada) {
    return NextResponse.json({ error: { _root: [MENSAJE_FALTA_DECLARACION] } }, { status: 400 });
  }
  const ahora = new Date();
  const firma = d.finalizar
    ? await datosFirma({
        momento: 1,
        concertacionId: id,
        aprendizId: existing.userId,
        firmante: await prisma.user.findUniqueOrThrow({
          where: { id: user.id },
          select: { id: true, nombres: true, apellidos: true, cedula: true },
        }),
        declaracion: declaracionFirma(1, `${existing.user.nombres} ${existing.user.apellidos}`.trim()),
        archivoUrl: existing.archivoUrl,
        archivoSha256: await huellaArchivo(existing.archivoUrl),
        firmadoEn: ahora,
        navegador: request.headers.get("user-agent"),
      })
    : null;

  await prisma.$transaction([
    ...d.variables.map((v) =>
      prisma.concertacionVariable.upsert({
        where: { concertacionId_variable: { concertacionId: id, variable: v.variable } },
        create: {
          concertacionId: id,
          variable: v.variable,
          valoracion: v.valoracion ?? null,
          observaciones: v.observaciones || null,
        },
        update: { valoracion: v.valoracion ?? null, observaciones: v.observaciones || null },
      })
    ),
    prisma.concertacionFuncion.update({
      where: { id },
      data: {
        competenciasDesarrollar: d.competenciasDesarrollar || null,
        resultadosAprendizaje: d.resultadosAprendizaje || null,
        estado: d.finalizar ? "APROBADA" : "PENDIENTE",
        avaladoPorId: d.finalizar ? user.id : null,
        fechaAval: d.finalizar ? ahora : null,
      },
    }),
    ...(firma ? [prisma.firmaAval.create({ data: firma })] : []),
  ]);
  // Huella de la copia sellada, después de responder: así un PDF sellado se puede verificar en
  // /verificar aunque nadie lo haya descargado todavía (9 dic 2026). Si falla, se calcula al descargarla.
  if (firma?.archivoUrl) {
    const origen = new URL(request.url).origin;
    after(() => copiaSellada(firma.codigo, origen).then(() => undefined).catch(() => undefined));
  }

  // Avalado el momento, las anotaciones del instructor sobre el formato se publican.
  if (d.finalizar) await publicarAnotaciones("CONCERTACION", id);

  const concertacion = await prisma.concertacionFuncion.findUnique({
    where: { id },
    select: {
      id: true,
      estado: true,
      fechaAval: true,
      competenciasDesarrollar: true,
      resultadosAprendizaje: true,
      variables: { select: { variable: true, valoracion: true, observaciones: true } },
    },
  });

  return NextResponse.json({ concertacion });
}
