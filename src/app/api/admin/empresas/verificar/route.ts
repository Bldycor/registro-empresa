import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiUser } from "@/lib/auth-guards";
import { registrarAuditoria } from "@/lib/auditoria";

// Coordinación confirma una empresa que registró un aprendiz (3 dic 2026). Para corregirla se usa
// «Editar» en el catálogo, que también la deja verificada.
export async function POST(request: Request) {
  const { user, response } = await requireApiUser(["ADMIN", "COORDINADOR"]);
  if (!user) return response;

  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id : "";
  const empresa = await prisma.empresa.findUnique({ where: { id }, select: { id: true, nit: true, nombre: true, verificada: true } });
  if (!empresa) return NextResponse.json({ error: "La empresa ya no existe." }, { status: 404 });
  if (empresa.verificada) return NextResponse.json({ ok: true });

  await prisma.empresa.update({
    where: { id },
    data: { verificada: true, verificadaEn: new Date(), verificadaPorId: user.id, actualizadoPorId: user.id },
  });
  await registrarAuditoria({
    accion: "EMPRESA_VERIFICADA",
    entidad: "Empresa",
    entidadId: id,
    detalle: { nit: empresa.nit, nombre: empresa.nombre },
  });
  return NextResponse.json({ ok: true });
}
