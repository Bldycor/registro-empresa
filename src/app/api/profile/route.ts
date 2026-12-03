import { requireApiUser } from "@/lib/auth-guards";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { ProfileSchema } from "@/lib/validations";
import { validarEmpresa } from "@/lib/empresas";
import { buscarEmpresaPorNit } from "@/lib/empresas-reguladas";
import { Prisma } from "@/generated/prisma/client";

export async function GET() {
  const { user: sesion, response } = await requireApiUser(["APRENDIZ"]);
  if (!sesion) return response;

  const profile = await prisma.companyProfile.findUnique({
    where: { userId: sesion.id },
  });

  return NextResponse.json({ profile });
}

export async function POST(request: Request) {
  const { user: sesion, response } = await requireApiUser(["APRENDIZ"]);
  if (!sesion) return response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "El cuerpo de la solicitud no es un JSON válido." },
      { status: 400 }
    );
  }

  const parsed = ProfileSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  // La empresa se toma por su NIT (con o sin dígito de verificación); lo que el navegador mande
  // como nombre se ignora. Tres caminos (3 dic 2026, src/lib/empresas-reguladas.ts):
  //   - Está en el catálogo: se enlaza, como siempre.
  //   - Está en la lista de reguladas o en el RUES: el aprendiz la registra con esa razón social
  //     y la dirección de su sede, y queda «por verificar» para Coordinación.
  //   - No está en ninguna parte: no se guarda, y el NIT llega a la bandeja de Coordinación.
  const hallada = await buscarEmpresaPorNit(parsed.data.nitEmpresa);
  if (!hallada.valido) {
    return NextResponse.json({ error: { nitEmpresa: [hallada.error] } }, { status: 400 });
  }

  let empresa = hallada.empresa;
  if (!empresa && hallada.oficial) {
    const validada = validarEmpresa({
      nit: hallada.nit,
      nombre: hallada.oficial.razonSocial,
      direccion: parsed.data.direccionSede,
      departamento: parsed.data.departamentoSede,
      municipio: parsed.data.municipioSede,
    });
    if (!validada.ok) {
      const e = validada.errores;
      return NextResponse.json(
        {
          error: {
            ...(e.direccion ? { direccionSede: ["Escribe la dirección de la sede donde haces la práctica."] } : {}),
            ...(e.departamento ? { departamentoSede: ["Elige el departamento de la sede."] } : {}),
            ...(e.municipio ? { municipioSede: ["Elige el municipio de la sede."] } : {}),
            ...(e.nit || e.nombre ? { nitEmpresa: [e.nit ?? e.nombre] } : {}),
          },
        },
        { status: 400 },
      );
    }
    try {
      await prisma.empresa.create({
        data: {
          ...validada.empresa,
          verificada: false,
          fuenteNombre: hallada.oficial.fuente,
          creadoPorId: sesion.id,
        },
      });
    } catch (error) {
      // Otro aprendiz la registró al mismo tiempo: se usa esa.
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
    }
    empresa = await prisma.empresa.findUnique({
      where: { nit: validada.empresa.nit },
      select: {
        id: true, nit: true, nombre: true, direccion: true, departamento: true, municipio: true, verificada: true,
        sucursales: { select: { id: true, nombre: true, direccion: true, departamento: true, municipio: true } },
      },
    });
  }

  if (!empresa) {
    await prisma.solicitudEmpresa.upsert({
      where: { nit_aprendizId: { nit: hallada.nit, aprendizId: sesion.id } },
      update: {},
      create: { nit: hallada.nit, aprendizId: sesion.id },
    });
    return NextResponse.json(
      {
        error: {
          nitEmpresa: [
            hallada.ruesNoResponde
              ? `No encontramos el NIT ${hallada.nit} en SEPA ni en la lista de empresas, y el RUES no respondió. Vuelve a intentarlo en unos minutos. Ya le avisamos a Coordinación.`
              : `No encontramos el NIT ${hallada.nit} en SEPA, en la lista de empresas ni en el RUES. Revisa el número. Si está bien, ya le avisamos a Coordinación para que registre la empresa; cuando lo haga, vuelve a guardar.`,
          ],
        },
      },
      { status: 400 },
    );
  }

  // Sede: una sucursal de ESA empresa, o la principal si no eligió ninguna.
  const sucursalId = (parsed.data.sucursalId ?? "").trim() || null;
  const sucursal = sucursalId ? empresa.sucursales.find((s) => s.id === sucursalId) : null;
  if (sucursalId && !sucursal) {
    return NextResponse.json(
      { error: { sucursalId: ["Esa sede no pertenece a la empresa elegida. Vuelve a elegirla."] } },
      { status: 400 },
    );
  }

  const datos = {
    nombreCoformador: parsed.data.nombreCoformador,
    cargoCoformador: parsed.data.cargoCoformador,
    correoCoformador: parsed.data.correoCoformador,
    celularCoformador: parsed.data.celularCoformador,
    empresaId: empresa.id,
    empresaPatrocinadora: empresa.nombre,
    sucursalId: sucursal?.id ?? null,
    direccionEmpresa: sucursal?.direccion ?? empresa.direccion,
    nitEmpresa: empresa.nit,
  };

  try {
    const profile = await prisma.companyProfile.upsert({
      where: { userId: sesion.id },
      update: datos,
      create: { ...datos, userId: sesion.id },
    });

    return NextResponse.json({ profile }, { status: 200 });
  } catch (error) {
    console.error("[api/profile] Error al guardar el perfil de empresa:", error);
    return NextResponse.json(
      { error: "Ocurrió un error al guardar la información. Inténtalo de nuevo." },
      { status: 500 }
    );
  }
}
