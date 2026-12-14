// Semáforo de cumplimiento de las 6 evidencias de Etapa Productiva, calculado por aprendiz a
// partir de su propia fecha de inicio/fin (User.fechaInicioEtapaProductiva/fechaFinEtapaProductiva
// — nunca de Ficha.fechaInicioProductiva, que es solo referencia institucional agregada), salvo
// la Alternativa EP, que por definición se diligencia ANTES de tener esa fecha propia: para ella
// se usa la única referencia disponible en ese momento, Ficha.fechaLimiteIniciarEP.
//
// Plazos oficiales confirmados con el usuario:
//   1. Alternativa EP y Formalización: inmediatamente al iniciar la Etapa Productiva.
//   2. Concertación (Momento 1): 15 días después de iniciar.
//   3. Bitácoras: 6, una por mes (decisión de Coordinación, 29 sep 2026; el cálculo de fechas
//      está en src/lib/bitacora-fechas.ts).
//   4. Evaluaciones: Momento 2 al 50% del tiempo planeado (guía GFPI-G-040 §9.2); Momento 3,
//      10-15 días antes del cierre.
//   5. Certificación del empresario: hasta la fecha de fin de la Etapa Productiva.

import { calcularSlotsBitacoras } from "@/lib/bitacora-fechas";
import { detalleDetencionPlazos } from "@/lib/validations";
import { fechaEnColombia } from "@/lib/plazos-institucionales";
import type { EstadoEvidencia } from "@/generated/prisma/enums";

export const DIAS_ALERTA_PROXIMA = 5;
const DIAS_CONCERTACION = 15;

// Número de bitácoras avaladas con el que la evidencia se da por cumplida: seis, el único total
// válido hoy (`TotalBitacorasValues`). Antes también se podían planear doce; si queda algún dato
// viejo así, llegar a seis ya cumple.
export const MIN_BITACORAS_CUMPLIMIENTO = 6;
const DIAS_MOMENTO3_ANTES_DE_CIERRE = 10;

export type EstadoSeguimiento = "completa" | "atrasada" | "proxima" | "pendiente";

export type ChecklistItem = {
  clave: "alternativa" | "formalizacion" | "concertacion" | "bitacoras" | "evaluaciones" | "certificacion";
  etiqueta: string;
  estado: EstadoSeguimiento;
  detalle: string;
  // Pantalla del instructor donde se revisa esa evidencia (Seguimiento le agrega
  // `?aprendiz=<id>`). null deja el chip sin enlace.
  href: string | null;
  // Cuántas piezas concretas están atrasadas dentro de este chip — 0 o 1 para los de un solo
  // punto (Alternativa, Formalización, Concertación, Certificación), la cuenta real de bitácoras
  // vencidas sin enviar, o hasta 2 para Evaluaciones (Momento 2 y Momento 3). Reutilizado tanto
  // por el panel de Seguimiento del instructor como por la insignia del nav del propio aprendiz
  // — un solo cálculo de fechas, dos consumidores, para no tener que repetir esta lógica.
  cantidadAtrasada: number;
};

// Días entre una fecha límite y hoy: positivo si ya pasó, negativo si falta, 0 si vence hoy. Se
// cuenta en días de calendario —la fecha límite es un día, guardado a medianoche UTC, y "hoy" es
// el día en Colombia—, no en horas. Antes se restaban milisegundos y se redondeaba, así que desde
// las 7 a. m. del mismo día del vencimiento la entrega ya aparecía "atrasada 1 día", cuando el
// aprendiz todavía tenía todo ese día para entregar.
function diasDesdeLimite(limite: Date, hoy: Date): number {
  const diaLimite = Date.UTC(limite.getUTCFullYear(), limite.getUTCMonth(), limite.getUTCDate());
  const [y, m, d] = fechaEnColombia(hoy).split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - diaLimite) / 86400000);
}

// Momento 2 (Seguimiento): la guía GFPI-G-040 §9.2 lo ubica "al 50% del tiempo planeado", no en
// un día fijo. Mientras toda Etapa Productiva duraba seis meses, 60 días era una aproximación
// razonable a esa mitad; dejó de serlo cuando un tramo puede durar menos —el aprendiz que retoma
// tras interrumpir solo cumple el tiempo que le faltaba (ver `diasPendientesEtapaProductiva`)—,
// porque el día 60 de un tramo de 75 cae casi en el cierre. Se conserva el valor fijo solo como
// respaldo para cuando todavía no hay fecha fin definida.
export const DIAS_MOMENTO2_SIN_FECHA_FIN = 60;

