// Cómo se ordena la copia de seguridad en Google Drive (13 dic 2026, decisión del usuario):
//   <carpeta de respaldo> / Programa / Ficha / Instructor / Aprendiz / archivo
// Función pura (sin base de datos ni red) para poder probar los nombres.

export type ArchivoOrigen = {
  // Dirección del archivo en Vercel Blob; sirve de identidad para no copiarlo dos veces.
  url: string;
  programa: string | null;
  ficha: string | null;
  instructor: string | null;
  aprendiz: { nombres: string; apellidos: string; cedula: string };
  // Qué evidencia es («Bitácora 03», «Formalización», «Momento 2 — Seguimiento»).
  etiqueta: string;
  // Cuando una misma evidencia puede repetirse (novedades, planes), la fecha las distingue.
  fecha?: Date | null;
};

const PROHIBIDOS = /[\\/:*?"<>|\u0000-\u001f]/g;

// Nombre válido para Drive y cómodo de leer: sin caracteres raros, sin espacios de sobra y acotado.
export function limpiarNombre(texto: string, vacio: string, maximo = 90): string {
  const limpio = texto.replace(PROHIBIDOS, " ").replace(/\s+/g, " ").trim();
  if (!limpio) return vacio;
  return limpio.length > maximo ? limpio.slice(0, maximo).trim() : limpio;
}

export function extensionDe(url: string): string {
  try {
    const m = new URL(url).pathname.match(/\.([a-zA-Z0-9]{2,5})$/);
    return m ? `.${m[1].toLowerCase()}` : ".pdf";
  } catch {
    return ".pdf";
  }
}

export function rutaDeArchivo(a: ArchivoOrigen): { carpetas: string[]; archivo: string } {
  const apellidosNombres = `${a.aprendiz.apellidos} ${a.aprendiz.nombres}`.toUpperCase();
  const dia = a.fecha ? ` ${a.fecha.toISOString().slice(0, 10)}` : "";
  return {
    carpetas: [
      limpiarNombre(a.programa ?? "", "Sin programa"),
      limpiarNombre(a.ficha ?? "", "Sin ficha"),
      limpiarNombre(a.instructor ?? "", "Sin instructor"),
      limpiarNombre(`${apellidosNombres} (${a.aprendiz.cedula})`, "Aprendiz"),
    ],
    archivo: `${limpiarNombre(a.etiqueta, "Evidencia")}${dia}${extensionDe(a.url)}`,
  };
}
