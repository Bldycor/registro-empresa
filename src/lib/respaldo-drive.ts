import { prismaBase } from "@/lib/prisma-base";
import { USUARIO_REAL } from "@/lib/entrenamiento";
import type { Drive } from "@/lib/google-drive";
import { rutaDeArchivo, type ArchivoOrigen } from "@/lib/respaldo-drive-plan";

// Copia de seguridad de las evidencias a Google Drive (13 dic 2026, decisión del usuario): la inicia
// el administrador con un botón, copia solo lo que todavía no está en Drive y avanza por tandas
// —una función de Vercel no alcanza a copiar todo de una vez—. Cada archivo copiado queda anotado en
// `ArchivoRespaldado` por su dirección en Vercel Blob. Nunca borra nada ni en Drive ni en SEPA. El
// caso de entrenamiento no se copia.

const APRENDIZ = {
  select: {
    nombres: true,
    apellidos: true,
    cedula: true,
    ficha: { select: { codigo: true, programa: true, instructor: { select: { nombres: true, apellidos: true } } } },
  },
} as const;

type AprendizDatos = {
  nombres: string;
  apellidos: string;
  cedula: string;
  ficha: { codigo: string; programa: string | null; instructor: { nombres: string; apellidos: string } | null } | null;
};

function origen(
  user: AprendizDatos,
  url: string | null,
  etiqueta: string,
  fecha?: Date | null,
): ArchivoOrigen | null {
  if (!url) return null;
  return {
    url,
    etiqueta,
    fecha,
    programa: user.ficha?.programa ?? null,
    ficha: user.ficha?.codigo ?? null,
    instructor: user.ficha?.instructor ? `${user.ficha.instructor.nombres} ${user.ficha.instructor.apellidos}` : null,
    aprendiz: { nombres: user.nombres, apellidos: user.apellidos, cedula: user.cedula },
  };
}

const dosDigitos = (n: number) => String(n).padStart(2, "0");

// Todos los archivos que los aprendices subieron, de todas las evidencias, sin repetir direcciones.
export async function archivosDeAprendices(): Promise<ArchivoOrigen[]> {
  const real = { user: USUARIO_REAL };
  const con = <T extends string>(campo: T) => ({ ...real, [campo]: { not: null } });

  const [alternativas, formalizaciones, concertaciones, evaluaciones, bitacoras, certificaciones, novedades, aplazamientos, interrupciones, planes, minTrabajo] =
    await Promise.all([
      prismaBase.seleccionAlternativaEP.findMany({ where: con("archivoUrl"), select: { archivoUrl: true, createdAt: true, user: APRENDIZ } }),
      prismaBase.formalizacionEtapaProductiva.findMany({ where: real, select: { archivoUrl: true, user: APRENDIZ } }),
      prismaBase.concertacionFuncion.findMany({ where: con("archivoUrl"), select: { archivoUrl: true, user: APRENDIZ } }),
      prismaBase.evaluacion.findMany({
        where: con("archivoUrl"),
        select: { archivoUrl: true, numero: true, esExtraordinario: true, fecha: true, createdAt: true, user: APRENDIZ },
      }),
      prismaBase.bitacora.findMany({ where: con("archivoUrl"), select: { archivoUrl: true, numero: true, user: APRENDIZ } }),
      prismaBase.certificacionEmpresario.findMany({ where: con("archivoUrl"), select: { archivoUrl: true, user: APRENDIZ } }),
      prismaBase.novedadEtapaProductiva.findMany({ where: con("soporteUrl"), select: { soporteUrl: true, createdAt: true, user: APRENDIZ } }),
      prismaBase.aplazamientoEtapaProductiva.findMany({ where: con("soporteUrl"), select: { soporteUrl: true, createdAt: true, user: APRENDIZ } }),
      prismaBase.interrupcionEtapaProductiva.findMany({ where: con("certificadoUrl"), select: { certificadoUrl: true, createdAt: true, user: APRENDIZ } }),
      prismaBase.planMejoramiento.findMany({ where: con("soporteUrl"), select: { soporteUrl: true, createdAt: true, user: APRENDIZ } }),
      prismaBase.user.findMany({
        where: { role: "APRENDIZ", ...USUARIO_REAL, autorizacionMinTrabajoUrl: { not: null } },
        select: { autorizacionMinTrabajoUrl: true, nombres: true, apellidos: true, cedula: true, ficha: APRENDIZ.select.ficha },
      }),
    ]);

  const nombreMomento = (numero: number, extraordinaria: boolean) =>
    extraordinaria ? "Reunión extraordinaria" : numero === 2 ? "Momento 2 — Seguimiento (GFPI-F-023)" : "Momento 3 — Cierre (GFPI-F-023)";

  const todos = [
    ...alternativas.map((x) => origen(x.user, x.archivoUrl, "Selección de alternativa (GFPI-F-165)", x.createdAt)),
    ...formalizaciones.map((x) => origen(x.user, x.archivoUrl, "Formalización de la etapa productiva")),
    ...concertaciones.map((x) => origen(x.user, x.archivoUrl, "Momento 1 — Concertación (GFPI-F-023)")),
    ...evaluaciones.map((x) =>
      origen(x.user, x.archivoUrl, nombreMomento(x.numero, x.esExtraordinario), x.esExtraordinario ? (x.fecha ?? x.createdAt) : null),
    ),
    ...bitacoras.map((x) => origen(x.user, x.archivoUrl, `Bitácora ${dosDigitos(x.numero)} (GFPI-F-147)`)),
    ...certificaciones.map((x) => origen(x.user, x.archivoUrl, "Certificación del empresario")),
    ...novedades.map((x) => origen(x.user, x.soporteUrl, "Soporte de novedad", x.createdAt)),
    ...aplazamientos.map((x) => origen(x.user, x.soporteUrl, "Soporte de aplazamiento", x.createdAt)),
    ...interrupciones.map((x) => origen(x.user, x.certificadoUrl, "Certificado de interrupción", x.createdAt)),
    ...planes.map((x) => origen(x.user, x.soporteUrl, "Plan de mejoramiento firmado", x.createdAt)),
    ...minTrabajo.map((x) => origen(x, x.autorizacionMinTrabajoUrl, "Autorización de MinTrabajo")),
  ].filter((x): x is ArchivoOrigen => x !== null);

  const vistos = new Set<string>();
  return todos.filter((x) => (vistos.has(x.url) ? false : (vistos.add(x.url), true)));
}

