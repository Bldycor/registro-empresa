// Carga de escala SOLO en la base local PGlite (13 dic 2026): N aprendices ficticios repartidos en
// fichas e instructores ficticios, con evidencias en distintos estados. Cédulas 99003xxxxx
// (aprendices) y 990020xxxx (instructores), fichas 99920xx, empresa NIT 900999990-3.
// Uso, desde la raíz del proyecto, con el servidor PGlite en el puerto 55432:
//   DATABASE_URL="postgresql://postgres:postgres@localhost:55432/postgres?sslmode=disable" \
//     node scripts/escala/sembrar.mjs sembrar 4000 50 134   # aprendices, instructores, fichas
//   … node scripts/escala/sembrar.mjs borrar
// Se niega a correr contra cualquier otra base.
import { createJiti } from "jiti";
const raiz = process.cwd();
if (!process.env.DATABASE_URL?.includes("localhost:55432")) throw new Error("Solo contra la base local PGlite");
const jiti = createJiti(raiz + "/", { alias: { "@/": raiz + "/src/" } });
const { prismaBase: db } = await jiti.import(raiz + "/src/lib/prisma-base.ts");

const N = Number(process.argv[3] ?? 600);
const INSTRUCTORES = Number(process.argv[4] ?? 50), FICHAS = Number(process.argv[5] ?? 134);
const DIA = 864e5;
const pref = { ap: "99003", ins: "990020", ficha: "99920" };

async function borrar() {
  await db.user.deleteMany({ where: { cedula: { startsWith: pref.ap } } });
  await db.ficha.deleteMany({ where: { codigo: { startsWith: pref.ficha } } });
  await db.user.deleteMany({ where: { cedula: { startsWith: pref.ins } } });
  await db.empresa.deleteMany({ where: { nit: "900999990-3" } });
}
if (process.argv[2] === "borrar") { await borrar(); console.log("borrado"); process.exit(0); }
await borrar();

