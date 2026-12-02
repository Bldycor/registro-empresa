import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { EstadoAprendiz } from "@/generated/prisma/enums";
import { calcularSeguimiento, type ChecklistItem } from "@/lib/seguimiento-evidencias";
import { evaluarRiesgoDesercion } from "@/lib/desercion";
import { plazoBitacoraNovedad, plazoRegistroNovedad } from "@/lib/novedades";
import { estaAbierto } from "@/lib/plan-mejoramiento";
import { advertenciaPlazoCulminacion, plazoMaximoCulminacion } from "@/lib/plazo-culminacion";
import { aprendicesActivosPorInstructor } from "@/lib/carga-instructor";
import { superaTope } from "@/lib/tope-instructor";
import { fechaEnColombia } from "@/lib/plazos-institucionales";
import {
  CoordinacionValues,
  alternativaEtapaProductivaLabel,
  coordinacionLabel,
  estadoAprendizLabel,
  type AlternativaEtapaProductivaValue,
  type CoordinacionValue,
} from "@/lib/validations";
import { calcularSlotsBitacoras } from "@/lib/bitacora-fechas";
import { TODAS_LAS_VARIABLES, variableLabel } from "@/lib/evaluacion-variables";
import { FICHA_REAL, USUARIO_REAL } from "@/lib/entrenamiento";

// Consultas y reportes (requisitos §3.5). Una sola consulta alimenta los tres reportes, que se
// reparten la información para no repetirla:
// - Métricas: solo totales.
// - Cumplimiento: cómo va cada evidencia en conjunto, y quiénes están en riesgo y por qué.
// - Listado: una fila por aprendiz con su avance.
// Los mismos filtros aplican a los tres, en pantalla y en el Excel. Todo es de solo consulta: el
// instructor ve a todos los aprendices y Coordinación también (requisitos §3.5).

export type FiltrosReporte = {
  ficha: string;
  // Programa de formación de la ficha (lo usa sobre todo el tablero de Coordinación de Formación).
  programa: string;
  instructor: string;
  // Coordinación del instructor de la ficha (9 nov 2026): un aprendiz pertenece a la coordinación
  // del instructor que lo acompaña. "SIN" = fichas sin instructor o instructor sin coordinación.
  coordinacion: string;
  empresa: string;
  estado: string;
  // Rango sobre la fecha de inicio de la Etapa Productiva, "YYYY-MM-DD".
  desde: string;
  hasta: string;
};

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export function leerFiltros(
  fuente: URLSearchParams | Record<string, string | string[] | undefined>,
): FiltrosReporte {
  const valor = (k: string): string => {
    const v = fuente instanceof URLSearchParams ? fuente.get(k) : fuente[k];
    return (Array.isArray(v) ? v[0] : (v ?? "")).trim();
  };
  const estado = valor("estado");
  const desde = valor("desde");
  const hasta = valor("hasta");
  return {
    ficha: valor("ficha"),
    programa: valor("programa"),
    instructor: valor("instructor"),
    coordinacion: (CoordinacionValues as readonly string[]).includes(valor("coordinacion")) || valor("coordinacion") === "SIN" ? valor("coordinacion") : "",
    empresa: valor("empresa"),
    estado: estado in estadoAprendizLabel ? estado : "",
    desde: FECHA.test(desde) ? desde : "",
    hasta: FECHA.test(hasta) ? hasta : "",
  };
}

// Sin ningún filtro: todo el centro.
export const SIN_FILTROS: FiltrosReporte = {
  ficha: "",
  programa: "",
  instructor: "",
  coordinacion: "",
  empresa: "",
  estado: "",
  desde: "",
  hasta: "",
};

// Los filtros activos como query string, para el enlace del Excel.
export function filtrosAQuery(f: FiltrosReporte): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v) q.set(k, v);
  return q.toString();
}

const ETIQUETA_EVIDENCIA: Record<ChecklistItem["clave"], string> = {
  alternativa: "Alternativa EP",
  formalizacion: "Formalización",
  concertacion: "Concertación (Momento 1)",
  bitacoras: "Bitácoras",
  evaluaciones: "Evaluaciones (Momentos 2 y 3)",
  certificacion: "Certificación del empresario",
};

function estadoMomento(ev: { estado: string; juicioFinal?: string | null } | undefined, finalizado: string): string {
  if (!ev) return "Sin agendar";
  if (ev.estado !== "APROBADA") return "Agendado";
  if (ev.juicioFinal === "APROBADO") return `${finalizado} · Aprobado`;
  if (ev.juicioFinal === "NO_APROBADO") return `${finalizado} · No aprobado`;
  return finalizado;
}

