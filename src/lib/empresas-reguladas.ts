import { prisma } from "@/lib/prisma";
import { prismaBase } from "@/lib/prisma-base";
import { registrarAuditoria } from "@/lib/auditoria";
import { candidatosNit, type NitCandidato } from "@/lib/nit";
import type { FilaRegulada } from "@/lib/empresas-reguladas-lista";

export { leerListaReguladas, type FilaRegulada, type ListaLeida } from "@/lib/empresas-reguladas-lista";
import { consultarRuesVarios } from "@/lib/rues";

// Empresas reguladas y búsqueda del NIT en tres fuentes (3 dic 2026, decisiones del usuario):
//   1. El catálogo de SEPA (`Empresa`): si está, el aprendiz la elige como siempre.
//   2. La lista de empresas reguladas del SENA (`EmpresaRegulada`), que Coordinación sube en Excel.
//   3. El RUES (Datos Abiertos), en línea.
// Si la encuentra en 2 o 3, el aprendiz la registra con esa razón social oficial y la dirección de
// su sede, y queda «por verificar» para Coordinación. Si no está en ninguna, espera a que
// Coordinación la registre (SolicitudEmpresa).

export type FuenteNombre = "REGULADAS" | "RUES";

export type DatoOficial = {
  razonSocial: string;
  fuente: FuenteNombre;
  regional: string | null;
  estadoMatricula: string | null;
};

const SELECT_CATALOGO = {
  id: true,
  nit: true,
  nombre: true,
  direccion: true,
  departamento: true,
  municipio: true,
  verificada: true,
  sucursales: {
    select: { id: true, nombre: true, direccion: true, departamento: true, municipio: true },
    orderBy: { nombre: "asc" as const },
  },
};

export type ResultadoNit =
  | { valido: false; error: string }
  | {
      valido: true;
      nit: string;
      base: string;
      empresa: Awaited<ReturnType<typeof buscarEnCatalogo>>;
      oficial: DatoOficial | null;
      // El RUES no respondió: lo que no se halló en SEPA ni en la lista puede estar allá.
      ruesNoResponde: boolean;
    };

async function buscarEnCatalogo(candidatos: NitCandidato[]) {
  const halladas = await prisma.empresa.findMany({
    where: { nit: { in: candidatos.map((c) => c.nit) } },
    select: SELECT_CATALOGO,
  });
  for (const c of candidatos) {
    const e = halladas.find((h) => h.nit === c.nit);
    if (e) return e;
  }
  return null;
}

// Busca el NIT tal como lo escribió el aprendiz (con o sin dígito de verificación).
export async function buscarEmpresaPorNit(texto: string): Promise<ResultadoNit> {
  const leido = candidatosNit(texto);
  if (!leido.ok) return { valido: false, error: leido.error };
  const { candidatos } = leido;

  const empresa = await buscarEnCatalogo(candidatos);
  if (empresa) {
    const c = candidatos.find((x) => x.nit === empresa.nit)!;
    return { valido: true, nit: c.nit, base: c.base, empresa, oficial: null, ruesNoResponde: false };
  }

  const reguladas = await prisma.empresaRegulada.findMany({ where: { nitBase: { in: candidatos.map((c) => c.base) } } });
  for (const c of candidatos) {
    const r = reguladas.find((x) => x.nitBase === c.base);
    if (r) {
      return {
        valido: true,
        nit: c.nit,
        base: c.base,
        empresa: null,
        oficial: { razonSocial: r.razonSocial, fuente: "REGULADAS", regional: r.regional, estadoMatricula: null },
        ruesNoResponde: false,
      };
    }
  }

  let ruesNoResponde = false;
  try {
    const rues = await consultarRuesVarios(candidatos.map((c) => c.base));
    for (const c of candidatos) {
      const r = rues.get(c.base);
      if (r && r.razonSocial) {
        return {
          valido: true,
          nit: c.nit,
          base: c.base,
          empresa: null,
          oficial: { razonSocial: r.razonSocial, fuente: "RUES", regional: null, estadoMatricula: r.estadoMatricula },
          ruesNoResponde: false,
        };
      }
    }
  } catch (error) {
    console.error("[empresas-reguladas] El RUES no respondió:", error);
    ruesNoResponde = true;
  }

  // No está en ninguna parte. Se informa la lectura más probable: con guion o con el último
  // número como DV si cuadra; si no, el número completo como NIT sin DV.
  const c = candidatos[0];
  return { valido: true, nit: c.nit, base: c.base, empresa: null, oficial: null, ruesNoResponde };
}

// ── Carga de la lista desde el Excel ─────────────────────────────────────────────────────────

// Compara con la lista actual: cuántas entran y cuántas salen.
export async function compararConActual(filas: FilaRegulada[]) {
  const actuales = new Set((await prisma.empresaRegulada.findMany({ select: { nitBase: true } })).map((r) => r.nitBase));
  const nuevas = new Set(filas.map((f) => f.nitBase));
  let agregadas = 0;
  for (const n of nuevas) if (!actuales.has(n)) agregadas++;
  let quitadas = 0;
  for (const n of actuales) if (!nuevas.has(n)) quitadas++;
  return { actuales: actuales.size, agregadas, quitadas };
}

// Reemplaza la lista completa. Con el cliente base y un solo registro de auditoría: una entrada
// por cada una de las miles de filas no le sirve a nadie.
export async function reemplazarListaReguladas(filas: FilaRegulada[], archivo: string) {
  const cargadaEn = new Date();
  await prismaBase.$transaction(
    async (tx) => {
      await tx.empresaRegulada.deleteMany({});
      for (let i = 0; i < filas.length; i += 2000) {
        await tx.empresaRegulada.createMany({ data: filas.slice(i, i + 2000).map((f) => ({ ...f, cargadaEn })) });
      }
    },
    { timeout: 120_000, maxWait: 20_000 },
  );
  await registrarAuditoria({
    accion: "EMPRESAS_REGULADAS_CARGADAS",
    entidad: "EmpresaRegulada",
    detalle: { archivo, empresas: filas.length },
  });
  return cargadaEn;
}

export async function estadoListaReguladas() {
  const [total, ultima] = await Promise.all([
    prisma.empresaRegulada.count(),
    prisma.empresaRegulada.findFirst({ select: { cargadaEn: true }, orderBy: { cargadaEn: "desc" } }),
  ]);
  return { total, cargadaEn: ultima?.cargadaEn ?? null };
}
