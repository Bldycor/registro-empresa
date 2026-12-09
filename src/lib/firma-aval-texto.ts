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