function fechaMomento2(fechaInicioEP: Date | null, fechaFinEP: Date | null): Date | null {
  if (!fechaInicioEP) return null;
  if (!fechaFinEP || fechaFinEP.getTime() <= fechaInicioEP.getTime()) {
    return new Date(fechaInicioEP.getTime() + DIAS_MOMENTO2_SIN_FECHA_FIN * 86400000);
  }
  return new Date((fechaInicioEP.getTime() + fechaFinEP.getTime()) / 2);
}

// Fechas límite compartidas por el semáforo y por los avisos por correo (`calcularVencimientos`):
// un solo lugar para cada plazo, para que las dos vistas nunca digan cosas distintas.
function fechaLimiteConcertacion(fechaInicioEP: Date | null): Date | null {
  return fechaInicioEP ? new Date(fechaInicioEP.getTime() + DIAS_CONCERTACION * 86400000) : null;
}

function fechaLimiteMomento3(fechaFinEP: Date | null): Date | null {
  return fechaFinEP
    ? new Date(fechaFinEP.getTime() - DIAS_MOMENTO3_ANTES_DE_CIERRE * 86400000)
    : null;
}

function umbralCumplimientoBitacoras(totalBitacoras: number): number {
  return Math.min(totalBitacoras, MIN_BITACORAS_CUMPLIMIENTO);
}

// Estado de cada bitácora del tramo vigente, una por una. Lo usan el semáforo (que solo cuenta) y
// la pantalla de Bitácoras del instructor, que muestra cuál falta: una atrasada es una bitácora
// que el aprendiz NO ha enviado, así que no aparece entre las entregadas y hay que decir su número.
//   aprobada    — avalada.
//   por_revisar — enviada, espera al instructor (no es un atraso del aprendiz).
//   atrasada    — venció sin enviarse, o se rechazó y no se ha reenviado.
//   proxima     — vence dentro de los próximos DIAS_ALERTA_PROXIMA días.
//   por_venir   — todavía no le toca.
export type EstadoCupoBitacora = "aprobada" | "por_revisar" | "atrasada" | "proxima" | "por_venir";

export type CupoBitacora = {
  numero: number;
  fechaLimite: Date;
  estado: EstadoCupoBitacora;
  // Se rechazó y espera que el aprendiz la corrija y la reenvíe.
  rechazada: boolean;
  // Días desde la fecha límite: positivo si ya pasó, negativo si falta, 0 si vence hoy.
  dias: number;
};

export function planBitacoras(input: {
  hoy: Date;
  fechaInicioEP: Date;
  bitacoras: { numero: number; estado: EstadoEvidencia }[];
  totalBitacoras: number;
  bitacoraInicioTramo?: number;
}): { cupos: CupoBitacora[]; aprobadas: number; cumple: boolean } {
  const inicioTramo = input.bitacoraInicioTramo ?? 1;
  const porNumero = new Map(input.bitacoras.map((b) => [b.numero, b]));
  const cupos = calcularSlotsBitacoras(input.fechaInicioEP, input.totalBitacoras, inicioTramo).map(
    ({ numero, fechaLimite }): CupoBitacora => {
      const b = porNumero.get(numero);
      const dias = diasDesdeLimite(fechaLimite, input.hoy);
      const rechazada = b?.estado === "RECHAZADA";
      const estado: EstadoCupoBitacora =
        b?.estado === "APROBADA"
          ? "aprobada"
          : b?.estado === "PENDIENTE"
            ? "por_revisar"
            : dias > 0
              ? "atrasada"
              : dias >= -DIAS_ALERTA_PROXIMA
                ? "proxima"
                : "por_venir";
      return { numero, fechaLimite, estado, rechazada, dias };
    },
  );
  // Las de tramos anteriores ya entregadas cuentan como cumplidas para el total del programa.
  const aprobadas =
    input.bitacoras.filter((b) => b.numero < inicioTramo && b.estado === "APROBADA").length +
    cupos.filter((c) => c.estado === "aprobada").length;
  return { cupos, aprobadas, cumple: aprobadas >= umbralCumplimientoBitacoras(input.totalBitacoras) };
}

