import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { ipActual } from "@/lib/auditoria";
import { prismaBase } from "@/lib/prisma-base";
import { formatoCodigo, iniciales, type ConstanciaFirma, type VerificacionPublica } from "@/lib/firma-aval-texto";
import { sellarPdf } from "@/lib/firma-sello";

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
    select: {
      concertacionId: true,
      evaluacionId: true,
      firmanteNombre: true,
      firmadoEn: true,
      codigo: true,
      archivoSha256: true,
      archivoUrl: true,
    },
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
      conArchivo: Boolean(f.archivoUrl),
    });
  }
  return mapa;
}

// --- Copia sellada y verificación (9 dic 2026) -------------------------------------------------

const sha256 = (bytes: Uint8Array | Buffer) => crypto.createHash("sha256").update(bytes).digest("hex");

// Dirección de la página de verificación de una firma. Se usa APP_URL (la de producción) para que
// la copia sellada sea la misma la genere quien la genere.
export function urlVerificacion(codigo: string, origen?: string): string {
  const base = (process.env.APP_URL || origen || "").replace(/\/$/, "");
  return `${base}/verificar/${codigo}`;
}

type ResultadoSellado =
  | { ok: true; bytes: Uint8Array; nombre: string; aprendizId: string }
  | { ok: false; status: number; error: string };

// Genera la copia sellada del formato firmado. No guarda el PDF: como sale idéntico cada vez, se
// genera al descargarlo y solo se guarda su huella, para poder verificarlo después.
export async function copiaSellada(codigo: string, origen?: string): Promise<ResultadoSellado> {
  const firma = await prisma.firmaAval.findUnique({ where: { codigo } });
  if (!firma) return { ok: false, status: 404, error: "No existe una firma con ese código." };
  if (!firma.archivoUrl) {
    return { ok: false, status: 409, error: "Este Momento se firmó sin formato adjunto: no hay documento que sellar." };
  }
  let original: Buffer;
  try {
    const res = await fetch(firma.archivoUrl, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    original = Buffer.from(await res.arrayBuffer());
  } catch {
    return { ok: false, status: 502, error: "No se pudo descargar el formato firmado. Intenta de nuevo en un momento." };
  }
  const huella = sha256(original);
  // El archivo guardado tiene que ser el mismo que se firmó.
  if (firma.archivoSha256 && firma.archivoSha256 !== huella) {
    return { ok: false, status: 409, error: "El archivo guardado ya no coincide con la huella firmada: no se puede sellar." };
  }
  const aprendiz = await prisma.user.findUnique({
    where: { id: firma.aprendizId },
    select: { nombres: true, apellidos: true, ficha: { select: { codigo: true } } },
  });
  let bytes: Uint8Array;
  try {
    bytes = await sellarPdf(original, {
      codigo: firma.codigo,
      momento: firma.momento,
      aprendiz: aprendiz ? `${aprendiz.nombres} ${aprendiz.apellidos}`.trim() : "",
      ficha: aprendiz?.ficha?.codigo ?? null,
      firmante: firma.firmanteNombre,
      firmadoEn: firma.firmadoEn,
      declaracion: firma.declaracion,
      huellaOriginal: huella,
      registradaAlFirmar: Boolean(firma.archivoSha256),
      urlVerificacion: urlVerificacion(firma.codigo, origen),
    });
  } catch (error) {
    console.error("[firma] No se pudo sellar el PDF:", error);
    return { ok: false, status: 422, error: "Ese PDF no se pudo abrir para sellarlo (puede estar dañado o protegido)." };
  }
  const huellaSellada = sha256(bytes);
  if (firma.selladoSha256 !== huellaSellada) {
    // Dato derivado, como un contador: se guarda sin pasar por el rastro de auditoría.
    await prismaBase.firmaAval.update({ where: { id: firma.id }, data: { selladoSha256: huellaSellada } });
  }
  return {
    ok: true,
    bytes,
    nombre: `GFPI-F-023-momento-${firma.momento}-sellado-${firma.codigo}.pdf`,
    aprendizId: firma.aprendizId,
  };
}

// Lo que muestra la página pública de verificación, buscado por código o por huella de archivo.
export async function verificacionPublica(
  donde: { codigo: string } | { huella: string },
): Promise<(VerificacionPublica & { coincide?: "original" | "sellado" }) | null> {
  const firma =
    "codigo" in donde
      ? await prisma.firmaAval.findUnique({ where: { codigo: donde.codigo } })
      : await prisma.firmaAval.findFirst({
          where: { OR: [{ archivoSha256: donde.huella }, { selladoSha256: donde.huella }] },
          orderBy: { firmadoEn: "desc" },
        });
  if (!firma) return null;
  const aprendiz = await prisma.user.findUnique({
    where: { id: firma.aprendizId },
    select: { nombres: true, apellidos: true, ficha: { select: { codigo: true } } },
  });
  return {
    codigo: firma.codigo,
    momento: firma.momento,
    ficha: aprendiz?.ficha?.codigo ?? null,
    aprendizIniciales: aprendiz ? iniciales(`${aprendiz.nombres} ${aprendiz.apellidos}`) : "",
    firmante: firma.firmanteNombre,
    firmadoEn: firma.firmadoEn.toISOString(),
    huellaOriginal: firma.archivoSha256,
    huellaSellada: firma.selladoSha256,
    ...("huella" in donde
      ? { coincide: firma.archivoSha256 === donde.huella ? ("original" as const) : ("sellado" as const) }
      : {}),
  };
}