const estadoCertificacion: Record<string, string> = {
  APROBADA: "Aprobada",
  PENDIENTE: "En revisión",
  RECHAZADA: "Rechazada",
};

// Aprendices de una coordinación: la del instructor de su ficha. Se suma a `ficha` con AND para no
// pisar los demás filtros de la ficha.
export function filtroCoordinacion(coordinacion: string): Prisma.UserWhereInput {
  if (!coordinacion) return {};
  if (coordinacion === "SIN") {
    return { AND: [{ OR: [{ ficha: null }, { ficha: { instructor: null } }, { ficha: { instructor: { coordinacion: null } } }] }] };
  }
  return { AND: [{ ficha: { instructor: { coordinacion: coordinacion as CoordinacionValue } } }] };
}

// Las coordinaciones para los selectores, con «Sin coordinación» al final.
export const OPCIONES_COORDINACION = [
  ...CoordinacionValues.map((c) => ({ valor: c as string, etiqueta: coordinacionLabel[c] })),
  { valor: "SIN", etiqueta: "Sin coordinación" },
];

export function etiquetaCoordinacion(valor: string): string {
  return OPCIONES_COORDINACION.find((o) => o.valor === valor)?.etiqueta ?? valor;
}

export async function construirReporte(f: FiltrosReporte) {
  const ficha: Prisma.FichaWhereInput = {
    ...(f.ficha ? { codigo: f.ficha } : {}),
    ...(f.programa ? { programa: f.programa } : {}),
    ...(f.instructor ? { instructorId: f.instructor } : {}),
  };
  const where: Prisma.UserWhereInput = {
    role: "APRENDIZ",
    // El caso de entrenamiento no cuenta en ningún indicador (src/lib/entrenamiento.ts).
    ...USUARIO_REAL,
    ...(Object.keys(ficha).length ? { ficha } : {}),
    ...filtroCoordinacion(f.coordinacion),
    ...(f.estado ? { estado: f.estado as EstadoAprendiz } : {}),
    ...(f.empresa ? { companyProfile: { empresaPatrocinadora: f.empresa } } : {}),
    ...(f.desde || f.hasta
      ? {
          fechaInicioEtapaProductiva: {
            ...(f.desde ? { gte: new Date(`${f.desde}T00:00:00.000Z`) } : {}),
            ...(f.hasta ? { lte: new Date(`${f.hasta}T00:00:00.000Z`) } : {}),
          },
        }
      : {}),
  };

  const [aprendices, fichas, instructores, empresas, primeraBitacora] = await Promise.all([
    prisma.user.findMany({
      where,
      select: {
        id: true,
        nombres: true,
        apellidos: true,
        tipoDocumento: true,
        cedula: true,
        estado: true,
        fechaInicioEtapaProductiva: true,
        fechaFinEtapaProductiva: true,
        totalBitacoras: true,
        bitacoraInicioTramo: true,
        ficha: {
          select: {
            codigo: true,
            programa: true,
            fechaLimiteIniciarEP: true,
            fechaFinFormacion: true,
            fechaInicioProductiva: true,
            reglamento: true,
            instructor: { select: { id: true, nombres: true, apellidos: true, coordinacion: true } },
          },
        },
        companyProfile: { select: { empresaPatrocinadora: true, nitEmpresa: true, sucursal: { select: { nombre: true } } } },
        seleccionesAlternativa: { select: { estado: true, alternativa: true }, orderBy: { createdAt: "desc" }, take: 1 },
        formalizacionEtapaProductiva: { select: { estado: true } },
        concertacionFuncion: { select: { estado: true, fecha: true } },
        bitacoras: { select: { numero: true, estado: true, fechaLimite: true, fechaEntrega: true, fechaAval: true } },
        evaluaciones: {
          where: { numero: { in: [2, 3] }, esExtraordinario: false },
          select: { numero: true, estado: true, juicioFinal: true, variables: { select: { variable: true, valoracion: true } } },
        },
        certificacionEmpresario: { select: { estado: true } },
        // Novedades de la guía §9.2, con sus dos plazos (ver src/lib/novedades.ts).
        novedadesEP: { select: { fechaHecho: true, createdAt: true, fechaAnotacionBitacora: true } },
        // Planes de mejoramiento de la guía §9.4 (ver src/lib/plan-mejoramiento.ts). Solo cuentan.
        planesMejoramiento: { select: { estado: true, fechaLimite: true } },
        interrupcionesEP: { select: { fechaInterrupcion: true, createdAt: true } },
        aplazamientosEP: { select: { fechaSuspension: true, createdAt: true } },
      },
      orderBy: [{ nombres: "asc" }, { apellidos: "asc" }],
    }),
    prisma.ficha.findMany({
      where: { aprendices: { some: {} }, ...FICHA_REAL },
      select: { codigo: true, programa: true },
      orderBy: { codigo: "asc" },
    }),
    prisma.user.findMany({
      where: { role: "INSTRUCTOR", ...USUARIO_REAL },
      select: { id: true, nombres: true, apellidos: true },
      orderBy: [{ nombres: "asc" }, { apellidos: "asc" }],
    }),
    prisma.companyProfile.findMany({
      where: { user: { role: "APRENDIZ", ...USUARIO_REAL } },
      distinct: ["empresaPatrocinadora"],
      select: { empresaPatrocinadora: true },
      orderBy: { empresaPatrocinadora: "asc" },
    }),
    // Desde cuándo SEPA recibe bitácoras: la primera que se registró en el sistema.
    prisma.bitacora.aggregate({ where: { user: USUARIO_REAL }, _min: { createdAt: true } }),
  ]);

  const hoy = new Date();

  const porEstado = Object.fromEntries(Object.keys(estadoAprendizLabel).map((k) => [k, 0])) as Record<string, number>;
  // Puntualidad de bitácoras: solo cuentan las que vencían cuando SEPA ya las recibía. Las de antes
  // (`cargaInicial`) se subieron después porque la plataforma llegó más tarde que la práctica, y
  // medirlas como «tarde» reflejaría la llegada de SEPA, no al aprendiz (verificado el 26 oct 2026:
  // 23 de 46 vencían antes de la primera bitácora registrada, el 31 ago 2026).
  const inicioRegistro = primeraBitacora._min.createdAt;
  const bitacoras = { entregadas: 0, aTiempo: 0, conAtraso: 0, aprobadas: 0, cargaInicial: 0, inicioRegistro };
  const momento3 = { aprobados: 0, noAprobados: 0 };
  const novedades = { total: 0, fueraDePlazo: 0, sinAnotarEnBitacora: 0 };
  const planesMejoramiento = { total: 0, abiertos: 0, vencidos: 0, noCumplidos: 0 };
  let conAdvertenciaPlazo = 0;
  // Cada aprendiz en UN solo grupo, para que los indicadores sumen siempre el total y se lean de
  // un vistazo (pedido de Coordinación, 9 oct 2026): primero lo que dice su estado, y entre los
  // activos, si tiene algo vencido o no.
  // Gestión de la etapa productiva (18 nov 2026, funciones de las Res. 4016 y 4017 de 2009): con qué
  // alternativa está cada aprendiz, en qué empresas, y qué evidencias están hoy devueltas.
  const alternativas = new Map<string, number>();
  let alternativasPendientes = 0;
  const empresasFormadoras = new Map<string, number>();
  const devueltas = { alternativa: 0, formalizacion: 0, bitacoras: 0, certificacion: 0 };
  const semaforo = { alDia: 0, enRiesgo: 0, porCertificar: 0, certificados: 0, enPausa: 0, sinIniciar: 0 };
  const rubrica = { valoradas: 0, satisfactorio: 0 };
  // La rúbrica criterio por criterio, para ver qué hay que reforzar en la formación.
  const porCriterio = new Map(TODAS_LAS_VARIABLES.map((v) => [v, { satisfactorio: 0, porMejorar: 0 }]));
  // Curva de avance de bitácoras: cada una con su fecha límite (lo esperado), su entrega y su aval.
  const curva: { limite: Date; entrega: Date | null; aval: Date | null }[] = [];
  const matriz = Object.fromEntries(
    (Object.keys(ETIQUETA_EVIDENCIA) as ChecklistItem["clave"][]).map((clave) => [
      clave,
      { clave, etiqueta: ETIQUETA_EVIDENCIA[clave], completa: 0, atrasada: 0, proxima: 0, pendiente: 0 },
    ]),
  ) as Record<ChecklistItem["clave"], { clave: string; etiqueta: string; completa: number; atrasada: number; proxima: number; pendiente: number }>;
  // Avance de cada evidencia en piezas: hechas (avaladas) sobre previstas. El semáforo solo dice si
  // la evidencia está completa entera, y en las de varias piezas eso engaña: con la mitad de las
  // bitácoras avaladas, «completa» solo cuenta a quien ya tiene las seis (reportado el 26 oct
  // 2026). Bitácoras cuenta cada bitácora (hasta el total del aprendiz) y Evaluaciones los
  // Momentos 2 y 3; las demás, un documento por aprendiz. Solo suman quienes ya iniciaron la etapa
  // productiva (sin fecha de inicio aún no hay nada previsto) y no desertaron.
  const avance = Object.fromEntries(
    (Object.keys(ETIQUETA_EVIDENCIA) as ChecklistItem["clave"][]).map((clave) => [clave, { hechas: 0, previstas: 0 }]),
  ) as Record<ChecklistItem["clave"], { hechas: number; previstas: number }>;
  const enRiesgo: {
    id: string;
    nombre: string;
    ficha: string | null;
    instructor: string | null;
    atrasadas: string[];
    causaDesercion: string | null;
  }[] = [];

  // Consolidado por ficha y por programa de formación: las mismas cifras del reporte, cortadas
  // por grupo, para ver dónde está el problema sin leer aprendiz por aprendiz.
  type Grupo = {
    clave: string;
    etiqueta: string;
    aprendices: number;
    conAtrasos: number;
    porCertificar: number;
    certificados: number;
    bitacorasAprobadas: number;
    bitacorasPrevistas: number;
    rubricaSatisfactorio: number;
    rubricaValoradas: number;
    momento3Aprobados: number;
    momento3NoAprobados: number;
    novedades: number;
    novedadesFueraDePlazo: number;
    planesAbiertos: number;
  };
  const grupoVacio = (clave: string, etiqueta: string): Grupo => ({
    clave,
    etiqueta,
    aprendices: 0,
    conAtrasos: 0,
    porCertificar: 0,
    certificados: 0,
    bitacorasAprobadas: 0,
    bitacorasPrevistas: 0,
    rubricaSatisfactorio: 0,
    rubricaValoradas: 0,
    momento3Aprobados: 0,
    momento3NoAprobados: 0,
    novedades: 0,
    novedadesFueraDePlazo: 0,
    planesAbiertos: 0,
  });
  const porFicha = new Map<string, Grupo>();
  const porPrograma = new Map<string, Grupo>();

  const listado = aprendices.map((a) => {
    const nombre = `${a.nombres} ${a.apellidos}`;
    const instructor = a.ficha?.instructor ? `${a.ficha.instructor.nombres} ${a.ficha.instructor.apellidos}` : null;
    const m2 = a.evaluaciones.find((e) => e.numero === 2);
    const m3 = a.evaluaciones.find((e) => e.numero === 3);

    const checklist = calcularSeguimiento({
      hoy,
      fechaInicioEP: a.fechaInicioEtapaProductiva,
      fechaFinEP: a.fechaFinEtapaProductiva,
      fechaLimiteIniciarEPFicha: a.ficha?.fechaLimiteIniciarEP ?? null,
      alternativaAprobada: a.seleccionesAlternativa[0]?.estado === "APROBADA",
      formalizacionAprobada: a.formalizacionEtapaProductiva?.estado === "APROBADA",
      concertacionAprobada: a.concertacionFuncion?.estado === "APROBADA",
      bitacoras: a.bitacoras,
      totalBitacoras: a.totalBitacoras,
      bitacoraInicioTramo: a.bitacoraInicioTramo,
      estadoAprendiz: a.estado,
      evaluacion2Aprobada: m2?.estado === "APROBADA",
      evaluacion3Aprobada: m3?.estado === "APROBADA",
      certificacionAprobada: a.certificacionEmpresario?.estado === "APROBADA",
    });
    const riesgo = evaluarRiesgoDesercion({
      hoy,
      estado: a.estado,
      fechaFinFormacionFicha: a.ficha?.fechaFinFormacion ?? null,
      concertacionFecha: a.concertacionFuncion?.fecha ?? null,
      practicaInterrumpida: a.estado === "PRACTICA_INTERRUMPIDA",
    });

    // Métricas.
    porEstado[a.estado] = (porEstado[a.estado] ?? 0) + 1;
    for (const b of a.bitacoras) {
      if (b.estado === "APROBADA") bitacoras.aprobadas++;
      if (!b.fechaEntrega) continue;
      bitacoras.entregadas++;
      if (inicioRegistro && b.fechaLimite < inicioRegistro) {
        bitacoras.cargaInicial++;
        continue;
      }
      // A tiempo = entregada a más tardar el día límite, contado en Colombia.
      if (fechaEnColombia(b.fechaEntrega) <= b.fechaLimite.toISOString().slice(0, 10)) bitacoras.aTiempo++;
      else bitacoras.conAtraso++;
    }
    if (m3?.juicioFinal === "APROBADO") momento3.aprobados++;
    if (m3?.juicioFinal === "NO_APROBADO") momento3.noAprobados++;
    for (const ev of a.evaluaciones) {
      for (const v of ev.variables) {
        if (!v.valoracion) continue;
        rubrica.valoradas++;
        if (v.valoracion === "SATISFACTORIO") rubrica.satisfactorio++;
        const c = porCriterio.get(v.variable);
        if (c) c[v.valoracion === "SATISFACTORIO" ? "satisfactorio" : "porMejorar"]++;
      }
    }

    // Novedades (§9.2): las propias y las que la guía también cuenta como novedad.
    const novedadesAprendiz = [
      ...a.novedadesEP.map((n) => ({
        registro: plazoRegistroNovedad(n.fechaHecho, n.createdAt),
        sinAnotar: !n.fechaAnotacionBitacora,
        bitacora: plazoBitacoraNovedad(n.fechaHecho, n.fechaAnotacionBitacora, hoy),
      })),
      ...a.interrupcionesEP.map((i) => ({
        registro: plazoRegistroNovedad(i.fechaInterrupcion, i.createdAt),
        sinAnotar: false,
        bitacora: null,
      })),
      ...a.aplazamientosEP.map((ap) => ({
        registro: plazoRegistroNovedad(ap.fechaSuspension, ap.createdAt),
        sinAnotar: false,
        bitacora: null,
      })),
    ];
    const novedadesFueraDePlazo = novedadesAprendiz.filter((n) => n.registro?.vencido).length;
    const novedadesSinAnotar = novedadesAprendiz.filter((n) => n.sinAnotar).length;
    novedades.total += novedadesAprendiz.length;
    novedades.fueraDePlazo += novedadesFueraDePlazo;
    novedades.sinAnotarEnBitacora += novedadesSinAnotar;

    // Planes de mejoramiento (§9.4): cuántos siguen abiertos, con el plazo pasado, o se cerraron
    // como no cumplidos. Ninguno bloquea nada: son constancia del acompañamiento.
    const planesAprendiz = a.planesMejoramiento;
    const planesAbiertos = planesAprendiz.filter((pm) => estaAbierto(pm.estado)).length;
    const planesVencidos = planesAprendiz.filter(
      (pm) => pm.estado === "VIGENTE" && pm.fechaLimite !== null && pm.fechaLimite < hoy,
    ).length;
    const planesNoCumplidos = planesAprendiz.filter((pm) => pm.estado === "NO_CUMPLIDO").length;
    planesMejoramiento.total += planesAprendiz.length;
    planesMejoramiento.abiertos += planesAbiertos;
    planesMejoramiento.vencidos += planesVencidos;
    planesMejoramiento.noCumplidos += planesNoCumplidos;

    // Plazo de 24 meses del Acuerdo 007 (solo advertencia, ver src/lib/plazo-culminacion.ts).
    const advertenciaPlazo = advertenciaPlazoCulminacion({
      plazo: plazoMaximoCulminacion(a.ficha),
      fechaFin: a.fechaFinEtapaProductiva,
      hoy,
      estado: a.estado,
    });
    if (advertenciaPlazo) conAdvertenciaPlazo++;

    // Cumplimiento.
    for (const c of checklist) matriz[c.clave][c.estado]++;
    if (a.estado !== "DESERTADO" && a.fechaInicioEtapaProductiva) {
      // Lo esperado de cada bitácora: las del tramo vigente con su fecha según el inicio, y las de
      // tramos anteriores con la fecha límite que quedó guardada.
      const porNumero = new Map(a.bitacoras.map((b) => [b.numero, b]));
      const inicioTramo = a.bitacoraInicioTramo ?? 1;
      for (const b of a.bitacoras.filter((x) => x.numero < inicioTramo))
        curva.push({ limite: b.fechaLimite, entrega: b.fechaEntrega, aval: b.estado === "APROBADA" ? b.fechaAval : null });
      for (const slot of calcularSlotsBitacoras(a.fechaInicioEtapaProductiva, a.totalBitacoras, inicioTramo)) {
        const b = porNumero.get(slot.numero);
        curva.push({
          limite: slot.fechaLimite,
          entrega: b?.fechaEntrega ?? null,
          aval: b?.estado === "APROBADA" ? (b.fechaAval ?? b.fechaEntrega) : null,
        });
      }
      const sumar = (clave: ChecklistItem["clave"], hechas: number, previstas: number) => {
        avance[clave].hechas += hechas;
        avance[clave].previstas += previstas;
      };
      sumar("alternativa", a.seleccionesAlternativa[0]?.estado === "APROBADA" ? 1 : 0, 1);
      sumar("formalizacion", a.formalizacionEtapaProductiva?.estado === "APROBADA" ? 1 : 0, 1);
      sumar("concertacion", a.concertacionFuncion?.estado === "APROBADA" ? 1 : 0, 1);
      sumar(
        "bitacoras",
        Math.min(a.bitacoras.filter((b) => b.estado === "APROBADA").length, a.totalBitacoras),
        a.totalBitacoras,
      );
      sumar("evaluaciones", (m2?.estado === "APROBADA" ? 1 : 0) + (m3?.estado === "APROBADA" ? 1 : 0), 2);
      sumar("certificacion", a.certificacionEmpresario?.estado === "APROBADA" ? 1 : 0, 1);
    }
    const atrasadas = checklist.filter((c) => c.estado === "atrasada").map((c) => `${ETIQUETA_EVIDENCIA[c.clave]}: ${c.detalle}`);
    const necesitaAtencion = atrasadas.length > 0 || riesgo.enRiesgo;
    if (necesitaAtencion) {
      enRiesgo.push({ id: a.id, nombre, ficha: a.ficha?.codigo ?? null, instructor, atrasadas, causaDesercion: riesgo.causa });
    }
    // «Sin iniciar»: activo, sin nada vencido y todavía sin fecha de inicio de etapa productiva.
    // Antes contaba como «al día» y en práctica (26 oct 2026: 9 de 24 aprendices sin ficha ni
    // fecha se leían como 9 aprendices al día).
    const grupo: keyof typeof semaforo =
      a.estado === "CERTIFICADO"
        ? "certificados"
        : a.estado === "POR_CERTIFICAR"
          ? "porCertificar"
          : a.estado !== "ACTIVO"
            ? "enPausa"
            : necesitaAtencion
              ? "enRiesgo"
              : !a.fechaInicioEtapaProductiva
                ? "sinIniciar"
                : "alDia";
    semaforo[grupo]++;

    const alternativa = a.seleccionesAlternativa[0];
    if (alternativa?.estado === "APROBADA") alternativas.set(alternativa.alternativa, (alternativas.get(alternativa.alternativa) ?? 0) + 1);
    if (alternativa?.estado === "PENDIENTE") alternativasPendientes++;
    if (alternativa?.estado === "RECHAZADA") devueltas.alternativa++;
    if (a.formalizacionEtapaProductiva?.estado === "RECHAZADA") devueltas.formalizacion++;
    if (a.certificacionEmpresario?.estado === "RECHAZADA") devueltas.certificacion++;
    devueltas.bitacoras += a.bitacoras.filter((b) => b.estado === "RECHAZADA").length;
    // Empresa formadora: la del aprendiz que ya inició la etapa productiva y no desertó.
    const empresa = a.companyProfile?.empresaPatrocinadora?.trim();
    if (empresa && a.fechaInicioEtapaProductiva && a.estado !== "DESERTADO") {
      empresasFormadoras.set(empresa, (empresasFormadoras.get(empresa) ?? 0) + 1);
    }

    // Consolidado por ficha y por programa.
    const atrasosAprendiz = checklist.filter((c) => c.estado === "atrasada").length;
    const rubricaAprendiz = a.evaluaciones.flatMap((e) => e.variables);
    for (const [mapa, clave, etiqueta] of [
      [porFicha, a.ficha?.codigo ?? "sin-ficha", a.ficha?.codigo ?? "Sin ficha asignada"],
      [porPrograma, a.ficha?.programa ?? "sin-programa", a.ficha?.programa ?? "Sin programa"],
    ] as [Map<string, Grupo>, string, string][]) {
      const g = mapa.get(clave) ?? grupoVacio(clave, etiqueta);
      g.aprendices++;
      if (atrasosAprendiz > 0) g.conAtrasos++;
      if (a.estado === "POR_CERTIFICAR") g.porCertificar++;
      if (a.estado === "CERTIFICADO") g.certificados++;
      g.bitacorasAprobadas += a.bitacoras.filter((b) => b.estado === "APROBADA").length;
      g.bitacorasPrevistas += a.totalBitacoras;
      g.rubricaValoradas += rubricaAprendiz.filter((v) => v.valoracion !== null).length;
      g.rubricaSatisfactorio += rubricaAprendiz.filter((v) => v.valoracion === "SATISFACTORIO").length;
      if (m3?.juicioFinal === "APROBADO") g.momento3Aprobados++;
      if (m3?.juicioFinal === "NO_APROBADO") g.momento3NoAprobados++;
      g.novedades += novedadesAprendiz.length;
      g.novedadesFueraDePlazo += novedadesFueraDePlazo;
      g.planesAbiertos += planesAbiertos;
      mapa.set(clave, g);
    }

    // Listado.
    return {
      id: a.id,
      nombre,
      documento: `${a.tipoDocumento ?? ""} ${a.cedula}`.trim(),
      ficha: a.ficha?.codigo ?? null,
      programa: a.ficha?.programa ?? null,
      empresa: a.companyProfile?.empresaPatrocinadora ?? null,
      // NIT de la empresa co-formadora (lo registra el aprendiz en «Mi perfil»).
      nit: a.companyProfile?.nitEmpresa ?? null,
      // Sede dentro de la empresa (un NIT puede tener varias; 9 oct 2026).
      sede: a.companyProfile?.empresaPatrocinadora ? (a.companyProfile.sucursal?.nombre ?? "Sede principal") : null,
      instructor,
      instructorId: a.ficha?.instructor?.id ?? null,
      // La coordinación del instructor de la ficha (9 nov 2026).
      coordinacion: a.ficha?.instructor?.coordinacion ? coordinacionLabel[a.ficha.instructor.coordinacion] : null,
      // El grupo del panorama (al día, necesita atención…), el mismo para todos los informes.
      grupo,
      estado: estadoAprendizLabel[a.estado],
      inicioEP: a.fechaInicioEtapaProductiva,
      finEP: a.fechaFinEtapaProductiva,
      bitacorasAprobadas: a.bitacoras.filter((b) => b.estado === "APROBADA").length,
      totalBitacoras: a.totalBitacoras,
      novedades: novedadesAprendiz.length,
      novedadesFueraDePlazo,
      novedadesSinAnotar,
      planesMejoramiento: planesAprendiz.length,
      planesAbiertos,
      planesNoCumplidos,
      advertenciaPlazo,
      momento1: a.concertacionFuncion ? (a.concertacionFuncion.estado === "APROBADA" ? "Valorado" : "Agendado") : "Sin agendar",
      momento2: estadoMomento(m2, "Evaluado"),
      momento3: estadoMomento(m3, "Evaluado"),
      certificacion: a.certificacionEmpresario ? estadoCertificacion[a.certificacionEmpresario.estado] : "Sin cargar",
    };
  });

  // Tope de 80 aprendices activos por instructor (§9.1.3): indicador institucional, no del filtro.
  const activosPorInstructor = await aprendicesActivosPorInstructor(instructores.map((i) => i.id));
  const instructoresSobreTope = instructores.filter((i) => superaTope(activosPorInstructor.get(i.id) ?? 0)).length;

  // Primero quien tiene más evidencias atrasadas; la causal de deserción desempata.
  enRiesgo.sort(
    (x, y) => y.atrasadas.length - x.atrasadas.length || Number(Boolean(y.causaDesercion)) - Number(Boolean(x.causaDesercion)),
  );

  return {
    generado: hoy,
    filtros: f,
    opciones: {
      fichas: fichas.map((x) => x.codigo),
      programas: [...new Set(fichas.map((x) => x.programa).filter((p): p is string => Boolean(p)))].sort((a, b) =>
        a.localeCompare(b),
      ),
      instructores: instructores.map((i) => ({ id: i.id, nombre: `${i.nombres} ${i.apellidos}` })),
      empresas: empresas.map((e) => e.empresaPatrocinadora),
    },
    metricas: {
      aprendices: aprendices.length,
      semaforo,
      porEstado: Object.entries(porEstado).map(([estado, cantidad]) => ({
        estado,
        etiqueta: estadoAprendizLabel[estado as keyof typeof estadoAprendizLabel],
        cantidad,
      })),
      bitacoras,
      momento3,
      rubrica: {
        ...rubrica,
        porCriterio: TODAS_LAS_VARIABLES.map((v) => ({ variable: v, etiqueta: variableLabel[v], ...porCriterio.get(v)! })),
      },
      curvaBitacoras: curvaMensual(curva, hoy),
      novedades,
      planesMejoramiento,
      alertas: { plazo24Meses: conAdvertenciaPlazo, instructoresSobreTope },
      gestionEP: {
        alternativas: [...alternativas.entries()]
          .map(([tipo, cantidad]) => ({ tipo, etiqueta: alternativaEtapaProductivaLabel[tipo as AlternativaEtapaProductivaValue] ?? tipo, cantidad }))
          .sort((x, y) => y.cantidad - x.cantidad),
        alternativasPendientes,
        empresas: {
          total: empresasFormadoras.size,
          aprendices: [...empresasFormadoras.values()].reduce((t, n) => t + n, 0),
          principales: [...empresasFormadoras.entries()]
            .map(([nombre, aprendices]) => ({ nombre, aprendices }))
            .sort((x, y) => y.aprendices - x.aprendices || x.nombre.localeCompare(y.nombre))
            .slice(0, 5),
        },
        devueltas,
      },
    },
    cumplimiento: {
      porEvidencia: Object.values(matriz).map((e) => ({ ...e, avance: avance[e.clave as ChecklistItem["clave"]] })),
      enRiesgo,
    },
    consolidado: {
      porFicha: [...porFicha.values()].sort((x, y) => x.etiqueta.localeCompare(y.etiqueta)),
      porPrograma: [...porPrograma.values()].sort((x, y) => x.etiqueta.localeCompare(y.etiqueta)),
    },
    listado,
  };
}