let semilla = 7; const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);
const hash = "$2a$10$abcdefghijklmnopqrstuuJ0Zp0bQ8Qe3wq8b7m9cY1Xb0uQkqYQO"; // no se usa para entrar
const empresa = await db.empresa.create({ data: { nit: "900999990-3", nombre: "EMPRESA ESCALA SAS", direccion: "Calle 1", departamento: "Antioquia", municipio: "Medellín" } });
const coords = ["CONTABILIDAD_FINANZAS", "COMERCIO_VENTAS", "GESTION_ADMINISTRATIVA_DOCUMENTAL", "VIRTUALIDAD"];
const instructores = [];
for (let i = 0; i < INSTRUCTORES; i++) {
  instructores.push(await db.user.create({ data: { email: `ins${i}@escala.invalid`, passwordHash: hash, nombres: `Instructor${i}`, apellidos: "Escala", cedula: `${pref.ins}${String(i).padStart(4, "0")}`, celular: "3000000000", direccionResidencia: "x", role: "INSTRUCTOR", coordinacion: coords[i % 4] } }));
}
const programas = ["ASESORÍA COMERCIAL", "CONTABILIZACIÓN DE OPERACIONES COMERCIALES Y FINANCIERAS", "GESTIÓN ADMINISTRATIVA", "ASISTENCIA ADMINISTRATIVA"];
const fichas = [];
for (let f = 0; f < FICHAS; f++) {
  fichas.push(await db.ficha.create({ data: { codigo: `${pref.ficha}${String(f).padStart(2, "0")}`, programa: programas[f % 4], estado: "EN_EJECUCION", nivelFormacion: "TECNICO", jornada: "MANANA", modalidadFormacion: "PRESENCIAL", reglamento: f % 5 === 0 ? "ACUERDO_007_2012" : "ACUERDO_009_2024", fechaFinFormacion: new Date(Date.UTC(2026, 3 + (f % 6), 1, 5)), fechaInicioProductiva: new Date(Date.UTC(2024, 6 + (f % 6), 1, 5)), instructorId: instructores[f % INSTRUCTORES].id } }));
}
const hoy = Date.UTC(2026, 11, 13, 5);
const VARS = ["APLICACION_CONOCIMIENTO","MEJORA_CONTINUA","FORTALECIMIENTO_OCUPACIONAL","OPORTUNIDAD_CALIDAD","RESPONSABILIDAD_AMBIENTAL","ADMINISTRACION_RECURSOS","SEGURIDAD_SALUD_TRABAJO","DOCUMENTACION_ETAPA_PRODUCTIVA","RELACIONES_INTERPERSONALES","TRABAJO_EQUIPO","SOLUCION_PROBLEMAS","CUMPLIMIENTO","ORGANIZACION"];
const PLAN = ["COMPETENCIAS_RESULTADOS_DEFINIDOS","ACTIVIDADES_PLANTEADAS","EVIDENCIAS_PLANTEADAS","AFILIACION_ARL","HORARIO_ACORDADO","PARTICIPACION_COFORMADOR"];
const t0 = Date.now();
const users = [], perfiles = [], alts = [], forms = [], conc = [], concVars = [], bits = [], evs = [], evVars = [], novs = [], planes = [], llamados = [];
for (let n = 0; n < N; n++) {
  const ficha = fichas[n % FICHAS]; const ins = instructores[(n % FICHAS) % INSTRUCTORES];
  const id = `escala-${n}`;
  const dias = Math.floor(azar() * 200) - 10; // días desde el inicio de EP
  const inicio = new Date(hoy - dias * DIA); const fin = new Date(inicio.getTime() + 180 * DIA);
  const estado = azar() < 0.06 ? "CERTIFICADO" : azar() < 0.04 ? "DESERTADO" : azar() < 0.03 ? "PRACTICA_INTERRUMPIDA" : "ACTIVO";
  users.push({ id, email: `ap${n}@escala.invalid`, passwordHash: hash, nombres: `Aprendiz${n}`, apellidos: "Escala Prueba", cedula: `${pref.ap}${String(n).padStart(5, "0")}`, celular: "3000000000", direccionResidencia: "x", role: "APRENDIZ", fichaId: ficha.id, estado, fechaInicioEtapaProductiva: dias >= 0 || azar() < 0.5 ? inicio : null, fechaFinEtapaProductiva: fin, alternativaEtapaProductiva: "CONTRATO_APRENDIZAJE" });
  perfiles.push({ userId: id, empresaPatrocinadora: empresa.nombre, direccionEmpresa: "Calle 1", nitEmpresa: empresa.nit, empresaId: empresa.id, nombreCoformador: "Coformador Escala", cargoCoformador: "Jefe", correoCoformador: `cof${n}@escala.invalid`, celularCoformador: "3000000000" });
  const r = azar();
  alts.push({ userId: id, tipoSolicitud: "SELECCION", fechaSolicitud: new Date(inicio.getTime() - 10 * DIA), alternativa: "CONTRATO_APRENDIZAJE", fechaInicioEjecucion: inicio, fechaFinEjecucion: fin, archivoUrl: `http://localhost/escala/${n}/alt.pdf`, estado: r < 0.8 ? "APROBADA" : r < 0.9 ? "PENDIENTE" : "RECHAZADA", fechaAval: r < 0.8 || r >= 0.9 ? new Date(inicio.getTime() - 5 * DIA) : null });
  if (dias < 0) continue;
  forms.push({ userId: id, tipoDocumento: "CONTRATO", archivoUrl: `http://localhost/escala/${n}/form.pdf`, fecha: inicio, estado: azar() < 0.9 ? "APROBADA" : "PENDIENTE", fechaAval: inicio, avaladoPorId: ins.id });
  if (dias > 12) {
    const cid = `escala-c-${n}`;
    conc.push({ id: cid, userId: id, fecha: new Date(inicio.getTime() + 10 * DIA), horaInicio: "08:00", horaFin: "09:00", archivoUrl: `http://localhost/escala/${n}/m1.pdf`, actividadesDesarrollar: "Atender clientes\nRegistrar ventas", estado: azar() < 0.9 ? "APROBADA" : "PENDIENTE", avaladoPorId: ins.id, fechaAval: new Date(inicio.getTime() + 11 * DIA) });
    for (const v of PLAN) concVars.push({ concertacionId: cid, variable: v, valoracion: "SATISFACTORIO" });
  }
  const vencidas = Math.min(6, Math.floor(dias / 30));
  for (let b = 1; b <= vencidas; b++) {
    const e = azar(); if (e < 0.12) continue; // no entregada
    bits.push({ id: `escala-b-${n}-${b}`, userId: id, numero: b, periodoDesde: new Date(inicio.getTime() + (b - 1) * 30 * DIA), periodoHasta: new Date(inicio.getTime() + b * 30 * DIA), fechaLimite: new Date(inicio.getTime() + (b * 30 + 5) * DIA), fechaEntrega: new Date(inicio.getTime() + (b * 30 + 3) * DIA), archivoUrl: `http://localhost/escala/${n}/b${b}.pdf`, estado: e < 0.75 ? "APROBADA" : e < 0.92 ? "PENDIENTE" : "RECHAZADA", fechaAval: e < 0.75 || e >= 0.92 ? new Date(inicio.getTime() + (b * 30 + 6) * DIA) : null, avaladoPorId: ins.id });
  }
  for (const m of [2, 3]) {
    if (dias < (m === 2 ? 95 : 175)) continue;
    const e = azar(); if (e < 0.15) continue;
    const eid = `escala-e-${n}-${m}`;
    evs.push({ id: eid, userId: id, numero: m, fecha: new Date(inicio.getTime() + (m === 2 ? 90 : 170) * DIA), horaInicio: "10:00", horaFin: "11:00", modalidad: "VIRTUAL", archivoUrl: `http://localhost/escala/${n}/m${m}.pdf`, estado: e < 0.8 ? "APROBADA" : e < 0.93 ? "PENDIENTE" : "RECHAZADA", fechaAval: new Date(inicio.getTime() + (m === 2 ? 91 : 171) * DIA), avaladoPorId: ins.id, juicioFinal: m === 3 ? "APROBADO" : null });
    VARS.forEach((v, i) => evVars.push({ evaluacionId: eid, variable: v, categoria: i < 8 ? "TECNICO" : "ACTITUDINAL", valoracion: azar() < 0.9 ? "SATISFACTORIO" : "POR_MEJORAR", observaciones: "Observación de prueba" }));
  }
  if (azar() < 0.33) novs.push({ userId: id, tipo: "CAMBIO_COFORMADOR", descripcion: "Cambio de jefe", fechaHecho: new Date(inicio.getTime() + 20 * DIA), createdAt: new Date(inicio.getTime() + (azar() < 0.3 ? 30 : 21) * DIA), fechaAnotacionBitacora: azar() < 0.6 ? new Date(inicio.getTime() + 25 * DIA) : null, registradaPorId: id });
  if (azar() < 0.1) planes.push({ userId: id, momento: azar() < 0.5 ? 0 : 2, resultadosNoSuperados: "x", actividades: "x", evidencias: "x", llamadosPrevios: "x", diasPlazo: 15, estado: ["VIGENTE", "NO_CUMPLIDO", "DEVUELTO", "CUMPLIDO", "POR_AUTORIZAR"][Math.floor(azar() * 5)], fechaLimite: new Date(hoy - Math.floor(azar() * 30 - 15) * DIA), creadoPorId: ins.id });
  if (azar() < 0.15) llamados.push({ userId: id, enviadoPorId: ins.id, causal: "ENTREGAS_ACUMULADAS", detalle: "Bitácora 2 y 3", createdAt: new Date(hoy - 5 * DIA) });
}
const lote = async (modelo, filas) => { for (let i = 0; i < filas.length; i += 500) await db[modelo].createMany({ data: filas.slice(i, i + 500) }); };
await lote("user", users); await lote("companyProfile", perfiles); await lote("seleccionAlternativaEP", alts); await lote("formalizacionEtapaProductiva", forms);
await lote("concertacionFuncion", conc); await lote("concertacionVariable", concVars); await lote("bitacora", bits); await lote("evaluacion", evs); await lote("evaluacionVariable", evVars);
await lote("novedadEtapaProductiva", novs); await lote("planMejoramiento", planes); await lote("llamadoAtencion", llamados);
console.log(JSON.stringify({ aprendices: users.length, bitacoras: bits.length, evaluaciones: evs.length, novedades: novs.length, planes: planes.length, llamados: llamados.length, ms: Date.now() - t0 }));
await db.$disconnect();
