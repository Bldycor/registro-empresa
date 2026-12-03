import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApiUser } from "@/lib/auth-guards";
import { buscarEmpresaPorNit } from "@/lib/empresas-reguladas";

// Busca la empresa por el NIT que escribe el aprendiz, con o sin dígito de verificación (3 dic
// 2026): primero en el catálogo de SEPA, luego en la lista de empresas reguladas y por último en
// el RUES (src/lib/empresas-reguladas.ts). Si está en el catálogo, devuelve también los
// coformadores que ya registraron otros aprendices de esa empresa, para elegirlos con un clic.
export async function GET(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const crudo = new URL(request.url).searchParams.get("nit") ?? "";
  const r = await buscarEmpresaPorNit(crudo);
  if (!r.valido) return NextResponse.json({ valido: false, error: r.error });

  let coformadores: { nombre: string; cargo: string; correo: string; celular: string; sucursalId: string | null }[] = [];
  if (r.empresa) {
    const perfiles = await prisma.companyProfile.findMany({
      where: { empresaId: r.empresa.id, userId: { not: user.id } },
      select: {
        nombreCoformador: true,
        cargoCoformador: true,
        correoCoformador: true,
        celularCoformador: true,
        sucursalId: true,
      },
      orderBy: { updatedAt: "desc" },
      take: 200,
    });
    // Uno por correo y sede (el más reciente): el mismo jefe lo escribieron varios aprendices.
    const vistos = new Set<string>();
    for (const p of perfiles) {
      const clave = `${p.correoCoformador.trim().toLowerCase()}|${p.sucursalId ?? ""}`;
      if (!p.nombreCoformador.trim() || vistos.has(clave)) continue;
      vistos.add(clave);
      coformadores.push({
        nombre: p.nombreCoformador.trim(),
        cargo: p.cargoCoformador.trim(),
        correo: p.correoCoformador.trim(),
        celular: p.celularCoformador.trim(),
        sucursalId: p.sucursalId,
      });
    }
    coformadores = coformadores.slice(0, 12);
  }

  return NextResponse.json({
    valido: true,
    nit: r.nit,
    empresa: r.empresa,
    oficial: r.oficial,
    ruesNoResponde: r.ruesNoResponde,
    coformadores,
  });
}