export type EstadoRespaldo = {
  total: number;
  respaldados: number;
  pendientes: number;
  ultimoRespaldo: Date | null;
};

export async function estadoRespaldo(): Promise<EstadoRespaldo> {
  const [todos, hechos, ultimo] = await Promise.all([
    archivosDeAprendices(),
    prismaBase.archivoRespaldado.findMany({ select: { url: true } }),
    prismaBase.archivoRespaldado.aggregate({ _max: { createdAt: true } }),
  ]);
  const copiados = new Set(hechos.map((h) => h.url));
  const pendientes = todos.filter((a) => !copiados.has(a.url)).length;
  return {
    total: todos.length,
    respaldados: todos.length - pendientes,
    pendientes,
    ultimoRespaldo: ultimo._max.createdAt,
  };
}

export type ResultadoTanda = EstadoRespaldo & {
  copiados: number;
  errores: { archivo: string; motivo: string }[];
};

const TIPOS: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

// Copia a Drive los archivos pendientes durante `limiteMs` y devuelve cómo va. Si un archivo falla
// (la descarga, Drive), se anota y se sigue con los demás; el siguiente intento lo reintenta.
export async function respaldarTanda(
  drive: Drive,
  opciones: { limiteMs: number; concurrencia?: number; descargar?: typeof fetch },
): Promise<ResultadoTanda> {
  const descargar = opciones.descargar ?? fetch;
  const concurrencia = opciones.concurrencia ?? 4;
  const inicio = Date.now();

  const [todos, hechos] = await Promise.all([
    archivosDeAprendices(),
    prismaBase.archivoRespaldado.findMany({ select: { url: true } }),
  ]);
  const yaCopiados = new Set(hechos.map((h) => h.url));
  const pendientes = todos.filter((a) => !yaCopiados.has(a.url));

  let copiados = 0;
  const errores: ResultadoTanda["errores"] = [];

  async function copiar(a: ArchivoOrigen) {
    const { carpetas, archivo } = rutaDeArchivo(a);
    try {
      const res = await descargar(a.url, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`No se pudo descargar el archivo (${res.status}).`);
      const datos = new Uint8Array(await res.arrayBuffer());
      const extension = archivo.slice(archivo.lastIndexOf(".")).toLowerCase();
      const tipo = TIPOS[extension] ?? res.headers.get("content-type") ?? "application/octet-stream";
      const carpetaId = await drive.carpeta(carpetas);
      const driveId = await drive.subir({ carpetaId, nombre: archivo, tipo, datos });
      await prismaBase.archivoRespaldado.create({
        data: { url: a.url, driveId, ruta: [...carpetas, archivo].join(" / ") },
      });
      copiados += 1;
    } catch (error) {
      errores.push({
        archivo: `${a.etiqueta} · ${a.aprendiz.apellidos} ${a.aprendiz.nombres}`,
        motivo: error instanceof Error ? error.message.slice(0, 160) : "Error desconocido.",
      });
    }
  }

  for (let i = 0; i < pendientes.length && Date.now() - inicio < opciones.limiteMs; i += concurrencia) {
    await Promise.all(pendientes.slice(i, i + concurrencia).map(copiar));
  }

  const ultimo = await prismaBase.archivoRespaldado.aggregate({ _max: { createdAt: true } });
  return {
    total: todos.length,
    respaldados: todos.length - pendientes.length + copiados,
    pendientes: pendientes.length - copiados,
    ultimoRespaldo: ultimo._max.createdAt,
    copiados,
    errores,
  };
}
