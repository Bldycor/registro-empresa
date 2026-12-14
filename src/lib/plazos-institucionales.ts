// Plazos que la guía GFPI-G-040 le impone a la INSTITUCIÓN, no al aprendiz.
//
// El semáforo de evidencias (src/lib/seguimiento-evidencias.ts) mide lo que debe entregar el
// aprendiz. Estos plazos son el otro lado: cuánto puede tardar Coordinación en avalar, el Comité
// en resolver una novedad o el instructor en emitir el juicio. Sin esto una solicitud puede
// quedarse meses en "Pendiente" sin que nada lo señale, que es justamente lo que la guía busca
// evitar al ponerles término.
//
// Los plazos "hábiles" se cuentan de lunes a viernes. NO se descuentan los festivos colombianos:
// hacerlo exigiría mantener el calendario oficial año por año, y para lo que sirve el indicador
// —avisar que un pendiente se está pasando de tiempo— el error de un par de días no cambia la
// decisión. Por eso el badge dice "aprox." cuando ya está vencido.

export const PLAZO_AVAL_ALTERNATIVA_HABILES = 8; // §9.1.2
export const PLAZO_CAMBIO_ALTERNATIVA_HABILES = 15; // §9.3.1
export const PLAZO_REGISTRO_SOFIAPLUS_HABILES = 8; // §9.1.2
export const PLAZO_JUICIO_EVALUATIVO_CALENDARIO = 8; // §9.4

const MS_DIA = 24 * 60 * 60 * 1000;

// Las fechas que elige el usuario ("hoy", "el día del aval") son fechas de calendario en
// Colombia, no en UTC. Compararlas en UTC fallaba en producción: entre las 7 p. m. y la
// medianoche el "hoy" del servidor ya es el mañana del usuario, así que se aceptaba como válida
// una fecha futura, y un aval hecho en la noche quedaba registrado "al día siguiente". Colombia
// no tiene horario de verano, así que la zona es fija.
export const ZONA_HORARIA_COLOMBIA = "America/Bogota";

// "YYYY-MM-DD" del día de calendario en Colombia. Sirve igual en el servidor y en el navegador,
// sin depender de la zona horaria de ninguno de los dos.
//
// Los formateadores se crean una sola vez: construir un Intl.DateTimeFormat cuesta mucho más que
// usarlo, y esta función corre miles de veces por pantalla (con 4.000 aprendices, Alertas tardaba
// 45 s y el 77 % se iba en crear formateadores; 13 dic 2026).
const FORMATO_FECHA_COLOMBIA = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA_HORARIA_COLOMBIA,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const FORMATO_HORA_COLOMBIA = new Intl.DateTimeFormat("en-GB", {
  timeZone: ZONA_HORARIA_COLOMBIA,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function fechaEnColombia(fecha: Date): string {
  return FORMATO_FECHA_COLOMBIA.format(fecha);
}

// "HH:mm" en Colombia.
export function horaEnColombia(ahora: Date): string {
  return FORMATO_HORA_COLOMBIA.format(ahora);
}

// Días hábiles transcurridos entre dos fechas (lunes a viernes, sin contar el día inicial).
export function diasHabilesEntre(desde: Date, hasta: Date): number {
  if (hasta <= desde) return 0;
  let habiles = 0;
  const cursor = new Date(
    Date.UTC(desde.getUTCFullYear(), desde.getUTCMonth(), desde.getUTCDate()),
  );
  const fin = new Date(Date.UTC(hasta.getUTCFullYear(), hasta.getUTCMonth(), hasta.getUTCDate()));
  while (cursor < fin) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const dia = cursor.getUTCDay();
    if (dia !== 0 && dia !== 6) habiles++;
  }
  return habiles;
}

// Muestra un MOMENTO (cuándo se envió o se avaló algo) como fecha de Colombia. No usar para días
// de calendario guardados a medianoche UTC (fecha límite, inicio de EP, fecha de una reunión):
// esos se muestran con `timeZone: "UTC"`, o se correrían al día anterior.
export function formatoMomento(fecha: Date | string): string {
  return new Date(fecha).toLocaleDateString("es-CO", { timeZone: ZONA_HORARIA_COLOMBIA });
}

// Día de calendario en Colombia, representado como medianoche UTC para poder contar días con los
// helpers de abajo (que trabajan en componentes UTC).
function diaEnColombia(fecha: Date): Date {
  const [y, m, d] = fechaEnColombia(fecha).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function diasCalendarioEntre(desde: Date, hasta: Date): number {
  return Math.max(0, Math.floor((hasta.getTime() - desde.getTime()) / MS_DIA));
}

export type EstadoPlazo = {
  // Días transcurridos en la unidad del plazo (hábiles o calendario).
  transcurridos: number;
  // null cuando el plazo no tiene término definido en la guía: solo se informa la antigüedad.
  limite: number | null;
  vencido: boolean;
  habiles: boolean;
};

export function calcularPlazo(params: {
  desde: Date | null;
  hoy: Date;
  limite?: number | null;
  habiles?: boolean;
}): EstadoPlazo | null {
  if (!params.desde) return null;
  const habiles = params.habiles ?? true;
  // Se cuenta en días de Colombia: una solicitud enviada a las 9 p. m. es de ese día, no del
  // siguiente, aunque en UTC ya sea madrugada.
  const desde = diaEnColombia(params.desde);
  const hoy = diaEnColombia(params.hoy);
  const transcurridos = habiles ? diasHabilesEntre(desde, hoy) : diasCalendarioEntre(desde, hoy);
  const limite = params.limite ?? null;
  return {
    transcurridos,
    limite,
    vencido: limite !== null && transcurridos > limite,
    habiles,
  };
}

// Texto corto para el badge. Se lee igual en los paneles de Coordinación y de instructor.
export function textoPlazo(plazo: EstadoPlazo): string {
  const unidad = plazo.habiles ? "hábil" : "día";
  const unidades = plazo.habiles ? "hábiles" : "días";
  const cuenta = `${plazo.transcurridos} ${plazo.transcurridos === 1 ? unidad : unidades}`;
  if (plazo.limite === null) return `Pendiente hace ${cuenta}`;
  if (plazo.vencido) {
    return `Vencido · ${cuenta} de ${plazo.limite} (aprox., sin descontar festivos)`;
  }
  return `${cuenta} de ${plazo.limite}`;
}
