// Reglas de las anotaciones sobre el PDF de una evidencia (13 dic 2026, decisiones del usuario). Sin
// base de datos ni variables de entorno: es la parte que se prueba fuera de producción.
//
//   - Se anota en todas las evidencias en PDF: Alternativa EP, Formalización, el GFPI-F-023 de los tres
//     Momentos, las Bitácoras y la Certificación del empresario.
//   - Anota quien revisa esa evidencia: el instructor de la ficha en lo que él avala, y Coordinación (o
//     el administrador) en la Alternativa EP, que también avala. Los demás roles con acceso al
//     expediente solo leen lo publicado.
//   - Mientras la evidencia está pendiente, las anotaciones son un borrador que solo ven los revisores.
//     Al avalarla, rechazarla o devolverla se publican: el aprendiz las ve y quedan fijas.
//   - El aprendiz solo las lee.
import { z } from "zod";

export const TIPOS_EVIDENCIA_PDF = [
  "ALTERNATIVA",
  "FORMALIZACION",
  "CONCERTACION",
  "BITACORA",
  "EVALUACION",
  "CERTIFICACION",
] as const;
export type TipoEvidenciaPdf = (typeof TIPOS_EVIDENCIA_PDF)[number];

export const MAXIMO_TEXTO_ANOTACION = 1000;
export const MAXIMO_ANOTACIONES_POR_ARCHIVO = 100;

export const AnotacionSchema = z.object({
  pagina: z.number().int().min(1).max(500),
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  texto: z
    .string()
    .trim()
    .min(1, "Escribe la anotación.")
    .max(MAXIMO_TEXTO_ANOTACION, `La anotación no puede pasar de ${MAXIMO_TEXTO_ANOTACION} caracteres.`),
});

export const EvidenciaSchema = z.object({
  tipo: z.enum(TIPOS_EVIDENCIA_PDF),
  id: z.string().min(1),
});

export type RolSesion = "APRENDIZ" | "INSTRUCTOR" | "COORDINADOR" | "ADMIN" | "COORDINADOR_FORMACION";

export type EvidenciaAnotable = {
  userId: string;
  // Instructor de la ficha del aprendiz.
  instructorId: string | null;
  // `EstadoEvidencia`: solo «PENDIENTE» admite anotaciones nuevas.
  estado: string;
  archivoUrl: string | null;
};

export type PermisosAnotacion = {
  // Ve las anotaciones publicadas.
  ver: boolean;
  // Es quien revisa esta evidencia: ve también los borradores.
  revisor: boolean;
  // Puede escribir anotaciones ahora (revisor, evidencia pendiente y con archivo).
  anotar: boolean;
};

export function permisosAnotacion(
  usuario: { id: string; role: RolSesion },
  tipo: TipoEvidenciaPdf,
  e: EvidenciaAnotable,
): PermisosAnotacion {
  const revisor =
    (usuario.role === "INSTRUCTOR" && e.instructorId === usuario.id) ||
    (tipo === "ALTERNATIVA" && (usuario.role === "COORDINADOR" || usuario.role === "ADMIN"));
  const ver = revisor || usuario.role !== "APRENDIZ" || usuario.id === e.userId;
  return { ver, revisor, anotar: revisor && e.estado === "PENDIENTE" && Boolean(e.archivoUrl) };
}

// Qué ve cada quien: el revisor, todo; los demás, solo lo publicado.
export function visibles<T extends { publicadaEn: Date | null }>(anotaciones: T[], permisos: PermisosAnotacion): T[] {
  if (!permisos.ver) return [];
  return permisos.revisor ? anotaciones : anotaciones.filter((a) => a.publicadaEn !== null);
}

// Orden de lectura: por página y de arriba abajo. El número de cada anotación sale de este orden.
export function ordenLectura<T extends { pagina: number; y: number; x: number }>(anotaciones: T[]): T[] {
  return [...anotaciones].sort((a, b) => a.pagina - b.pagina || a.y - b.y || a.x - b.x);
}

export function textoCantidadAnotaciones(n: number): string {
  return n === 1 ? "una anotación" : `${n} anotaciones`;
}
