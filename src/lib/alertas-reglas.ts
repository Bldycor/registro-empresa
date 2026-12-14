// Alertas consolidadas por causal (13 dic 2026, decisiones del usuario; punto 2 de la hoja de ruta).
// Reúne en una sola lista las señales de riesgo que SEPA ya calcula en distintas pantallas, con las
// MISMAS reglas: el semáforo (`calcularSeguimiento`), las entregas y la causal del llamado de atención
// (`calcularVencimientos`, `causalDelLlamado`), el riesgo de deserción (`evaluarRiesgoDesercion`), el
// plazo de 24 meses (`advertenciaPlazoCulminacion`), los plazos de las novedades y el estado de los
// planes de mejoramiento. No inventa reglas nuevas ni guarda nada: se calcula al leer.
//
// Sin base de datos, para poder probarlo (tests/alertas.test.mjs). La consulta está en `alertas.ts`.
//
// Un proceso cerrado (Certificado o Desertó) no tiene alertas: ya no hay nada que hacer en él.

import { calcularSeguimiento, calcularVencimientos, type ChecklistItem } from "@/lib/seguimiento-evidencias";
import { evaluarRiesgoDesercion } from "@/lib/desercion";
import { advertenciaPlazoCulminacion, plazoMaximoCulminacion } from "@/lib/plazo-culminacion";
import { causalDelLlamado, causalLlamadoTexto } from "@/lib/llamado-atencion";
import {
  PLAZO_BITACORA_NOVEDAD_HABILES,
  PLAZO_REGISTRO_NOVEDAD_HABILES,
  plazoBitacoraNovedad,
  plazoRegistroNovedad,
} from "@/lib/novedades-plazos";
import { etiquetaOrigenPlan } from "@/lib/momentos";
import type { EstadoEvidencia } from "@/generated/prisma/enums";

// En el orden en que se muestran: primero lo que puede terminar el proceso, después lo que pide una
// medida del instructor, y al final lo que es atraso o constancia.
export const CAUSALES_ALERTA = [
  "RIESGO_DESERCION",
  "PLAZO_24_MESES",
  "LLAMADO_ATENCION",
  "PLAN_MEJORAMIENTO",
  "EVIDENCIA_ATRASADA",
  "EVIDENCIA_RECHAZADA",
  "NOVEDAD_FUERA_DE_PLAZO",
] as const;
export type CausalAlerta = (typeof CAUSALES_ALERTA)[number];

export const CAUSAL_ALERTA_INFO: Record<CausalAlerta, { etiqueta: string; regla: string }> = {
  RIESGO_DESERCION: {
    etiqueta: "Riesgo de deserción",
    regla:
      "Terminó la ficha sin presentar la planeación (Momento 1), o interrumpió y no consiguió alternativa nueva avalada (guía §9.1.1 y §7). SEPA solo señala: la deserción la declara Coordinación.",
  },
  PLAZO_24_MESES: {
    etiqueta: "Plazo de 24 meses",
    regla:
      "Ficha del Acuerdo 007 de 2012 con el plazo para culminar vencido, o con una etapa productiva que terminaría después de él. Solo advierte.",
  },
  LLAMADO_ATENCION: {
    etiqueta: "Causal de llamado de atención",
    regla: "Una bitácora o un Momento lleva más de 15 días vencido, o hay dos o más vencidos a la vez. El llamado lo envía el instructor desde Seguimiento.",
  },
  PLAN_MEJORAMIENTO: {
    etiqueta: "Planes de mejoramiento",
    regla: "Plan vigente con el plazo vencido y sin cerrar, plan cerrado como No cumplido, o plan devuelto por Coordinación para corregir (guía §9.4).",
  },
  EVIDENCIA_ATRASADA: {
    etiqueta: "Evidencias atrasadas",
    regla: "Las mismas del semáforo de Seguimiento: la evidencia no está avalada y su plazo ya pasó.",
  },
  EVIDENCIA_RECHAZADA: {
    etiqueta: "Evidencias rechazadas sin volver a enviar",
    regla: "Se rechazó (o, en los Momentos 2 y 3, se devolvió) y el aprendiz todavía no la ha vuelto a enviar.",
  },
  NOVEDAD_FUERA_DE_PLAZO: {
    etiqueta: "Novedades fuera de plazo",
    regla: `Registrada después de los ${PLAZO_REGISTRO_NOVEDAD_HABILES} días hábiles del hecho, o sin anotar en la bitácora pasados ${PLAZO_BITACORA_NOVEDAD_HABILES} (guía §9.2). Solo advierte.`,
  },
};

