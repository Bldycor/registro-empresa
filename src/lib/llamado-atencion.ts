// Llamado de atención verbal por entregas atrasadas (13 dic 2026, decisión del usuario; reglamento
// del aprendiz, Acuerdo 009 de 2024). Función pura —sin imports ni variables de entorno— porque el
// correo solo sale en producción: esta es la parte que se puede probar antes.
//
// Cuándo se ofrece. Sobre las entregas que dependen del aprendiz (bitácoras y Momentos, las mismas
// que usan los avisos de plazo por correo; ver `calcularVencimientos`):
//   - ATRASO_MAS_DE_15_DIAS: alguna lleva más de 15 días vencida; o
//   - ENTREGAS_ACUMULADAS: tiene dos o más vencidas al mismo tiempo.
// Si se cumplen las dos, la causal es la del atraso largo y el correo lista todas las vencidas.
//
// SEPA solo ofrece el llamado: lo envía el instructor, y el servidor vuelve a comprobar la causal.

export const DIAS_ATRASO_LLAMADO = 15;
export const ENTREGAS_ACUMULADAS_LLAMADO = 2;
// Un solo llamado por aprendiz en este lapso: evita el doble clic y los llamados repetidos por el
// mismo motivo. Lo usan el servidor (rechaza con 409) y el panel (no ofrece el botón).
export const HORAS_ENTRE_LLAMADOS = 24;

export function llamadoReciente(ultimo: Date | string | null, ahora = new Date()): boolean {
  return ultimo !== null && ahora.getTime() - new Date(ultimo).getTime() < HORAS_ENTRE_LLAMADOS * 3_600_000;
}

export const SIN_CAUSAL_TEXTO = `Este aprendiz no tiene una entrega vencida hace más de ${DIAS_ATRASO_LLAMADO} días ni ${ENTREGAS_ACUMULADAS_LLAMADO} vencidas a la vez.`;

export type CausalLlamado = "ATRASO_MAS_DE_15_DIAS" | "ENTREGAS_ACUMULADAS";

export type EntregaParaLlamado = {
  etiqueta: string;
  fechaLimite: Date;
  estado: "proxima" | "vencida";
  // Días vencida (estado «vencida») o que faltan (estado «proxima»).
  dias: number;
};

export const causalLlamadoTexto: Record<CausalLlamado, string> = {
  ATRASO_MAS_DE_15_DIAS: `Una de sus entregas lleva más de ${DIAS_ATRASO_LLAMADO} días vencida`,
  ENTREGAS_ACUMULADAS: `Tiene ${ENTREGAS_ACUMULADAS_LLAMADO} o más entregas vencidas al mismo tiempo`,
};

// Qué entregas dan pie al llamado, o null si todavía no procede.
export function causalDelLlamado(
  entregas: EntregaParaLlamado[],
): { causal: CausalLlamado; vencidas: EntregaParaLlamado[] } | null {
  const vencidas = entregas.filter((e) => e.estado === "vencida").sort((a, b) => b.dias - a.dias);
  if (vencidas.some((e) => e.dias > DIAS_ATRASO_LLAMADO)) {
    return { causal: "ATRASO_MAS_DE_15_DIAS", vencidas };
  }
  if (vencidas.length >= ENTREGAS_ACUMULADAS_LLAMADO) {
    return { causal: "ENTREGAS_ACUMULADAS", vencidas };
  }
  return null;
}

function plural(n: number): string {
  return n === 1 ? "día" : "días";
}

