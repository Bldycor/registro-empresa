import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { NOMBRE_MOMENTO } from "@/lib/momentos";

// Copia sellada del formato firmado (9 dic 2026, decisión del usuario): el PDF que subió el
// aprendiz, sin tocar sus páginas, más una línea corta con el código al pie de cada una y una hoja
// final con la constancia completa. El original nunca se modifica: esto genera una copia.
//
// La copia sale idéntica cada vez que se genera (fechas fijas, sin metadatos del momento), así que
// su huella SHA-256 sirve para verificarla igual que la del original.

export type DatosSello = {
  codigo: string;
  momento: number;
  aprendiz: string;
  ficha: string | null;
  firmante: string;
  firmadoEn: Date;
  declaracion: string;
  // Huella del original; `registradaAlFirmar` dice si es la que quedó en la constancia o si se
  // calculó al sellar (al firmar no se pudo leer el archivo).
  huellaOriginal: string;
  registradaAlFirmar: boolean;
  urlVerificacion: string;
};

const AZUL = rgb(0, 0.19, 0.3); // #00304D, el azul institucional de SEPA
const GRIS = rgb(0.35, 0.38, 0.42);
const VERDE = rgb(0.22, 0.66, 0); // #39A900

// Las fuentes estándar del PDF solo escriben Latin-1 (WinAnsi): lo que no cabe se cambia por «?»
// para que un nombre con un carácter raro no impida sellar.
function seguro(fuente: PDFFont, texto: string): string {
  let salida = "";
  for (const ch of texto) {
    try {
      fuente.encodeText(ch);
      salida += ch;
    } catch {
      salida += "?";
    }
  }
  return salida;
}

function partirEnLineas(fuente: PDFFont, texto: string, tamano: number, ancho: number): string[] {
  const lineas: string[] = [];
  let actual = "";
  for (const palabra of texto.split(/\s+/).filter(Boolean)) {
    const prueba = actual ? `${actual} ${palabra}` : palabra;
    if (fuente.widthOfTextAtSize(prueba, tamano) <= ancho || !actual) {
      actual = prueba;
    } else {
      lineas.push(actual);
      actual = palabra;
    }
  }
  if (actual) lineas.push(actual);
  return lineas;
}

