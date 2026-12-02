// Prepara o restaura el caso de entrenamiento (2 dic 2026; ver src/lib/entrenamiento.ts). Borra lo
// que haya del caso —cuentas 99000001xx, ficha 9999900 y su empresa— y lo vuelve a crear igual,
// con los PDF diligenciados de public/entrenamiento/. Todo es ficticio: los datos salen de
// src/data/entrenamiento-*.json, generados con SEPA-tutorial/entrenamiento/personas.py.
//
// - Valentina (caso completo): las seis evidencias avaladas, con sus fechas reales de abril a octubre
//   de 2026. Solo le falta que el instructor la marque «Por certificar».
// - Daniela (práctica): va en el día 76 de su etapa productiva el día en que se restaura. Tiene
//   avalados la alternativa, la formalización, el Momento 1 y la bitácora 1; la bitácora 2 espera
//   la revisión del instructor; la bitácora 3 y el Momento 2 los entrega quien se entrena.
//
// Escribe con `prismaBase` (sin una fila de auditoría por registro) y deja un solo evento
// ENTRENAMIENTO_RESTAURADO en la trazabilidad.

import bcrypt from "bcryptjs";
import { prismaBase } from "@/lib/prisma-base";
import { registrarAuditoria } from "@/lib/auditoria";
import { CEDULAS_ENTRENAMIENTO, CUENTAS_ENTRENAMIENTO, FICHA_ENTRENAMIENTO, correoEntrenamiento } from "@/lib/entrenamiento";
import completo from "@/data/entrenamiento-completo.json";
import practica from "@/data/entrenamiento-practica.json";
import type { VariableEvaluacion } from "@/generated/prisma/enums";

type Caso = typeof completo;
type Cuenta = (typeof CUENTAS_ENTRENAMIENTO)[keyof typeof CUENTAS_ENTRENAMIENTO];

const DIA_MS = 24 * 60 * 60 * 1000;
// Id fijo por cuenta: al restaurar, la cuenta se borra y se vuelve a crear con el mismo id, así que
// las sesiones abiertas con ella siguen sirviendo.
const idFijo = (c: Cuenta) => `entrenamiento-${c.cedula}`;
// Día del entrenamiento en que va Daniela: con inicio el 17/09/2026, el 2 dic 2026 es su día 76,
// la fecha de sus PDF. Restaurar otro día corre todas sus fechas para que siga a mitad de camino.
const DIA_PRACTICA = 76;
const INICIO_PRACTICA_PDF = Date.UTC(2026, 8, 17, 5);

// dd/mm/aaaa → medianoche de Colombia, como guarda SEPA las fechas.
function fecha(texto: string, correr = 0): Date {
  const [d, m, a] = texto.split("/").map(Number);
  return new Date(Date.UTC(a, m - 1, d, 5) + correr);
}

const VARIABLES: { variable: VariableEvaluacion; etiqueta: string }[] = [
  { variable: "APLICACION_CONOCIMIENTO", etiqueta: "Aplicación de conocimiento" },
  { variable: "MEJORA_CONTINUA", etiqueta: "Mejora continua" },
  { variable: "FORTALECIMIENTO_OCUPACIONAL", etiqueta: "Fortalecimiento ocupacional" },
  { variable: "OPORTUNIDAD_CALIDAD", etiqueta: "Oportunidad y calidad" },
  { variable: "RESPONSABILIDAD_AMBIENTAL", etiqueta: "Responsabilidad ambiental" },
  { variable: "ADMINISTRACION_RECURSOS", etiqueta: "Administración de recursos" },
  { variable: "SEGURIDAD_SALUD_TRABAJO", etiqueta: "Seguridad y salud en el trabajo" },
  { variable: "DOCUMENTACION_ETAPA_PRODUCTIVA", etiqueta: "Documentación etapa productiva" },
  { variable: "RELACIONES_INTERPERSONALES", etiqueta: "Relaciones interpersonales" },
  { variable: "TRABAJO_EQUIPO", etiqueta: "Trabajo en equipo" },
  { variable: "SOLUCION_PROBLEMAS", etiqueta: "Solución de problemas" },
  { variable: "CUMPLIMIENTO", etiqueta: "Cumplimiento" },
  { variable: "ORGANIZACION", etiqueta: "Organización" },
];

export type ResultadoEntrenamiento = {
  cuentas: { rol: string; nombre: string; cedula: string }[];
  diaPractica: number;
};