// "3", "3 y 4", "2, 3 y 4".
function listaNumeros(numeros: number[]): string {
  return numeros.length === 1
    ? String(numeros[0])
    : `${numeros.slice(0, -1).join(", ")} y ${numeros[numeros.length - 1]}`;
}

// Un solo punto con fecha límite (Alternativa, Formalización, Concertación, Certificación):
// decide completa/atrasada/próxima/pendiente según si ya existe la evidencia aprobada y cuánto
// falta o ha pasado desde la referencia.
function estadoPorFecha(params: {
  hoy: Date;
  referencia: Date | null;
  completa: boolean;
}): { estado: EstadoSeguimiento; dias: number | null; sinReferencia: boolean } {
  const { hoy, referencia, completa } = params;
  if (completa) return { estado: "completa", dias: null, sinReferencia: false };
  if (!referencia) return { estado: "pendiente", dias: null, sinReferencia: true };

  const dias = diasDesdeLimite(referencia, hoy);
  if (dias > 0) return { estado: "atrasada", dias, sinReferencia: false };
  if (dias >= -DIAS_ALERTA_PROXIMA) return { estado: "proxima", dias: -dias, sinReferencia: false };
  return { estado: "pendiente", dias: -dias, sinReferencia: false };
}

export function calcularSeguimiento(input: {
  hoy: Date;
  fechaInicioEP: Date | null;
  fechaFinEP: Date | null;
  fechaLimiteIniciarEPFicha: Date | null;
  alternativaAprobada: boolean;
  formalizacionAprobada: boolean;
  // Momento 1 ya valorado y avalado por el instructor. Antes esto se deducía de la puntualidad
  // (si la reunión se agendó dentro de los 15 días del inicio), pero eso dejaba la evidencia
  // "atrasada" para siempre a quien la hizo tarde: por completa que estuviera, nunca podía
  // llegar a "Por certificar". El retraso queda registrado en la fecha de la propia evidencia;
  // no tiene por qué convertirse en una deuda perpetua. Reportado en producción con un aprendiz
  // que tenía las seis evidencias avaladas y aun así aparecía con una evaluación pendiente.
  concertacionAprobada: boolean;
  bitacoras: { numero: number; estado: EstadoEvidencia }[];
  // User.totalBitacoras: 6 (el único valor que se crea hoy; datos viejos pueden traer otro).
  totalBitacoras: number;
  // Número de bitácora con el que arranca el tramo vigente (1 si nunca interrumpió su EP).
  bitacoraInicioTramo?: number;
  // Estado del aprendiz (`EstadoAprendiz`). Interesa solo para saber si su reloj de plazos está
  // detenido — interrumpió, está aplazado, desertó o ya está certificado (ver `detalleDetencionPlazos`).
  estadoAprendiz?: string;
  evaluacion2Aprobada: boolean;
  evaluacion3Aprobada: boolean;
  certificacionAprobada: boolean;
}): ChecklistItem[] {
  const { hoy, fechaInicioEP, fechaFinEP, fechaLimiteIniciarEPFicha } = input;

  const alternativa = estadoPorFecha({
    hoy,
    referencia: fechaLimiteIniciarEPFicha,
    completa: input.alternativaAprobada,
  });

  const formalizacion = estadoPorFecha({
    hoy,
    referencia: fechaInicioEP,
    completa: input.formalizacionAprobada,
  });

  const refConcertacion = fechaLimiteConcertacion(fechaInicioEP);
  // Mismo criterio que las demás evidencias: completa cuando está avalada. Mientras no lo esté,
  // la referencia son los 15 días de §9.2 para decidir si va atrasada, próxima o a tiempo.
  const concertacion = estadoPorFecha({
    hoy,
    referencia: refConcertacion,
    completa: input.concertacionAprobada,
  });

  // Bitácoras: no es un único punto — se cuentan cuántas de las planeadas ya vencieron sin quedar
  // aprobadas (incluye las rechazadas sin reenviar, porque siguen sin estar al día).
  let bitacoras: ChecklistItem;
  if (!fechaInicioEP) {
    bitacoras = {
      clave: "bitacoras",
      etiqueta: "Bitácoras",
      estado: "pendiente",
      detalle: "Sin fecha de inicio de EP",
      href: "/formulario/instructor/bitacoras",
      cantidadAtrasada: 0,
    };
  } else {
    // Cumplimiento de bitácoras (`cumple`): seis avaladas dan por cumplida la evidencia (hoy toda
    // Etapa Productiva planea seis). El umbral es el menor entre lo planeado y ese mínimo, por si
    // queda algún dato viejo con otro total.
    //
    // Antes la condición era `aprobadas === totalBitacoras`, igualdad estricta. Eso tenía dos
    // efectos malos: un aprendiz que llegaba al mínimo pero no al total seguía sin poder
    // certificarse, y uno con MÁS bitácoras aprobadas que las planeadas (por ejemplo al corregirle
    // el total de 12 a 6) tampoco contaba como completo, porque nunca daba la igualdad exacta.
    const { cupos, aprobadas, cumple: todasAprobadas } = planBitacoras({
      hoy,
      fechaInicioEP,
      bitacoras: input.bitacoras,
      totalBitacoras: input.totalBitacoras,
      bitacoraInicioTramo: input.bitacoraInicioTramo,
    });
    const vencidas = cupos.filter((c) => c.estado === "atrasada");
    const atrasadas = vencidas.length;
    const proxima = cupos.find((c) => c.estado === "proxima");
    const estado: EstadoSeguimiento = todasAprobadas
      ? "completa"
      : atrasadas > 0
        ? "atrasada"
        : proxima
          ? "proxima"
          : "pendiente";
    // Cuando cumple con menos de las planeadas se dice explícitamente cuántas lleva: "Al día" a
    // secas haría pensar que entregó las doce, y el instructor necesita ver la diferencia.
    // Con atraso o vencimiento cercano se nombra la bitácora, como el Momento en Evaluaciones:
    // "1 bitácora atrasada" obligaba a buscar cuál era, y la que falta no aparece entre las
    // entregadas.
    const detalle = todasAprobadas
      ? aprobadas < input.totalBitacoras
        ? `${aprobadas} de ${input.totalBitacoras} — cumple el mínimo`
        : "Al día"
      : atrasadas === 1
        ? `Bitácora ${vencidas[0].numero} atrasada ${vencidas[0].dias}d`
        : atrasadas > 1
          ? `Bitácoras ${listaNumeros(vencidas.map((c) => c.numero))} atrasadas ${vencidas[0].dias}d`
          : proxima
            ? `Bitácora ${proxima.numero} ${proxima.dias === 0 ? "vence hoy" : `vence en ${-proxima.dias}d`}`
            : "Al día";
    bitacoras = {
      clave: "bitacoras",
      etiqueta: "Bitácoras",
      estado,
      detalle,
      href: "/formulario/instructor/bitacoras",
      // Ya cumplida la evidencia, los cupos que quedaron sin entregar dejan de ser una deuda: no
      // deben seguir sumando a la insignia roja del nav ni al conteo de atrasos del instructor.
      cantidadAtrasada: todasAprobadas ? 0 : atrasadas,
    };
  }

  const refMomento2 = fechaMomento2(fechaInicioEP, fechaFinEP);
  const momento2 = estadoPorFecha({ hoy, referencia: refMomento2, completa: input.evaluacion2Aprobada });

  const refMomento3 = fechaLimiteMomento3(fechaFinEP);
  const momento3 = estadoPorFecha({ hoy, referencia: refMomento3, completa: input.evaluacion3Aprobada });

  const rango: EstadoSeguimiento[] = ["atrasada", "proxima", "pendiente", "completa"];
  const peorEvaluacion = [momento2, momento3].sort(
    (a, b) => rango.indexOf(a.estado) - rango.indexOf(b.estado)
  )[0];
  // Con los dos Momentos vencidos se nombran ambos; antes solo salía el 2 y el 3 quedaba oculto
  // hasta cerrar el primero. Los días son los del más antiguo (el 2).
  const ambosAtrasados = momento2.estado === "atrasada" && momento3.estado === "atrasada";
  const evaluaciones: ChecklistItem = {
    clave: "evaluaciones",
    etiqueta: "Evaluaciones",
    estado: peorEvaluacion.estado,
    detalle:
      peorEvaluacion.estado === "completa"
        ? "Momentos 2 y 3 al día"
        : peorEvaluacion.sinReferencia
          ? "Aún no inicia su EP"
          : ambosAtrasados
            ? `Momentos 2 y 3 atrasados ${momento2.dias}d`
            : `Momento ${momento2.estado !== "completa" ? 2 : 3}${
                peorEvaluacion.estado === "atrasada"
                  ? ` atrasado ${peorEvaluacion.dias}d`
                  : peorEvaluacion.dias === 0
                    ? " vence hoy"
                    : ` vence en ${peorEvaluacion.dias}d`
              }`,
    href: "/formulario/instructor/evaluaciones",
    cantidadAtrasada:
      (momento2.estado === "atrasada" ? 1 : 0) + (momento3.estado === "atrasada" ? 1 : 0),
  };

  const certificacion = estadoPorFecha({ hoy, referencia: fechaFinEP, completa: input.certificacionAprobada });

  function detalleFecha(
    item: { estado: EstadoSeguimiento; dias: number | null; sinReferencia: boolean },
    sinReferenciaMsg: string
  ) {
    if (item.estado === "completa") return "Al día";
    if (item.estado === "atrasada") return `Atrasada ${item.dias}d`;
    if (item.estado === "proxima") return item.dias === 0 ? "Vence hoy" : `Vence en ${item.dias}d`;
    if (item.sinReferencia) return sinReferenciaMsg;
    return `A tiempo · vence en ${item.dias}d`;
  }

  // Con el reloj de plazos detenido (interrupción, aplazamiento o deserción) lo que aún no está
  // avalado queda "pendiente" (no atrasado): el aprendiz no tiene cómo entregarlo hasta que
  // arranque el tramo siguiente, o ya salió del proceso. Lo ya cumplido se conserva como
  // completo — el histórico no se borra.
  function conPlazosDetenidos(items: ChecklistItem[]): ChecklistItem[] {
    const detalle =
      detalleDetencionPlazos[input.estadoAprendiz as keyof typeof detalleDetencionPlazos];
    if (!detalle) return items;
    return items.map((item) =>
      item.estado === "completa"
        ? item
        : { ...item, estado: "pendiente", detalle, cantidadAtrasada: 0 },
    );
  }

  return conPlazosDetenidos([
    {
      clave: "alternativa",
      etiqueta: "Alternativa EP",
      estado: alternativa.estado,
      detalle: detalleFecha(alternativa, "Sin fecha límite de la ficha"),
      href: "/formulario/instructor/alternativas",
      cantidadAtrasada: alternativa.estado === "atrasada" ? 1 : 0,
    },
    {
      clave: "formalizacion",
      etiqueta: "Formalización",
      estado: formalizacion.estado,
      detalle: detalleFecha(formalizacion, "Aún no inicia su EP"),
      href: "/formulario/instructor/formalizaciones",
      cantidadAtrasada: formalizacion.estado === "atrasada" ? 1 : 0,
    },
    {
      clave: "concertacion",
      etiqueta: "Concertación",
      estado: concertacion.estado,
      // La Concertación es el Momento 1: se nombra igual que los Momentos 2 y 3 de Evaluaciones.
      detalle:
        concertacion.estado === "atrasada"
          ? `Momento 1 atrasado ${concertacion.dias}d`
          : concertacion.estado === "proxima"
            ? `Momento 1 ${concertacion.dias === 0 ? "vence hoy" : `vence en ${concertacion.dias}d`}`
            : detalleFecha(concertacion, "Aún no inicia su EP"),
      // El Momento 1 se revisa en Evaluaciones, junto con los Momentos 2 y 3.
      href: "/formulario/instructor/evaluaciones",
      cantidadAtrasada: concertacion.estado === "atrasada" ? 1 : 0,
    },
    bitacoras,
    evaluaciones,
    {
      clave: "certificacion",
      etiqueta: "Certificación",
      estado: certificacion.estado,
      detalle: detalleFecha(certificacion, "Aún no termina su EP"),
      href: "/formulario/instructor/certificacion",
      cantidadAtrasada: certificacion.estado === "atrasada" ? 1 : 0,
    },
  ]);
}