export function fechaHoraColombia(fecha: Date): string {
  return new Intl.DateTimeFormat("es-CO", {
    timeZone: "America/Bogota",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(fecha);
}

// Pie de cada página del formato. Las páginas giradas se dejan sin pie: ahí el borde inferior del
// archivo no es el de la hoja que se ve, y la hoja final ya trae la constancia completa.
function ponerPie(pagina: PDFPage, fuente: PDFFont, texto: string) {
  if (pagina.getRotation().angle % 360 !== 0) return;
  const caja = pagina.getCropBox();
  const margen = 18;
  let tamano = 6.5;
  const limpio = seguro(fuente, texto);
  while (tamano > 4.5 && fuente.widthOfTextAtSize(limpio, tamano) > caja.width - 2 * margen) tamano -= 0.5;
  pagina.drawText(limpio, { x: caja.x + margen, y: caja.y + 8, size: tamano, font: fuente, color: GRIS });
}

export async function sellarPdf(original: ArrayBuffer | Uint8Array, d: DatosSello): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(original, { ignoreEncryption: true, updateMetadata: false });
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fija = await pdf.embedFont(StandardFonts.Courier);

  const pie = `Firmado electrónicamente en SEPA · Código ${d.codigo} · Verificar: ${d.urlVerificacion}`;
  for (const pagina of pdf.getPages()) ponerPie(pagina, normal, pie);

  // Hoja final, tamaño carta.
  const hoja = pdf.addPage([612, 792]);
  const izquierda = 56;
  const ancho = 612 - 2 * izquierda;
  let y = 736;

  const escribir = (texto: string, opciones: { fuente?: PDFFont; tamano?: number; color?: typeof AZUL; sangria?: number; interlinea?: number } = {}) => {
    const fuente = opciones.fuente ?? normal;
    const tamano = opciones.tamano ?? 10;
    const sangria = opciones.sangria ?? 0;
    for (const linea of partirEnLineas(fuente, seguro(fuente, texto), tamano, ancho - sangria)) {
      hoja.drawText(linea, { x: izquierda + sangria, y, size: tamano, font: fuente, color: opciones.color ?? AZUL });
      y -= opciones.interlinea ?? tamano * 1.45;
    }
  };

  hoja.drawRectangle({ x: izquierda, y: y + 22, width: 48, height: 4, color: VERDE });
  escribir("Constancia de firma electrónica de aval", { fuente: negrita, tamano: 17, interlinea: 22 });
  escribir("SEPA · Seguimiento de Etapa Productiva de Aprendices · SENA", { tamano: 9, color: GRIS });
  y -= 14;

  const momento = NOMBRE_MOMENTO[d.momento as 1 | 2 | 3] ?? `Momento ${d.momento}`;
  const filas: [string, string, PDFFont?][] = [
    ["Documento", `Formato GFPI-F-023 · ${momento}`],
    ["Aprendiz", d.ficha ? `${d.aprendiz} · Ficha ${d.ficha}` : d.aprendiz],
    ["Firmante", `${d.firmante} · Instructor de seguimiento`],
    ["Fecha y hora", `${fechaHoraColombia(d.firmadoEn)} (hora de Colombia)`],
    ["Código de verificación", d.codigo, negrita],
  ];
  for (const [etiqueta, valor, fuente] of filas) {
    hoja.drawText(seguro(negrita, etiqueta), { x: izquierda, y, size: 9, font: negrita, color: GRIS });
    y -= 13;
    escribir(valor, { fuente: fuente ?? normal, tamano: 11, interlinea: 15 });
    y -= 6;
  }

  hoja.drawText("Huella SHA-256 del formato original", { x: izquierda, y, size: 9, font: negrita, color: GRIS });
  y -= 13;
  hoja.drawText(d.huellaOriginal.slice(0, 32), { x: izquierda, y, size: 9.5, font: fija, color: AZUL });
  y -= 13;
  hoja.drawText(d.huellaOriginal.slice(32), { x: izquierda, y, size: 9.5, font: fija, color: AZUL });
  y -= 13;
  if (!d.registradaAlFirmar) {
    escribir("Calculada al sellar: al firmar no se pudo leer el archivo.", { tamano: 8.5, color: GRIS });
  }
  y -= 10;

  hoja.drawText("Declaración aceptada por el firmante", { x: izquierda, y, size: 9, font: negrita, color: GRIS });
  y -= 14;
  escribir(`«${d.declaracion}»`, { tamano: 10.5, interlinea: 15 });
  y -= 14;

  hoja.drawLine({ start: { x: izquierda, y: y + 6 }, end: { x: izquierda + ancho, y: y + 6 }, thickness: 0.5, color: GRIS });
  y -= 10;
  escribir("Cómo verificar este documento", { fuente: negrita, tamano: 11, interlinea: 16 });
  escribir(
    `Entra a ${d.urlVerificacion}. Allí ves quién firmó y cuándo, y puedes subir este PDF o el original: SEPA te dice si coincide exactamente con lo que se firmó.`,
    { tamano: 10, interlinea: 14 },
  );
  y -= 8;
  escribir(
    "Esta hoja y la línea al pie de cada página se agregaron al sellar. Las páginas anteriores son el formato que subió el aprendiz, sin cambios. La firma electrónica complementa la firma a mano del formato GFPI-F-023; no la reemplaza.",
    { tamano: 8.5, color: GRIS, interlinea: 12 },
  );

  // Metadatos fijos: la misma firma produce siempre el mismo archivo.
  pdf.setProducer("SEPA");
  pdf.setCreator("SEPA");
  pdf.setModificationDate(d.firmadoEn);
  return pdf.save({ useObjectStreams: false });
}
