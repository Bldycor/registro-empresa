import { prismaBase } from "@/lib/prisma-base";
import { USUARIO_REAL } from "@/lib/entrenamiento";
import type { Prisma } from "@/generated/prisma/client";
import { enParalelo } from "@/lib/en-paralelo";
import { ErrorDrive, type Drive } from "@/lib/google-drive";
import { extensionDe, rutaDeArchivo, type ArchivoOrigen } from "@/lib/respaldo-drive-plan";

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
} satisfies Prisma.UserDefaultArgs;

type AprendizDatos = Prisma.UserGetPayload<typeof APRENDIZ>;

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
async function archivosDeAprendices(): Promise<ArchivoOrigen[]> {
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

// Lo que falta por copiar, ordenado por carpeta: así los archivos de un mismo aprendiz van juntos y
// cada ruta de carpetas se busca en Drive una sola vez por tanda.
async function pendientesDeRespaldo() {
  const [todos, hechos, ultimo] = await Promise.all([
    archivosDeAprendices(),
    prismaBase.archivoRespaldado.findMany({ select: { url: true } }),
    prismaBase.archivoRespaldado.aggregate({ _max: { createdAt: true } }),
  ]);
  const copiados = new Set(hechos.map((h) => h.url));
  const pendientes = todos
    .filter((a) => !copiados.has(a.url))
    .map((a) => ({ a, ruta: rutaDeArchivo(a) }))
    .sort((x, y) => x.ruta.carpetas.join("/").localeCompare(y.ruta.carpetas.join("/")));
  return { total: todos.length, pendientes, ultimoRespaldo: ultimo._max.createdAt };
}

export async function estadoRespaldo(): Promise<EstadoRespaldo> {
  const { total, pendientes, ultimoRespaldo } = await pendientesDeRespaldo();
  return { total, respaldados: total - pendientes.length, pendientes: pendientes.length, ultimoRespaldo };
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

const CONCURRENCIA = 4;

// Copia a Drive los archivos pendientes durante `limiteMs` y devuelve cómo va. Si falla un archivo (no
// se pudo descargar, Drive lo rechazó), se anota y se sigue; el siguiente intento lo reintenta. Si el
// error es de configuración (`ErrorDrive.fatal`), se detiene y se lanza: es el mismo para todos.
export async function respaldarTanda(drive: Drive, limiteMs: number): Promise<ResultadoTanda> {
  const inicio = Date.now();
  const { total, pendientes, ultimoRespaldo } = await pendientesDeRespaldo();

  // Se escribe desde las tareas en paralelo; un objeto evita que TypeScript dé por fijo su valor inicial.
  const r = { copiados: 0, ultimaCopia: null as Date | null, fatal: null as ErrorDrive | null };
  const errores: ResultadoTanda["errores"] = [];

  await enParalelo(
    pendientes,
    CONCURRENCIA,
    async ({ a, ruta: { carpetas, archivo } }) => {
      try {
        const res = await fetch(a.url, { signal: AbortSignal.timeout(20_000) });
        if (!res.ok) throw new Error(`No se pudo descargar el archivo (${res.status}).`);
        const datos = new Uint8Array(await res.arrayBuffer());
        const tipo = TIPOS[extensionDe(a.url)] ?? res.headers.get("content-type") ?? "application/octet-stream";
        const carpetaId = await drive.carpeta(carpetas);
        const driveId = await drive.subir({ carpetaId, nombre: archivo, tipo, datos });
        const fila = await prismaBase.archivoRespaldado.create({
          data: { url: a.url, driveId, ruta: [...carpetas, archivo].join(" / ") },
          select: { createdAt: true },
        });
        r.copiados += 1;
        r.ultimaCopia = fila.createdAt;
      } catch (error) {
        if (error instanceof ErrorDrive && error.fatal) {
          r.fatal ??= error;
          return;
        }
        errores.push({
          archivo: `${a.etiqueta} · ${a.aprendiz.apellidos} ${a.aprendiz.nombres}`,
          motivo: error instanceof Error ? error.message.slice(0, 160) : "Error desconocido.",
        });
      }
    },
    () => r.fatal === null && Date.now() - inicio < limiteMs,
  );

  if (r.fatal) throw r.fatal;
  return {
    total,
    respaldados: total - pendientes.length + r.copiados,
    pendientes: pendientes.length - r.copiados,
    ultimoRespaldo: r.ultimaCopia ?? ultimoRespaldo,
    copiados: r.copiados,
    errores,
  };
}