// Las fechas límite son días de calendario guardados a medianoche UTC: se muestran en UTC.
const FORMATO_FECHA_LARGA = new Intl.DateTimeFormat("es-CO", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
function fechaLarga(d: Date): string {
  return FORMATO_FECHA_LARGA.format(d);
}

function lineaEntregaVencida(e: EntregaParaLlamado): string {
  return `${e.etiqueta} — venció el ${fechaLarga(e.fechaLimite)} (hace ${e.dias} ${plural(e.dias)})`;
}

// Texto que queda guardado como constancia del llamado.
export function detalleDelLlamado(vencidas: EntregaParaLlamado[]): string {
  return vencidas.map(lineaEntregaVencida).join("\n");
}

function escaparHtml(texto: string): string {
  return texto.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function componerLlamadoAtencion(p: {
  aprendizNombre: string;
  instructorNombre: string;
  causal: CausalLlamado;
  vencidas: EntregaParaLlamado[];
  // Cuántos llamados lleva el aprendiz con este (1 = el primero).
  numeroLlamado: number;
  // Lo que el instructor quiso agregar; es opcional.
  observacion: string | null;
  loginUrl: string;
}): { subject: string; text: string; html: string } {
  const observacion = p.observacion?.trim() || null;
  const entregas = p.vencidas.map(lineaEntregaVencida);
  const subject = `Llamado de atención verbal — entregas pendientes de su Etapa Productiva`;

  const apertura = `Su instructor de seguimiento, ${p.instructorNombre}, le hace un llamado de atención verbal por las entregas de su Etapa Productiva que siguen pendientes. Este mensaje deja constancia escrita de ese llamado (llamado N° ${p.numeroLlamado} en SEPA).`;
  const causal = `Motivo: ${causalLlamadoTexto[p.causal]}.`;
  const marco =
    "El llamado se hace en el marco del reglamento del aprendiz (Acuerdo 009 de 2024). Si la situación continúa, su instructor podrá aplicar las medidas formativas que el reglamento contempla.";
  const accion = `Le pedimos entregar lo pendiente en SEPA lo antes posible (${p.loginUrl}). Si existe una razón que le impide cumplir, comuníquese con su instructor para acordar cómo ponerse al día.`;
  const copia = "Este mensaje se envía con copia a su instructor de seguimiento y a la Coordinación de Etapa Productiva.";
  const firma = "SEPA · Seguimiento de Etapa Productiva de Aprendices";

  const text = [
    `Señor(a) ${p.aprendizNombre}:`,
    "",
    apertura,
    "",
    causal,
    "",
    "Entregas vencidas:",
    ...entregas.map((l) => `- ${l}`),
    ...(observacion ? ["", `Observación de su instructor: ${observacion}`] : []),
    "",
    marco,
    "",
    accion,
    "",
    copia,
    firma,
  ].join("\n");

  const html = [
    `<p>Señor(a) ${escaparHtml(p.aprendizNombre)}:</p>`,
    `<p>${escaparHtml(apertura)}</p>`,
    `<p><strong>${escaparHtml(causal)}</strong></p>`,
    "<p>Entregas vencidas:</p>",
    `<ul>${entregas.map((l) => `<li>${escaparHtml(l)}</li>`).join("")}</ul>`,
    observacion
      ? `<p><strong>Observación de su instructor:</strong><br>${escaparHtml(observacion).replace(/\n/g, "<br>")}</p>`
      : "",
    `<p>${escaparHtml(marco)}</p>`,
    `<p>Le pedimos entregar lo pendiente en SEPA lo antes posible: <a href="${escaparHtml(p.loginUrl)}">ingresar a SEPA</a>. Si existe una razón que le impide cumplir, comuníquese con su instructor para acordar cómo ponerse al día.</p>`,
    `<p style="color:#666">${escaparHtml(copia)}<br>${escaparHtml(firma)}</p>`,
  ]
    .filter(Boolean)
    .join("\n");

  return { subject, text, html };
}

// Texto que se precarga en «Llamados de atención previos» del plan de mejoramiento con los
// llamados que SEPA tiene registrados: el instructor lo revisa y lo completa.
export function resumenLlamadosParaPlan(
  llamados: { createdAt: Date; causal: CausalLlamado; detalle: string }[],
): string {
  if (llamados.length === 0) return "";
  return llamados
    .slice()
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .map((l, i) => {
      const dia = l.createdAt.toLocaleDateString("es-CO", {
        timeZone: "America/Bogota",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
      return `Llamado ${i + 1} (${dia}): ${causalLlamadoTexto[l.causal]}. ${l.detalle.replace(/\n/g, "; ")}`;
    })
    .join("\n");
}
