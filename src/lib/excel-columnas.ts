// Columnas de la hoja «Aprendices» del Excel de Reportes (8 dic 2026, victoria rápida del análisis
// comparativo): quien descarga elige cuáles salen. Módulo puro: lo usan el selector de la pantalla
// y la ruta del Excel. El orden de la hoja es siempre el de esta lista, se elijan en el orden que
// se elijan. Sin elección (o con claves que no existen) salen todas, como antes.

export const COLUMNAS_LISTADO = [
  { clave: "aprendiz", titulo: "Aprendiz", ancho: 32 },
  { clave: "documento", titulo: "Documento", ancho: 16 },
  { clave: "ficha", titulo: "Ficha", ancho: 14 },
  { clave: "programa", titulo: "Programa", ancho: 30 },
  { clave: "empresa", titulo: "Empresa", ancho: 28 },
  { clave: "sede", titulo: "Sede", ancho: 22 },
  { clave: "nit", titulo: "NIT", ancho: 16 },
  { clave: "instructor", titulo: "Instructor", ancho: 28 },
  { clave: "coordinacion", titulo: "Coordinación", ancho: 20 },
  { clave: "estado", titulo: "Estado", ancho: 12 },
  { clave: "inicioEP", titulo: "Inicio EP", ancho: 12 },
  { clave: "finEP", titulo: "Fin EP", ancho: 12 },
  { clave: "bitacorasAprobadas", titulo: "Bitácoras aprobadas", ancho: 12 },
  { clave: "bitacorasPrevistas", titulo: "Bitácoras previstas", ancho: 12 },
  { clave: "novedades", titulo: "Novedades", ancho: 12 },
  { clave: "novedadesFueraDePlazo", titulo: "Novedades fuera de plazo", ancho: 16 },
  { clave: "novedadesSinAnotar", titulo: "Novedades sin anotar", ancho: 16 },
  { clave: "planes", titulo: "Planes de mejoramiento", ancho: 20 },
  { clave: "planesSinCerrar", titulo: "Planes sin cerrar", ancho: 16 },
  { clave: "planesNoCumplidos", titulo: "Planes no cumplidos", ancho: 18 },
  { clave: "alertaPlazo", titulo: "Alerta de plazo (24 meses)", ancho: 40 },
  { clave: "momento1", titulo: "Momento 1", ancho: 14 },
  { clave: "momento2", titulo: "Momento 2", ancho: 24 },
  { clave: "momento3", titulo: "Momento 3", ancho: 24 },
  { clave: "certificacion", titulo: "Certificación", ancho: 16 },
] as const;

export type ClaveColumna = (typeof COLUMNAS_LISTADO)[number]["clave"];

const CLAVES = new Set<string>(COLUMNAS_LISTADO.map((c) => c.clave));

// Lee las columnas pedidas (`?col=aprendiz&col=ficha…`). Devuelve las claves válidas en el orden
// de la hoja; si no queda ninguna, todas.
export function leerColumnas(pedidas: string[]): ClaveColumna[] {
  const validas = new Set(pedidas.filter((c) => CLAVES.has(c)));
  const elegidas = COLUMNAS_LISTADO.filter((c) => validas.has(c.clave)).map((c) => c.clave);
  return elegidas.length ? elegidas : COLUMNAS_LISTADO.map((c) => c.clave);
}
