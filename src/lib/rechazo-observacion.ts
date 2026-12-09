// Observación obligatoria al rechazar una evidencia (8 dic 2026, victoria rápida del análisis
// comparativo): el aprendiz recibe el rechazo por correo y debe saber qué corregir. Antes era
// opcional y el correo podía decir «el revisor no registró observación». Aplica a la alternativa
// (instructor y Coordinación), la formalización, las bitácoras y la certificación del empresario.
// Módulo puro: lo usan la pantalla (para no enviar) y el servidor (que es quien manda).

export const MIN_OBSERVACION_RECHAZO = 10;

export const MENSAJE_OBSERVACION_RECHAZO = `Para rechazar, escribe en las observaciones qué debe corregir el aprendiz (mínimo ${MIN_OBSERVACION_RECHAZO} caracteres).`;

export function observacionRechazoValida(texto: string | null | undefined): boolean {
  return (texto ?? "").trim().length >= MIN_OBSERVACION_RECHAZO;
}

// Regla para el `refine` de los esquemas de aval: avalar no la pide; rechazar, sí.
export function decisionConObservacion(estado: string, observacion: string | null | undefined): boolean {
  return estado !== "RECHAZADA" || observacionRechazoValida(observacion);
}
