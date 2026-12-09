import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { ipActual } from "@/lib/auditoria";
import { formatoCodigo, type ConstanciaFirma } from "@/lib/firma-aval-texto";

// Firma electrónica de aval del instructor en los Momentos 1, 2 y 3 (8 dic 2026). Ver el modelo
// `FirmaAval` en prisma/schema.prisma: complementa la firma a mano del GFPI-F-023.

// Huella SHA-256 del PDF que se está avalando. Si no hay archivo o no se puede leer en 10 s, la
// firma se registra igual sin huella (el aval no depende de que Vercel Blob responda).
export async function huellaArchivo(url: string | null | undefined): Promise<string | null> {
  if (!url) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    return crypto.createHash("sha256").update(bytes).digest("hex");
  } catch {
    return null;
  }
}

// Código de verificación: se deriva de lo firmado, así que cambia si cambia cualquier dato.
export function codigoVerificacion(d: {
  momento: number;
  entidadId: string;
  firmanteCedula: string;
  firmadoEn: Date;
  archivoSha256: string | null;
}): string {
  const base = [d.momento, d.entidadId, d.firmanteCedula, d.firmadoEn.toISOString(), d.archivoSha256 ?? ""].join("|");
  return formatoCodigo(crypto.createHash("sha256").update(base).digest("hex"));
}

// Los datos de la constancia, listos para el `create` dentro de la misma transacción del aval.
export async function datosFirma(p: {
  momento: number;
  concertacionId?: string;
  evaluacionId?: string;
  aprendizId: string;
  firmante: { id: string; nombres: string; apellidos: string; cedula: string };
  declaracion: string;
  archivoUrl: string | null;
  archivoSha256: string | null;
  firmadoEn: Date;
  navegador: string | null;
}) {
  return {
    momento: p.momento,
    concertacionId: p.concertacionId ?? null,
    evaluacionId: p.evaluacionId ?? null,
    aprendizId: p.aprendizId,
    firmanteId: p.firmante.id,
    firmanteNombre: `${p.firmante.nombres} ${p.firmante.apellidos}`.trim(),
    firmanteCedula: p.firmante.cedula,
    declaracion: p.declaracion,
    archivoUrl: p.archivoUrl,
    archivoSha256: p.archivoSha256,
    codigo: codigoVerificacion({
      momento: p.momento,
      entidadId: (p.concertacionId ?? p.evaluacionId)!,
      firmanteCedula: p.firmante.cedula,
      firmadoEn: p.firmadoEn,
      archivoSha256: p.archivoSha256,
    }),
    ip: await ipActual(),
    navegador: p.navegador?.slice(0, 300) ?? null,
    firmadoEn: p.firmadoEn,
  };
}

// La constancia vigente (la más reciente) de cada Momento, por id de concertación o evaluación.
export async function constanciasVigentes(ids: {
  concertaciones?: string[];
  evaluaciones?: string[];
}): Promise<Map<string, ConstanciaFirma>> {
  const c = ids.concertaciones ?? [];
  const e = ids.evaluaciones ?? [];
  const mapa = new Map<string, ConstanciaFirma>();
  if (!c.length && !e.length) return mapa;
  const firmas = await prisma.firmaAval.findMany({
    where: { OR: [{ concertacionId: { in: c } }, { evaluacionId: { in: e } }] },
    select: { concertacionId: true, evaluacionId: true, firmanteNombre: true, firmadoEn: true, codigo: true, archivoSha256: true },
    orderBy: { firmadoEn: "asc" },
  });
  for (const f of firmas) {
    const clave = f.concertacionId ?? f.evaluacionId;
    if (!clave) continue;
    mapa.set(clave, {
      firmante: f.firmanteNombre,
      firmadoEn: f.firmadoEn.toISOString(),
      codigo: f.codigo,
      conHuella: Boolean(f.archivoSha256),
    });
  }
  return mapa;
}
