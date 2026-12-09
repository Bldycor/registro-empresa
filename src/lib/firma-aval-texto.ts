// Textos y formato de la firma electrónica de aval (8 dic 2026). Módulo puro: lo usan la pantalla
// del instructor, el expediente, el servidor y las pruebas. La lógica que toca la base y el PDF
// está en `src/lib/firma-aval.ts`.

export const MENSAJE_FALTA_DECLARACION =
  "Para avalar, marca la declaración de firma electrónica.";

// El texto exacto que acepta el instructor; se guarda tal cual en la constancia.
export function declaracionFirma(momento: number, aprendiz: string): string {
  return (
    `Declaro que revisé el Momento ${momento} de ${aprendiz} y lo avalo con mi firma electrónica. ` +
    "Esta firma complementa la firma a mano del formato GFPI-F-023."
  );
}

// Código de verificación legible: 12 caracteres hexadecimales en tres grupos.
export function formatoCodigo(hex: string): string {
  const c = hex.slice(0, 12).toUpperCase();
  return `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8, 12)}`;
}

export type ConstanciaFirma = {
  firmante: string;
  firmadoEn: string; // ISO
  codigo: string;
  conHuella: boolean;
  // Hay formato adjunto: se puede descargar la copia sellada (9 dic 2026).
  conArchivo?: boolean;
};

// La constancia que se ve en Evaluaciones y en el expediente. Sin cédula ni IP: esos datos quedan
// guardados, pero no se muestran al aprendiz.
export function textoConstancia(f: ConstanciaFirma): string {
  const cuando = new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(f.firmadoEn));
  return `Firmado electrónicamente por ${f.firmante} el ${cuando} · Código ${f.codigo}`;
}

export const TEXTO_SIN_FIRMA = "Avalado antes de la firma electrónica: sin constancia en SEPA.";

// --- Verificación pública (9 dic 2026) ---------------------------------------------------------
// La página /verificar se abre sin sesión: muestra lo mínimo para comprobar el documento (decisión
// del usuario, Ley 1581). Del aprendiz, solo sus iniciales; nada de cédulas, IP ni correos.

export function iniciales(nombre: string): string {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => `${p[0].toLocaleUpperCase("es-CO")}.`)
    .join(" ");
}

export type VerificacionPublica = {
  codigo: string;
  momento: number;
  ficha: string | null;
  aprendizIniciales: string;
  firmante: string;
  firmadoEn: string; // ISO
  // Huellas con las que se compara un archivo: el original firmado y la copia sellada.
  huellaOriginal: string | null;
  huellaSellada: string | null;
};

export const HUELLA_VALIDA = /^[0-9a-f]{64}$/;

// El código se acepta con o sin guiones y en minúsculas: «9944c65de272» → «9944-C65D-E272».
export function normalizarCodigo(texto: string): string | null {
  const limpio = texto.replace(/[^0-9a-f]/gi, "").toUpperCase();
  return limpio.length === 12 ? formatoCodigo(limpio) : null;
}