// Dónde se resuelve cada alerta (la pantalla depende del rol; ver `enlaceResolver`).
export type DondeResolver = ChecklistItem["clave"] | "planes" | "novedades" | "llamado" | "desercion" | null;

export type Alerta = { causal: CausalAlerta; detalle: string; donde: DondeResolver };

type Estado = string;

export type AprendizParaAlertas = {
  estado: Estado;
  fechaInicioEtapaProductiva: Date | null;
  fechaFinEtapaProductiva: Date | null;
  totalBitacoras: number;
  bitacoraInicioTramo: number | null;
  ficha: {
    fechaLimiteIniciarEP: Date | null;
    fechaFinFormacion: Date | null;
    reglamento: string | null;
    fechaInicioProductiva: Date | null;
  } | null;
  // La solicitud de alternativa vigente (la más reciente).
  alternativa: { estado: Estado; fechaAval: Date | null } | null;
  formalizacion: { estado: Estado; fechaAval: Date | null } | null;
  concertacion: { estado: Estado; fecha: Date | null } | null;
  bitacoras: { numero: number; estado: EstadoEvidencia; fechaAval: Date | null }[];
  // Momentos 2 y 3 (nunca las reuniones extraordinarias).
  momentos: { numero: number; estado: Estado; fechaAval: Date | null }[];
  certificacion: { estado: Estado; fechaAval: Date | null } | null;
  novedades: { fechaHecho: Date; createdAt: Date; fechaAnotacionBitacora: Date | null }[];
  interrupciones: { fechaInterrupcion: Date; createdAt: Date }[];
  aplazamientos: { fechaSuspension: Date; createdAt: Date }[];
  planes: { estado: Estado; fechaLimite: Date | null; momento: number }[];
  ultimoLlamado: Date | null;
};

const PROCESO_CERRADO = new Set(["CERTIFICADO", "DESERTADO"]);

