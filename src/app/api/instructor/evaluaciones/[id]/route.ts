import { after, NextResponse } from "next/server";
import { variableCategoria } from "@/lib/evaluacion-variables";
import { prisma } from "@/lib/prisma";
import { requireApiUser } from "@/lib/auth-guards";
import { publicarAnotaciones } from "@/lib/anotaciones-pdf";
import { copiaSellada, datosFirma, huellaArchivo } from "@/lib/firma-aval";
import { declaracionFirma, MENSAJE_FALTA_DECLARACION } from "@/lib/firma-aval-texto";
import { EvaluacionRubricaSchema } from "@/lib/validations";
import { momentoAnteriorEvaluado } from "@/lib/orden-momentos";

// El instructor registra la evaluación: rúbrica de 13 variables + retroalimentación y, en el
// Momento 3, el juicio final. "Guardar borrador" deja todo editable (estado PENDIENTE);
// "Avalar y firmar" la cierra (estado APROBADA, con quién y cuándo) y exige la rúbrica
// completa — a partir de ahí el aprendiz ya no puede reagendar la reunión.
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireApiUser(["INSTRUCTOR"]);
  if (!user) return response;

  const { id } = await params;

  const existing = await prisma.evaluacion.findUnique({
    where: { id },
    select: {
      id: true,
      numero: true,
      userId: true,
      estado: true,
      esExtraordinario: true,
      archivoUrl: true,
      user: { select: { nombres: true, apellidos: true, ficha: { select: { instructorId: true } } } },
    },
  });
  if (!existing) {
    return NextResponse.json({ error: "Evaluación no encontrada." }, { status: 404 });
  }
  if (existing.user.ficha?.instructorId !== user.id) {
    return NextResponse.json(
      { error: "Solo puedes evaluar a aprendices de tus fichas asignadas." },
      { status: 403 }
    );
  }
  if (existing.esExtraordinario) {
    return NextResponse.json(
      {
        error:
          "Las reuniones extraordinarias no llevan rúbrica: se aprueban o rechazan desde «Reuniones extraordinarias».",
      },
      { status: 400 }
    );
  }

  // Un momento devuelto (9 oct 2026) no se valora: guardarlo lo dejaría pendiente sin que el
  // aprendiz lo haya retomado. Vuelve a valorarse cuando él lo agende de nuevo o reenvíe su formato.
  if (existing.estado === "RECHAZADA") {
    return NextResponse.json(
      { error: { _root: ["Devolviste este momento: se valora cuando el aprendiz lo vuelva a agendar o reenvíe su formato."] } },
      { status: 409 },
    );
  }

  // Avalado y firmado, ya no se edita (8 dic 2026): cambiarlo dejaría la firma sobre otra cosa.
  if (existing.estado === "APROBADA") {
    return NextResponse.json(
      { error: { _root: ["Este momento ya está avalado y firmado: no se puede cambiar."] } },
      { status: 409 },
    );
  }

  const body = await request.json();
  const parsed = EvaluacionRubricaSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten().fieldErrors }, { status: 400 });
  }
  const d = parsed.data;

  if (d.finalizar) {
    // Orden de los momentos (9 oct 2026): no se cierra un momento si el anterior no está evaluado.
    if (existing.numero === 2 || existing.numero === 3) {
      const orden = await momentoAnteriorEvaluado(existing.userId, existing.numero);
      if (!orden.ok) {
        return NextResponse.json(
          {
            error: {
              _root: [
                `${orden.mensaje} Si este momento no corresponde, usa «Devolver este momento».`,
              ],
            },
          },
          { status: 409 },
        );
      }
    }
    const faltantes = d.variables.filter((v) => !v.valoracion);
    if (faltantes.length > 0) {
      return NextResponse.json(
        { error: { _root: ["Valora las 13 variables antes de finalizar la evaluación."] } },
        { status: 400 }
      );
    }
    // «Por mejorar» exige escribir qué mejorar (decisión de Coordinación, 9 oct 2026).
    const sinObservacion = d.variables.filter((v) => v.valoracion === "POR_MEJORAR" && !v.observaciones?.trim());
    if (sinObservacion.length > 0) {
      return NextResponse.json(
        {
          error: {
            _root: [
              `${sinObservacion.length === 1 ? "Un criterio está" : `${sinObservacion.length} criterios están`} en «Por mejorar» sin observación. Escribe qué debe mejorar el aprendiz antes de finalizar.`,
            ],
          },
        },
        { status: 400 },
      );
    }
    if (existing.numero === 3 && !d.juicioFinal) {
      return NextResponse.json(
        { error: { juicioFinal: ["El Momento 3 requiere un juicio final."] } },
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
        momento: existing.numero,
        evaluacionId: id,
        aprendizId: existing.userId,
        firmante: await prisma.user.findUniqueOrThrow({
          where: { id: user.id },
          select: { id: true, nombres: true, apellidos: true, cedula: true },
        }),
        declaracion: declaracionFirma(existing.numero, `${existing.user.nombres} ${existing.user.apellidos}`.trim()),
        archivoUrl: existing.archivoUrl,
        archivoSha256: await huellaArchivo(existing.archivoUrl),
        firmadoEn: ahora,
        navegador: request.headers.get("user-agent"),
      })
    : null;

  await prisma.$transaction([
    ...d.variables.map((v) =>
      // upsert: un momento registrado sin sus filas de rúbrica (pasaba con los que el aprendiz
      // registró desde el formato) se completa aquí en vez de fallar.
      prisma.evaluacionVariable.upsert({
        where: { evaluacionId_variable: { evaluacionId: id, variable: v.variable } },
        update: { valoracion: v.valoracion ?? null, observaciones: v.observaciones || null },
        create: {
          evaluacionId: id,
          variable: v.variable,
          categoria: variableCategoria[v.variable],
          valoracion: v.valoracion ?? null,
          observaciones: v.observaciones || null,
        },
      })
    ),
    prisma.evaluacion.update({
      where: { id },
      data: {
        retroalimentacionInstructor: d.retroalimentacionInstructor || null,
        retroalimentacionCoformador: d.retroalimentacionCoformador || null,
        juicioFinal: d.juicioFinal ?? null,
        numeroVisitas: d.numeroVisitas ?? null,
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
  if (d.finalizar) await publicarAnotaciones("EVALUACION", id);

  const evaluacion = await prisma.evaluacion.findUnique({
    where: { id },
    select: {
      id: true,
      estado: true,
      fechaAval: true,
      variables: { select: { variable: true, categoria: true, valoracion: true, observaciones: true } },
    },
  });

  return NextResponse.json({ evaluacion });
}
