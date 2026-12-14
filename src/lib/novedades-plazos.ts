import { calcularPlazo, type EstadoPlazo } from "@/lib/plazos-institucionales";

// Plazos de las novedades (guía GFPI-G-040 §9.2), sin base de datos. Ver `src/lib/novedades.ts`.

export const PLAZO_REGISTRO_NOVEDAD_HABILES = 3;
export const PLAZO_BITACORA_NOVEDAD_HABILES = 5;

// El día del hecho es un día de calendario guardado a medianoche UTC. `calcularPlazo` lo traduce a
// día de Colombia (UTC−5), así que hay que situarlo dentro de ese mismo día allá: a medianoche
// UTC, Colombia todavía va en el día anterior, y el plazo salía con un día de más.
const MEDIO_DIA_MS = 12 * 60 * 60 * 1000;

function diaDelHecho(fecha: Date): Date {
  return new Date(fecha.getTime() + MEDIO_DIA_MS);
}

// El plazo de registro se mide contra el día en que se registró, no contra hoy: una vez
// registrada, el resultado ya no cambia.
export function plazoRegistroNovedad(fechaHecho: Date, registradaEn: Date): EstadoPlazo | null {
  return calcularPlazo({
    desde: diaDelHecho(fechaHecho),
    hoy: registradaEn,
    limite: PLAZO_REGISTRO_NOVEDAD_HABILES,
  });
}

// El de bitácora sigue corriendo mientras nadie deje la constancia.
export function plazoBitacoraNovedad(fechaHecho: Date, anotadaEn: Date | null, hoy: Date): EstadoPlazo | null {
  return calcularPlazo({
    desde: diaDelHecho(fechaHecho),
    hoy: anotadaEn ?? hoy,
    limite: PLAZO_BITACORA_NOVEDAD_HABILES,
  });
}
