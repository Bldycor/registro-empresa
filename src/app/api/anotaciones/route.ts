import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiUser } from "@/lib/auth-guards";
import { cargarEvidenciaPdf } from "@/lib/anotaciones-pdf";
import {
  AnotacionSchema,
  EvidenciaSchema,
  MAXIMO_ANOTACIONES_POR_ARCHIVO,
  ordenLectura,
  permisosAnotacion,
  visibles,
} from "@/lib/anotaciones-pdf-reglas";

export const dynamic = "force-dynamic";

// Anotaciones sobre el PDF de una evidencia (13 dic 2026). GET: las que esta persona puede ver, con lo
// que puede hacer; `?conteo=1` solo dice cuántas hay (para mostrar el botón donde tiene sentido).
// POST: el revisor agrega una, mientras la evidencia está pendiente.

const SELECT = {
  id: true,
  archivoUrl: true,
  autorId: true,
  autorNombre: true,
  pagina: true,
  x: true,
  y: true,
  texto: true,
  publicadaEn: true,
  createdAt: true,
} as const;

type Fila = { archivoUrl: string; autorId: string } & Record<string, unknown>;

// Lo que viaja al navegador: sin la dirección del archivo ni el id del autor. Las de otro archivo son
// de un envío anterior: se listan, pero no van sobre el PDF de ahora.
function aCliente({ archivoUrl, autorId, ...a }: Fila, archivoActual: string | null, usuarioId: string) {
  return { ...a, delArchivoActual: archivoUrl === archivoActual, propia: autorId === usuarioId };
}

export async function GET(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const { searchParams } = new URL(request.url);
  const parsed = EvidenciaSchema.safeParse({ tipo: searchParams.get("tipo"), id: searchParams.get("id") });
  if (!parsed.success) return NextResponse.json({ error: "Evidencia inválida." }, { status: 400 });
  const { tipo, id } = parsed.data;

  const evidencia = await cargarEvidenciaPdf(tipo, id);
  if (!evidencia) return NextResponse.json({ error: "La evidencia no existe." }, { status: 404 });
  const permisos = permisosAnotacion(user, tipo, evidencia);
  if (!permisos.ver) return NextResponse.json({ error: "No puedes ver esta evidencia." }, { status: 403 });

  const todas = await prisma.anotacionPdf.findMany({ where: { evidenciaTipo: tipo, evidenciaId: id }, select: SELECT });
  const lista = ordenLectura(visibles(todas, permisos));
  if (searchParams.get("conteo")) return NextResponse.json({ cantidad: lista.length, ...permisos });

  return NextResponse.json({
    etiqueta: evidencia.etiqueta,
    tieneArchivo: Boolean(evidencia.archivoUrl),
    ...permisos,
    anotaciones: lista.map((a) => aCliente(a, evidencia.archivoUrl, user.id)),
  });
}

export async function POST(request: Request) {
  const { user, response } = await requireApiUser(["INSTRUCTOR", "COORDINADOR", "ADMIN"]);
  if (!user) return response;

  const body = await request.json().catch(() => null);
  const evidenciaParsed = EvidenciaSchema.safeParse(body);
  const anotacionParsed = AnotacionSchema.safeParse(body);
  if (!evidenciaParsed.success) return NextResponse.json({ error: "Evidencia inválida." }, { status: 400 });
  if (!anotacionParsed.success) {
    return NextResponse.json({ error: anotacionParsed.error.issues[0]?.message ?? "Anotación inválida." }, { status: 400 });
  }
  const { tipo, id } = evidenciaParsed.data;

  const evidencia = await cargarEvidenciaPdf(tipo, id);
  if (!evidencia?.archivoUrl) return NextResponse.json({ error: "La evidencia no tiene archivo." }, { status: 404 });
  const permisos = permisosAnotacion(user, tipo, evidencia);
  if (!permisos.revisor) {
    return NextResponse.json({ error: "Solo quien revisa esta evidencia puede anotarla." }, { status: 403 });
  }
  if (!permisos.anotar) {
    return NextResponse.json({ error: "La evidencia ya se decidió: sus anotaciones quedaron fijas." }, { status: 409 });
  }

  const ya = await prisma.anotacionPdf.count({ where: { evidenciaTipo: tipo, evidenciaId: id, archivoUrl: evidencia.archivoUrl } });
  if (ya >= MAXIMO_ANOTACIONES_POR_ARCHIVO) {
    return NextResponse.json({ error: `Máximo ${MAXIMO_ANOTACIONES_POR_ARCHIVO} anotaciones por documento.` }, { status: 409 });
  }

  const anotacion = await prisma.anotacionPdf.create({
    data: {
      evidenciaTipo: tipo,
      evidenciaId: id,
      archivoUrl: evidencia.archivoUrl,
      userId: evidencia.userId,
      autorId: user.id,
      autorNombre: `${user.nombres} ${user.apellidos}`.trim(),
      ...anotacionParsed.data,
    },
    select: SELECT,
  });
  return NextResponse.json({ anotacion: aCliente(anotacion, evidencia.archivoUrl, user.id) }, { status: 201 });
}