export type Reporte = Awaited<ReturnType<typeof construirReporte>>;

// Curva de avance de bitácoras, mes a mes: al cierre de cada mes (el actual, hasta hoy), cuántas
// debían estar entregadas según el plan de cada aprendiz, cuántas lo estaban y cuántas ya tenían
// aval. Las fechas se guardan a medianoche de Colombia (05:00 UTC), y el corte de cada mes es el
// último instante antes del día 1 siguiente en Colombia.
export type PuntoCurva = { mes: string; etiqueta: string; esperadas: number; entregadas: number; avaladas: number; enCurso: boolean };

function curvaMensual(curva: { limite: Date; entrega: Date | null; aval: Date | null }[], hoy: Date): PuntoCurva[] {
  if (curva.length === 0) return [];
  const primera = curva.reduce((m, c) => (c.limite < m ? c.limite : m), curva[0].limite);
  const [yh, mh] = fechaEnColombia(hoy).split("-").map(Number);
  const puntos: PuntoCurva[] = [];
  for (let y = primera.getUTCFullYear(), m = primera.getUTCMonth(); y < yh || (y === yh && m <= mh - 1); m === 11 ? (y++, (m = 0)) : m++) {
    const finMes = new Date(Date.UTC(y, m + 1, 1, 5) - 1);
    const enCurso = y === yh && m === mh - 1;
    const corte = enCurso ? hoy : finMes;
    const hasta = (d: Date | null) => d !== null && d <= corte;
    puntos.push({
      mes: `${y}-${String(m + 1).padStart(2, "0")}`,
      etiqueta: new Date(Date.UTC(y, m, 15)).toLocaleDateString("es-CO", { month: "short", year: "2-digit", timeZone: "UTC" }),
      esperadas: curva.filter((c) => c.limite <= corte).length,
      entregadas: curva.filter((c) => hasta(c.entrega)).length,
      avaladas: curva.filter((c) => hasta(c.aval)).length,
      enCurso,
    });
  }
  return puntos;
}

// Los filtros activos en palabras, para el encabezado de la pantalla y la hoja de Métricas.
export function describirFiltros(r: Reporte): string {
  const f = r.filtros;
  const partes = [
    f.ficha && `Ficha ${f.ficha}`,
    f.programa && `Programa: ${f.programa}`,
    f.instructor && `Instructor: ${r.opciones.instructores.find((i) => i.id === f.instructor)?.nombre ?? "—"}`,
    f.coordinacion && `Coordinación: ${etiquetaCoordinacion(f.coordinacion)}`,
    f.empresa && `Empresa: ${f.empresa}`,
    f.estado && `Estado: ${estadoAprendizLabel[f.estado as keyof typeof estadoAprendizLabel]}`,
    (f.desde || f.hasta) &&
      ["Inicio de EP", f.desde && `desde ${f.desde}`, f.hasta && `hasta ${f.hasta}`].filter(Boolean).join(" "),
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : "Sin filtros";
}

// Porcentaje entero, o "—" cuando no hay base para calcularlo.
export function porcentaje(parte: number, total: number): string {
  return total > 0 ? `${Math.round((parte * 100) / total)} %` : "—";
}