async function borrarCaso() {
  // Primero los aprendices (sus evidencias se van en cascada), después el instructor.
  await prismaBase.user.deleteMany({ where: { cedula: { in: CEDULAS_ENTRENAMIENTO }, role: "APRENDIZ" } });
  await prismaBase.ficha.deleteMany({ where: { codigo: FICHA_ENTRENAMIENTO } });
  await prismaBase.user.deleteMany({ where: { cedula: { in: CEDULAS_ENTRENAMIENTO } } });
  await prismaBase.empresa.deleteMany({ where: { nit: completo.empresa.nit } });
}

export async function restaurarEntrenamiento(origen: string): Promise<ResultadoEntrenamiento> {
  await borrarCaso();
  const pdf = (persona: "completo" | "practica", nombre: string) => `${origen}/entrenamiento/${persona}/${nombre}.pdf`;
  const hash = (c: Cuenta) => bcrypt.hash(c.cedula, 10); // contraseña = cédula, como toda cuenta nueva de SEPA

  const empresa = await prismaBase.empresa.create({
    data: {
      nit: completo.empresa.nit,
      nombre: completo.empresa.nombre,
      // Sin municipio ni departamento: SEPA los agrega al mostrar la dirección.
      direccion: completo.empresa.direccion.split(",")[0],
      departamento: "Antioquia",
      municipio: "Medellín",
    },
  });

  const ci = CUENTAS_ENTRENAMIENTO.instructor;
  const instructor = await prismaBase.user.create({
    data: {
      id: idFijo(ci),
      email: correoEntrenamiento(ci.usuario),
      passwordHash: await hash(ci),
      nombres: ci.nombres,
      apellidos: ci.apellidos,
      cedula: ci.cedula,
      tipoDocumento: "CC",
      celular: completo.instructor.telefono.replace(/\s/g, ""),
      direccionResidencia: "Sede principal del centro",
      departamento: "Antioquia",
      ciudad: "Medellín",
      role: "INSTRUCTOR",
    },
  });

  const ficha = await prismaBase.ficha.create({
    data: {
      codigo: FICHA_ENTRENAMIENTO,
      programa: "ASESORÍA COMERCIAL",
      estado: "EN_EJECUCION",
      nivelFormacion: "TECNICO",
      jornada: "MANANA",
      modalidadFormacion: "PRESENCIAL",
      reglamento: "ACUERDO_009_2024",
      fechaFinFormacion: fecha(completo.ficha.fechaFinLectiva),
      instructorId: instructor.id,
    },
  });

  // Lo común a los dos aprendices: cuenta, empresa, alternativa, formalización y Momento 1.
  async function aprendiz(cuenta: Cuenta, caso: Caso, persona: "completo" | "practica", correr: number) {
    const f = (t: string) => fecha(t, correr);
    const ep = caso.etapaProductiva;
    const user = await prismaBase.user.create({
      data: {
        id: idFijo(cuenta),
        email: correoEntrenamiento(cuenta.usuario),
        passwordHash: await hash(cuenta),
        nombres: cuenta.nombres,
        apellidos: cuenta.apellidos,
        cedula: cuenta.cedula,
        tipoDocumento: "CC",
        celular: caso.aprendiz.telefono.replace(/\s/g, ""),
        direccionResidencia: caso.aprendiz.direccion,
        departamento: "Antioquia",
        ciudad: "Medellín",
        role: "APRENDIZ",
        fichaId: ficha.id,
        fechaInicioEtapaProductiva: f(ep.inicio),
        fechaFinEtapaProductiva: f(ep.fin),
        alternativaEtapaProductiva: "CONTRATO_APRENDIZAJE",
        subtipoAlternativaEtapaProductiva: "CONTRATO_APRENDIZAJE_REGULAR",
        modalidadEjecucionEP: "PRESENCIAL",
        realizaEnExterior: false,
        rapsEtapaLectivaAprobados: true,
      },
    });
    await prismaBase.companyProfile.create({
      data: {
        userId: user.id,
        empresaPatrocinadora: empresa.nombre,
        direccionEmpresa: empresa.direccion,
        nitEmpresa: empresa.nit,
        empresaId: empresa.id,
        nombreCoformador: caso.coformador.nombre,
        cargoCoformador: caso.coformador.cargo,
        correoCoformador: caso.coformador.correo,
        celularCoformador: caso.coformador.telefono.replace(/\s/g, ""),
      },
    });
    await prismaBase.datosFormatoEP.create({
      data: { userId: user.id, correoInstitucional: caso.aprendiz.correoInstitucional, nitEmpresa: empresa.nit },
    });
    await prismaBase.seleccionAlternativaEP.create({
      data: {
        userId: user.id,
        tipoSolicitud: "SELECCION",
        fechaSolicitud: f(caso.alternativa.fechaSolicitud),
        alternativa: "CONTRATO_APRENDIZAJE",
        subtipoAlternativa: "CONTRATO_APRENDIZAJE_REGULAR",
        fechaInicioEjecucion: f(ep.inicio),
        fechaFinEjecucion: f(ep.fin),
        archivoUrl: pdf(persona, "alternativa"),
        estado: "APROBADA",
        fechaAval: f(caso.alternativa.fechaSolicitud),
        registroSofiaPlus: f(caso.alternativa.registroSofiaPlus),
      },
    });
    await prismaBase.formalizacionEtapaProductiva.create({
      data: {
        userId: user.id,
        tipoDocumento: caso.formalizacion.tipoDocumento,
        archivoUrl: pdf(persona, "formalizacion"),
        fecha: f(caso.formalizacion.fechaFirma),
        estado: "APROBADA",
        avaladoPorId: instructor.id,
        fechaAval: f(ep.inicio),
      },
    });
    const m1 = caso.momento1;
    await prismaBase.concertacionFuncion.create({
      data: {
        userId: user.id,
        fecha: f(m1.fecha),
        horaInicio: "08:00",
        horaFin: "09:00",
        competenciasDesarrollar: m1.competencias.join("\n"),
        resultadosAprendizaje: m1.resultados.join("\n"),
        actividadesDesarrollar: m1.actividades.join("\n"),
        evidenciasAprendizaje: m1.evidencias.join("\n"),
        observacionesAdicionales: m1.observaciones,
        archivoUrl: pdf(persona, "momento-1"),
        arlFechaAfiliacion: f(ep.arlFechaAfiliacion),
        arlNumeroPoliza: ep.arlPoliza,
        horario: ep.horario,
        estado: "APROBADA",
        avaladoPorId: instructor.id,
        fechaAval: f(m1.fecha),
        variables: {
          create: (["COMPETENCIAS_RESULTADOS_DEFINIDOS", "ACTIVIDADES_PLANTEADAS", "EVIDENCIAS_PLANTEADAS", "AFILIACION_ARL", "HORARIO_ACORDADO", "PARTICIPACION_COFORMADOR"] as const).map(
            (variable) => ({ variable, valoracion: "SATISFACTORIO" as const }),
          ),
        },
      },
    });
    return user;
  }

  async function bitacora(userId: string, caso: Caso, persona: "completo" | "practica", n: number, avalada: boolean, correr: number) {
    const f = (t: string) => fecha(t, correr);
    const b = caso.bitacoras[n - 1];
    const datos = (caso as Record<string, unknown>)[`bitacora${n}`] as { actividades: { descripcion: string; competencia: string; inicio: string; fin: string; evidencia: string; observacion: string }[] };
    await prismaBase.bitacora.create({
      data: {
        userId,
        numero: n,
        periodoDesde: f(b.desde),
        periodoHasta: f(b.hasta),
        fechaLimite: f(b.limite),
        fechaEntrega: f(b.entrega),
        archivoUrl: pdf(persona, `bitacora-${n}`),
        arlAfiliado: true,
        arlNivelRiesgo: "I",
        arlRiesgoCorresponde: true,
        arlTieneEPP: false,
        estado: avalada ? "APROBADA" : "PENDIENTE",
        avaladoPorId: avalada ? instructor.id : null,
        fechaAval: avalada ? new Date(f(b.entrega).getTime() + 2 * DIA_MS) : null,
        actividades: {
          create: datos.actividades.map((a) => ({
            descripcion: a.descripcion,
            competencias: a.competencia,
            fechaInicio: f(a.inicio),
            fechaFin: f(a.fin),
            evidenciaCumplimiento: a.evidencia,
            observaciones: a.observacion || null,
          })),
        },
      },
    });
  }

  // --- Valentina: el caso completo ---
  const valentina = await aprendiz(CUENTAS_ENTRENAMIENTO.completo, completo, "completo", 0);
  for (let n = 1; n <= 6; n++) await bitacora(valentina.id, completo, "completo", n, true, 0);
  const porMejorar = completo.momento2.porMejorar as Record<string, string>;
  const m2 = completo.momento2;
  await prismaBase.evaluacion.create({
    data: {
      userId: valentina.id,
      numero: 2,
      fecha: fecha(m2.fecha),
      horaInicio: "10:00",
      horaFin: "11:00",
      modalidad: "VIRTUAL",
      archivoUrl: pdf("completo", "momento-2"),
      retroalimentacionAprendiz: m2.observacionesAprendiz,
      estado: "APROBADA",
      avaladoPorId: instructor.id,
      fechaAval: fecha(m2.fecha),
      variables: {
        create: VARIABLES.map((v, i) => ({
          variable: v.variable,
          categoria: i < 8 ? ("TECNICO" as const) : ("ACTITUDINAL" as const),
          valoracion: porMejorar[v.etiqueta] ? ("POR_MEJORAR" as const) : ("SATISFACTORIO" as const),
          observaciones: porMejorar[v.etiqueta] ?? null,
        })),
      },
    },
  });
  const m3 = completo.momento3;
  await prismaBase.evaluacion.create({
    data: {
      userId: valentina.id,
      numero: 3,
      fecha: fecha(m3.fecha),
      horaInicio: "10:00",
      horaFin: "11:00",
      modalidad: "PRESENCIAL",
      archivoUrl: pdf("completo", "momento-3"),
      numeroVisitas: Number(m3.visitas),
      juicioFinal: "APROBADO",
      retroalimentacionCoformador: `${m3.retroCoformador.proceso} ${m3.retroCoformador.desempeno}`,
      retroalimentacionInstructor: `${m3.retroInstructor.proceso} ${m3.retroInstructor.desempeno}`,
      retroalimentacionAprendiz: `${m3.retroAprendiz.proceso} ${m3.retroAprendiz.desempeno}`,
      estado: "APROBADA",
      avaladoPorId: instructor.id,
      fechaAval: fecha(m3.fecha),
      variables: {
        create: VARIABLES.map((v, i) => ({
          variable: v.variable,
          categoria: i < 8 ? ("TECNICO" as const) : ("ACTITUDINAL" as const),
          valoracion: "SATISFACTORIO" as const,
        })),
      },
    },
  });
  await prismaBase.certificacionEmpresario.create({
    data: {
      userId: valentina.id,
      archivoUrl: pdf("completo", "certificacion"),
      fecha: fecha(completo.certificacion.fechaCarta),
      estado: "APROBADA",
      avaladoPorId: instructor.id,
      fechaAval: fecha(completo.certificacion.fechaCarta),
    },
  });

  // --- Daniela: a mitad de camino, con las fechas corridas al día de hoy ---
  const hoy = new Date();
  const inicioHoy = Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate(), 5) - DIA_PRACTICA * DIA_MS;
  const correr = Math.round((inicioHoy - INICIO_PRACTICA_PDF) / DIA_MS) * DIA_MS;
  const daniela = await aprendiz(CUENTAS_ENTRENAMIENTO.practica, practica as Caso, "practica", correr);
  await bitacora(daniela.id, practica as Caso, "practica", 1, true, correr);
  await bitacora(daniela.id, practica as Caso, "practica", 2, false, correr);

  await registrarAuditoria({
    accion: "ENTRENAMIENTO_RESTAURADO",
    entidad: "Ficha",
    entidadId: ficha.id,
    detalle: { ficha: FICHA_ENTRENAMIENTO, cuentas: CEDULAS_ENTRENAMIENTO },
  });

  return {
    cuentas: [
      { rol: "Instructor", nombre: `${ci.nombres} ${ci.apellidos}`, cedula: ci.cedula },
      { rol: "Aprendiz · caso completo", nombre: `${completo.aprendiz.nombre}`, cedula: CUENTAS_ENTRENAMIENTO.completo.cedula },
      { rol: "Aprendiz · práctica", nombre: `${practica.aprendiz.nombre}`, cedula: CUENTAS_ENTRENAMIENTO.practica.cedula },
    ],
    diaPractica: DIA_PRACTICA,
  };
}

// Estado del caso para la página de Coordinación: si existe y cuándo se preparó.
export async function estadoEntrenamiento() {
  const ficha = await prismaBase.ficha.findUnique({
    where: { codigo: FICHA_ENTRENAMIENTO },
    select: { createdAt: true, _count: { select: { aprendices: true } } },
  });
  return ficha ? { preparado: true, desde: ficha.createdAt, aprendices: ficha._count.aprendices } : { preparado: false as const };
}
