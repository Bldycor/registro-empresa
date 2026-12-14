import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiUser } from "@/lib/auth-guards";
import { cargarEvidenciaPdf } from "@/lib/anotaciones-pdf";
import { AnotacionSchema, permisosAnotacion } from "@/lib/anotaciones-pdf-reglas";

export const dynamic = "force-dynamic";

// Corregir o quitar una anotación propia. Solo mientras es borrador: una vez publicada (la evidencia se
// avaló, rechazó o devolvió) queda fija como constancia.
async function anotacionEditable(id: string, usuario: { id: string; role: "APRENDIZ" | "INSTRUCTOR" | "COORDINADOR" | "ADMIN" | "COORDINADOR_FORMACION" }) {
  const anotacion = await prisma.anotacionPdf.findUnique({
    where: { id },
    select: { autorId: true, publicadaEn: true, evidenciaTipo: true, evidenciaId: true, archivoUrl: true },
  });
  if (!anotacion) return { error: NextResponse.json({ error: "La anotación no existe." }, { status: 404 }) };
  if (anotacion.autorId !== usuario.id) {
    return { error: NextResponse.json({ error: "Solo quien la escribió puede cambiarla." }, { status: 403 }) };
  }
  const evidencia = await cargarEvidenciaPdf(anotacion.evidenciaTipo, anotacion.evidenciaId);
  const sigueAbierta =
    anotacion.publicadaEn === null &&
    evidencia !== null &&
    evidencia.archivoUrl === anotacion.archivoUrl &&
    permisosAnotacion(usuario, anotacion.evidenciaTipo, evidencia).anotar;
  if (!sigueAbierta) {
    return { error: NextResponse.json({ error: "La anotación ya quedó fija: la evidencia se decidió o cambió de archivo." }, { status: 409 }) };
  }
  return { error: null };
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireApiUser(["INSTRUCTOR", "COORDINADOR", "ADMIN"]);
  if (!user) return response;
  const { id } = await params;

  const parsed = AnotacionSchema.pick({ texto: true }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Anotación inválida." }, { status: 400 });
  }
  const { error } = await anotacionEditable(id, user);
  if (error) return error;

  await prisma.anotacionPdf.update({ where: { id }, data: { texto: parsed.data.texto } });
  return NextResponse.json({ texto: parsed.data.texto });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { user, response } = await requireApiUser(["INSTRUCTOR", "COORDINADOR", "ADMIN"]);
  if (!user) return response;
  const { id } = await params;

  const { error } = await anotacionEditable(id, user);
  if (error) return error;

  await prisma.anotacionPdf.delete({ where: { id } });
  return new NextResponse(null, { status: 204 });
}