// ---- Vencimientos por entrega: para los avisos por correo ------------------------------------
//
// El semáforo de arriba resume cada evidencia en un chip. Los avisos por correo necesitan el
// detalle de cada entrega con su propia fecha (la bitácora 7, el Momento 2…). Vive en este mismo
// archivo y usa los mismos helpers de fecha para que el correo y el semáforo nunca calculen
// plazos distintos.
//
// Cubre lo que pide el requisito de incumplimiento (§3.3): bitácoras y los tres Momentos de
// evaluación. "Entregado" significa lo que depende del APRENDIZ: una bitácora enviada, aunque el
// instructor todavía no la revise, o un Momento ya agendado. Si lo que falta es la revisión del
// instructor, no es un incumplimiento del aprendiz y no se le avisa. Una bitácora rechazada sí
// cuenta como no entregada: hay que corregirla y reenviarla.
export type VencimientoEntrega = {
  clave: string;
  etiqueta: string;
  fechaLimite: Date;
  estado: "proxima" | "vencida";
  // Días que faltan (próxima; 0 = vence hoy) o que lleva vencida.
  dias: number;
};

export function calcularVencimientos(input: {
  hoy: Date;
  estadoAprendiz: string;
  fechaInicioEP: Date | null;
  fechaFinEP: Date | null;
  concertacionAgendada: boolean;
  bitacoras: { numero: number; estado: EstadoEvidencia }[];
  totalBitacoras: number;
  bitacoraInicioTramo?: number;
  momento2Agendado: boolean;
  momento3Agendado: boolean;
}): VencimientoEntrega[] {
  // Solo aprendices en curso. Con la práctica interrumpida o aplazada no corre ningún plazo, y
  // tras Por certificar, Certificado o Desertó ya no hay nada que entregar.
  if (input.estadoAprendiz !== "ACTIVO" || !input.fechaInicioEP) return [];

  const pendientes: { clave: string; etiqueta: string; fechaLimite: Date | null }[] = [];

  if (!input.concertacionAgendada) {
    pendientes.push({
      clave: "concertacion",
      etiqueta: "Momento 1 — Concertación (planeación)",
      fechaLimite: fechaLimiteConcertacion(input.fechaInicioEP),
    });
  }

  const inicioTramo = input.bitacoraInicioTramo ?? 1;
  const slots = calcularSlotsBitacoras(input.fechaInicioEP, input.totalBitacoras, inicioTramo);
  const porNumero = new Map(input.bitacoras.map((b) => [b.numero, b]));
  const enTramo = new Set(slots.map((s) => s.numero));
  const aprobadas = input.bitacoras.filter(
    (b) => b.estado === "APROBADA" && (b.numero < inicioTramo || enTramo.has(b.numero)),
  ).length;
  // Con el mínimo de bitácoras cumplido, los cupos restantes dejan de ser una deuda —igual que en
  // el semáforo—, así que no se avisa por ellos.
  if (aprobadas < umbralCumplimientoBitacoras(input.totalBitacoras)) {
    for (const { numero, fechaLimite } of slots) {
      const b = porNumero.get(numero);
      if (b && b.estado !== "RECHAZADA") continue;
      pendientes.push({ clave: `bitacora:${numero}`, etiqueta: `Bitácora ${numero}`, fechaLimite });
    }
  }

  if (!input.momento2Agendado) {
    pendientes.push({
      clave: "momento:2",
      etiqueta: "Momento 2 — Seguimiento",
      fechaLimite: fechaMomento2(input.fechaInicioEP, input.fechaFinEP),
    });
  }
  if (!input.momento3Agendado) {
    pendientes.push({
      clave: "momento:3",
      etiqueta: "Momento 3 — Evaluación de cierre",
      fechaLimite: fechaLimiteMomento3(input.fechaFinEP),
    });
  }

  const vencimientos: VencimientoEntrega[] = [];
  for (const p of pendientes) {
    if (!p.fechaLimite) continue;
    const dias = diasDesdeLimite(p.fechaLimite, input.hoy);
    if (dias > 0) {
      vencimientos.push({ ...p, fechaLimite: p.fechaLimite, estado: "vencida", dias });
    } else if (dias >= -DIAS_ALERTA_PROXIMA) {
      vencimientos.push({ ...p, fechaLimite: p.fechaLimite, estado: "proxima", dias: -dias });
    }
  }
  return vencimientos;
}