// Días de calendario guardados a medianoche UTC (fechas límite, días del hecho).
// Formateadores creados una sola vez: esta pantalla formatea miles de fechas (13 dic 2026).
const FORMATO_DIA = new Intl.DateTimeFormat("es-CO", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" });
const FORMATO_MOMENTO = new Intl.DateTimeFormat("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "long", year: "numeric" });
function dia(fecha: Date): string {
  return FORMATO_DIA.format(fecha);
}
// Momentos reales (avales, registros): se muestran en Colombia.
function momento(fecha: Date | null): string {
  if (!fecha) return "";
  return ` el ${FORMATO_MOMENTO.format(fecha)}`;
}

const ETIQUETA_EVIDENCIA: Record<ChecklistItem["clave"], string> = {
  alternativa: "Alternativa EP",
  formalizacion: "Formalización",
  concertacion: "Concertación (Momento 1)",
  bitacoras: "Bitácoras",
  evaluaciones: "Evaluaciones (Momentos 2 y 3)",
  certificacion: "Certificación del empresario",
};

export function alertasDelAprendiz(a: AprendizParaAlertas, hoy: Date): Alerta[] {
  if (PROCESO_CERRADO.has(a.estado)) return [];
  const alertas: Alerta[] = [];
  const agregar = (causal: CausalAlerta, detalle: string, donde: DondeResolver) => alertas.push({ causal, detalle, donde });

  // Riesgo de deserción.
  const riesgo = evaluarRiesgoDesercion({
    hoy,
    estado: a.estado,
    fechaFinFormacionFicha: a.ficha?.fechaFinFormacion ?? null,
    concertacionFecha: a.concertacion?.fecha ?? null,
    practicaInterrumpida: a.estado === "PRACTICA_INTERRUMPIDA",
  });
  if (riesgo.causa) agregar("RIESGO_DESERCION", riesgo.causa, "desercion");

  // Plazo de 24 meses.
  const plazo = advertenciaPlazoCulminacion({
    plazo: plazoMaximoCulminacion(a.ficha),
    fechaFin: a.fechaFinEtapaProductiva,
    hoy,
    estado: a.estado,
  });
  if (plazo) agregar("PLAZO_24_MESES", plazo, null);

  // Causal de llamado de atención: las mismas entregas de los avisos de plazo. Un Momento devuelto
  // no cuenta como agendado.
  const agendado = (n: number) => a.momentos.some((m) => m.numero === n && m.estado !== "RECHAZADA");
  const entregas = calcularVencimientos({
    hoy,
    estadoAprendiz: a.estado,
    fechaInicioEP: a.fechaInicioEtapaProductiva,
    fechaFinEP: a.fechaFinEtapaProductiva,
    concertacionAgendada: Boolean(a.concertacion),
    bitacoras: a.bitacoras,
    totalBitacoras: a.totalBitacoras,
    bitacoraInicioTramo: a.bitacoraInicioTramo ?? undefined,
    momento2Agendado: agendado(2),
    momento3Agendado: agendado(3),
  });
  const llamado = causalDelLlamado(entregas);
  if (llamado) {
    const vencidas = llamado.vencidas.map((v) => `${v.etiqueta} (${v.dias} ${v.dias === 1 ? "día" : "días"})`).join(", ");
    const ultimo = a.ultimoLlamado ? `Último llamado registrado${momento(a.ultimoLlamado)}.` : "Sin llamados registrados en SEPA.";
    agregar("LLAMADO_ATENCION", `${causalLlamadoTexto[llamado.causal]}: ${vencidas}. ${ultimo}`, "llamado");
  }

  // Planes de mejoramiento.
  for (const p of a.planes) {
    const origen = etiquetaOrigenPlan(p.momento);
    if (p.estado === "VIGENTE" && p.fechaLimite && p.fechaLimite < hoy) {
      agregar("PLAN_MEJORAMIENTO", `Plan de ${origen}: el plazo venció el ${dia(p.fechaLimite)} y el plan sigue sin cerrar.`, "planes");
    } else if (p.estado === "NO_CUMPLIDO") {
      agregar("PLAN_MEJORAMIENTO", `Plan de ${origen}: se cerró como No cumplido.`, "planes");
    } else if (p.estado === "DEVUELTO") {
      agregar("PLAN_MEJORAMIENTO", `Plan de ${origen}: Coordinación lo devolvió y el instructor debe corregirlo.`, "planes");
    }
  }

  // Evidencias atrasadas: el semáforo de Seguimiento.
  const checklist = calcularSeguimiento({
    hoy,
    fechaInicioEP: a.fechaInicioEtapaProductiva,
    fechaFinEP: a.fechaFinEtapaProductiva,
    fechaLimiteIniciarEPFicha: a.ficha?.fechaLimiteIniciarEP ?? null,
    alternativaAprobada: a.alternativa?.estado === "APROBADA",
    formalizacionAprobada: a.formalizacion?.estado === "APROBADA",
    concertacionAprobada: a.concertacion?.estado === "APROBADA",
    bitacoras: a.bitacoras,
    totalBitacoras: a.totalBitacoras,
    bitacoraInicioTramo: a.bitacoraInicioTramo ?? undefined,
    estadoAprendiz: a.estado,
    evaluacion2Aprobada: a.momentos.some((m) => m.numero === 2 && m.estado === "APROBADA"),
    evaluacion3Aprobada: a.momentos.some((m) => m.numero === 3 && m.estado === "APROBADA"),
    certificacionAprobada: a.certificacion?.estado === "APROBADA",
  });
  for (const c of checklist) {
    if (c.estado === "atrasada") agregar("EVIDENCIA_ATRASADA", `${ETIQUETA_EVIDENCIA[c.clave]}: ${c.detalle}`, c.clave);
  }

  // Evidencias rechazadas que el aprendiz no ha vuelto a enviar (al reenviar vuelven a PENDIENTE).
  const rechazada = (e: { estado: Estado } | null): e is { estado: Estado; fechaAval: Date | null } => e?.estado === "RECHAZADA";
  if (rechazada(a.alternativa)) agregar("EVIDENCIA_RECHAZADA", `Alternativa EP rechazada${momento(a.alternativa.fechaAval)}.`, "alternativa");
  if (rechazada(a.formalizacion)) agregar("EVIDENCIA_RECHAZADA", `Formalización rechazada${momento(a.formalizacion.fechaAval)}.`, "formalizacion");
  for (const b of [...a.bitacoras].sort((x, y) => x.numero - y.numero)) {
    if (b.estado === "RECHAZADA") agregar("EVIDENCIA_RECHAZADA", `Bitácora ${b.numero} rechazada${momento(b.fechaAval)}.`, "bitacoras");
  }
  for (const m of [...a.momentos].sort((x, y) => x.numero - y.numero)) {
    if (m.estado === "RECHAZADA") agregar("EVIDENCIA_RECHAZADA", `Momento ${m.numero} devuelto${momento(m.fechaAval)}.`, "evaluaciones");
  }
  if (rechazada(a.certificacion)) {
    agregar("EVIDENCIA_RECHAZADA", `Certificación del empresario rechazada${momento(a.certificacion.fechaAval)}.`, "certificacion");
  }

  // Novedades fuera de plazo: las propias y las que la guía también cuenta como novedad.
  const habiles = (n: number) => `${n} ${n === 1 ? "día hábil" : "días hábiles"}`;
  for (const n of a.novedades) {
    const registro = plazoRegistroNovedad(n.fechaHecho, n.createdAt);
    if (registro?.vencido) {
      agregar(
        "NOVEDAD_FUERA_DE_PLAZO",
        `Novedad del ${dia(n.fechaHecho)} registrada ${habiles(registro.transcurridos)} después (plazo: ${PLAZO_REGISTRO_NOVEDAD_HABILES}).`,
        "novedades",
      );
    }
    if (!n.fechaAnotacionBitacora) {
      const bitacora = plazoBitacoraNovedad(n.fechaHecho, null, hoy);
      if (bitacora?.vencido) {
        agregar(
          "NOVEDAD_FUERA_DE_PLAZO",
          `Novedad del ${dia(n.fechaHecho)} sin anotar en la bitácora: van ${habiles(bitacora.transcurridos)} (plazo: ${PLAZO_BITACORA_NOVEDAD_HABILES}).`,
          "novedades",
        );
      }
    }
  }
  for (const i of a.interrupciones) {
    const registro = plazoRegistroNovedad(i.fechaInterrupcion, i.createdAt);
    if (registro?.vencido) {
      agregar("NOVEDAD_FUERA_DE_PLAZO", `Interrupción del ${dia(i.fechaInterrupcion)} registrada ${habiles(registro.transcurridos)} después (plazo: ${PLAZO_REGISTRO_NOVEDAD_HABILES}).`, "novedades");
    }
  }
  for (const ap of a.aplazamientos) {
    const registro = plazoRegistroNovedad(ap.fechaSuspension, ap.createdAt);
    if (registro?.vencido) {
      agregar("NOVEDAD_FUERA_DE_PLAZO", `Aplazamiento del ${dia(ap.fechaSuspension)} registrado ${habiles(registro.transcurridos)} después (plazo: ${PLAZO_REGISTRO_NOVEDAD_HABILES}).`, "novedades");
    }
  }

  return alertas;
}

export type RolAlertas = "INSTRUCTOR" | "COORDINADOR" | "ADMIN" | "COORDINADOR_FORMACION";

// Pantalla donde se resuelve la alerta, según quién la ve. null = solo el expediente (Coordinación
// de Formación solo consulta; el plazo de 24 meses no tiene una acción en SEPA).
export function enlaceResolver(rol: RolAlertas, donde: DondeResolver, aprendizId: string): { href: string; texto: string } | null {
  if (!donde) return null;
  const conAprendiz = (ruta: string) => `${ruta}?aprendiz=${encodeURIComponent(aprendizId)}`;
  if (rol === "INSTRUCTOR") {
    const evidencia: Record<ChecklistItem["clave"], [string, string]> = {
      alternativa: ["/formulario/instructor/alternativas", "Alternativas EP"],
      formalizacion: ["/formulario/instructor/formalizaciones", "Formalizaciones"],
      concertacion: ["/formulario/instructor/evaluaciones", "Evaluaciones"],
      bitacoras: ["/formulario/instructor/bitacoras", "Bitácoras"],
      evaluaciones: ["/formulario/instructor/evaluaciones", "Evaluaciones"],
      certificacion: ["/formulario/instructor/certificacion", "Certificación"],
    };
    if (donde in evidencia) {
      const [ruta, texto] = evidencia[donde as ChecklistItem["clave"]];
      return { href: conAprendiz(ruta), texto };
    }
    if (donde === "planes") return { href: "/formulario/instructor/planes", texto: "Planes de mejoramiento" };
    if (donde === "novedades") return { href: "/formulario/instructor/novedades", texto: "Novedades" };
    if (donde === "llamado") return { href: "/formulario/instructor/seguimiento", texto: "Ir a Seguimiento" };
    return null;
  }
  if (rol === "COORDINADOR" || rol === "ADMIN") {
    if (donde === "alternativa") return { href: "/formulario/coordinador/alternativas", texto: "Alternativas EP" };
    if (donde === "planes") return { href: "/formulario/coordinador/planes", texto: "Planes de mejoramiento" };
    if (donde === "desercion") return { href: "/formulario/coordinador/aprendices", texto: "Aprendices" };
    return null;
  }
  return null;
}
