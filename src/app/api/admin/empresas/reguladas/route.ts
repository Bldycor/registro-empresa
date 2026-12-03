import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { digitoVerificacion } from "@/lib/nit";
import { readSheet } from "read-excel-file/node";
import { requireApiUser } from "@/lib/auth-guards";
import { compararConActual, leerListaReguladas, reemplazarListaReguladas } from "@/lib/empresas-reguladas";

// Carga de la lista de empresas reguladas desde Excel (3 dic 2026; ADMIN y Coordinación). En dos
// pasos, como la importación de empresas: con `confirmar` vacío solo se lee y se muestra qué
// pasaría (cuántas filas, errores, cuántas entran y salen); con `confirmar=1` se reemplaza la
// lista completa. La lista es solo para consultar el NIT: no crea ni cambia empresas del catálogo.
const TAMANO_MAXIMO = 4 * 1024 * 1024; // Vercel no recibe cuerpos de más de 4,5 MB.

export async function POST(request: Request) {
  const { user, response } = await requireApiUser(["ADMIN", "COORDINADOR"]);
  if (!user) return response;

  const form = await request.formData().catch(() => null);
  const archivo = form?.get("archivo");
  if (!(archivo instanceof File) || archivo.size === 0) {
    return NextResponse.json({ error: "Elige el archivo de Excel (.xlsx) con la lista." }, { status: 400 });
  }
  if (!/\.xlsx$/i.test(archivo.name)) {
    return NextResponse.json({ error: "El archivo debe ser de Excel (.xlsx). Si es .xls o .csv, ábrelo en Excel y guárdalo como .xlsx." }, { status: 400 });
  }
  if (archivo.size > TAMANO_MAXIMO) {
    return NextResponse.json({ error: "El archivo pesa más de 4 MB. Deja solo las columnas Regional, NIT y Razón social." }, { status: 400 });
  }

  let hoja: unknown[][];
  try {
    hoja = (await readSheet(Buffer.from(await archivo.arrayBuffer()))) as unknown[][];
  } catch {
    return NextResponse.json({ error: "No se pudo leer el archivo. Verifica que sea un Excel (.xlsx) y que no tenga contraseña." }, { status: 400 });
  }

  const leida = leerListaReguladas(hoja);
  if (!leida.ok) return NextResponse.json({ error: leida.error }, { status: 400 });
  const { filas, errores, totalErrores, repetidas } = leida.lista;
  if (filas.length === 0) {
    return NextResponse.json({ error: "El archivo no tiene ninguna empresa válida." }, { status: 400 });
  }

  const comparacion = await compararConActual(filas);
  const resumen = { archivo: archivo.name, empresas: filas.length, errores, totalErrores, repetidas, ...comparacion };

  if (form?.get("confirmar") !== "1") return NextResponse.json({ simulado: true, resumen });

  const cargadaEn = await reemplazarListaReguladas(filas, archivo.name);
  return NextResponse.json({ simulado: false, resumen, cargadaEn });
}

// Buscador de la lista (3 dic 2026): por NIT (con o sin DV, desde el comienzo del número) o por
// parte de la razón social. Dice además si la empresa ya está en el catálogo de SEPA.
export async function GET(request: Request) {
  const { user, response } = await requireApiUser(["ADMIN", "COORDINADOR"]);
  if (!user) return response;

  const q = (new URL(request.url).searchParams.get("q") ?? "").replace(/\s+/g, " ").trim();
  const nit = q.replace(/[.\s]/g, "");
  const esNit = /^\d{3,15}(-\d)?$/.test(nit);
  if (!esNit && q.length < 3) {
    return NextResponse.json({ error: "Escribe al menos 3 letras de la razón social o 3 números del NIT." }, { status: 400 });
  }

  const where = esNit
    ? { nitBase: { startsWith: nit.split("-")[0] } }
    : { razonSocial: { contains: q, mode: "insensitive" as const } };
  const [total, filas] = await Promise.all([
    prisma.empresaRegulada.count({ where }),
    prisma.empresaRegulada.findMany({ where, orderBy: { razonSocial: "asc" }, take: 25 }),
  ]);

  const conDv = filas.map((f) => ({ ...f, nit: `${f.nitBase}-${digitoVerificacion(f.nitBase)}` }));
  const enSepa = new Set(
    (await prisma.empresa.findMany({ where: { nit: { in: conDv.map((f) => f.nit) } }, select: { nit: true } })).map((e) => e.nit),
  );

  return NextResponse.json({
    total,
    empresas: conDv.map((f) => ({ nit: f.nit, razonSocial: f.razonSocial, regional: f.regional, enSepa: enSepa.has(f.nit) })),
  });
}
