// Alertas consolidadas por causal (13 dic 2026): reúnen las reglas que SEPA ya aplica en otras
// pantallas. Datos ficticios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@/": new URL("../src/", import.meta.url).pathname } });
const { alertasDelAprendiz, enlaceResolver, CAUSALES_ALERTA, CAUSAL_ALERTA_INFO } = await jiti.import("../src/lib/alertas-reglas.ts");

const d = (s) => new Date(`${s}T00:00:00.000Z`);
const HOY = new Date("2026-12-13T15:00:00.000Z");

const base = {
  estado: "ACTIVO",
  fechaInicioEtapaProductiva: d("2026-08-01"),
  fechaFinEtapaProductiva: d("2027-01-28"),
  totalBitacoras: 6,
  bitacoraInicioTramo: 1,
  ficha: { fechaLimiteIniciarEP: null, fechaFinFormacion: null, reglamento: null, fechaInicioProductiva: null },
  alternativa: { estado: "APROBADA", fechaAval: d("2026-07-25") },
  formalizacion: { estado: "APROBADA", fechaAval: d("2026-08-05") },
  concertacion: { estado: "APROBADA", fecha: d("2026-08-10") },
  bitacoras: [1, 2, 3, 4].map((numero) => ({ numero, estado: "APROBADA", fechaAval: d("2026-12-01") })),
  momentos: [{ numero: 2, estado: "APROBADA", fechaAval: d("2026-11-01") }],
  certificacion: null,
  novedades: [],
  interrupciones: [],
  aplazamientos: [],
  planes: [],
  ultimoLlamado: null,
};
const causales = (a) => [...new Set(alertasDelAprendiz(a, HOY).map((x) => x.causal))];

test("un aprendiz al día no tiene alertas, y un proceso cerrado tampoco", () => {
  assert.deepEqual(alertasDelAprendiz(base, HOY), []);
  const atrasado = { ...base, bitacoras: [], concertacion: null };
  assert.ok(alertasDelAprendiz(atrasado, HOY).length > 0);
  assert.deepEqual(alertasDelAprendiz({ ...atrasado, estado: "CERTIFICADO" }, HOY), []);
  assert.deepEqual(alertasDelAprendiz({ ...atrasado, estado: "DESERTADO" }, HOY), []);
});

test("entregas vencidas: evidencias atrasadas y causal de llamado, con el último llamado", () => {
  const a = { ...base, bitacoras: [], ultimoLlamado: new Date("2026-12-01T15:00:00Z") };
  const alertas = alertasDelAprendiz(a, HOY);
  const llamado = alertas.find((x) => x.causal === "LLAMADO_ATENCION");
  assert.ok(llamado);
  assert.match(llamado.detalle, /más de 15 días vencida/);
  assert.match(llamado.detalle, /Último llamado registrado el 1 de diciembre de 2026/);
  assert.ok(alertas.some((x) => x.causal === "EVIDENCIA_ATRASADA" && x.donde === "bitacoras" && /^Bitácoras:/.test(x.detalle)));
  assert.match(alertasDelAprendiz({ ...a, ultimoLlamado: null }, HOY).find((x) => x.causal === "LLAMADO_ATENCION").detalle, /Sin llamados registrados/);
});

test("evidencias rechazadas o devueltas que no se han vuelto a enviar", () => {
  const a = {
    ...base,
    formalizacion: { estado: "RECHAZADA", fechaAval: new Date("2026-12-02T15:00:00Z") },
    bitacoras: [...base.bitacoras.slice(0, 3), { numero: 4, estado: "RECHAZADA", fechaAval: new Date("2026-12-05T15:00:00Z") }],
    momentos: [{ numero: 2, estado: "RECHAZADA", fechaAval: new Date("2026-12-06T15:00:00Z") }],
  };
  const rechazadas = alertasDelAprendiz(a, HOY).filter((x) => x.causal === "EVIDENCIA_RECHAZADA").map((x) => x.detalle);
  assert.deepEqual(rechazadas, [
    "Formalización rechazada el 2 de diciembre de 2026.",
    "Bitácora 4 rechazada el 5 de diciembre de 2026.",
    "Momento 2 devuelto el 6 de diciembre de 2026.",
  ]);
  // Reenviada, vuelve a PENDIENTE: ya no es alerta de rechazo.
  assert.ok(!causales({ ...base, formalizacion: { estado: "PENDIENTE", fechaAval: null } }).includes("EVIDENCIA_RECHAZADA"));
});

test("planes de mejoramiento: vencido sin cerrar, no cumplido y devuelto; cumplido no", () => {
  const a = {
    ...base,
    planes: [
      { estado: "VIGENTE", fechaLimite: d("2026-12-01"), momento: 2 },
      { estado: "VIGENTE", fechaLimite: d("2026-12-20"), momento: 2 },
      { estado: "NO_CUMPLIDO", fechaLimite: d("2026-10-01"), momento: 0 },
      { estado: "DEVUELTO", fechaLimite: null, momento: 3 },
      { estado: "CUMPLIDO", fechaLimite: d("2026-09-01"), momento: 1 },
    ],
  };
  const planes = alertasDelAprendiz(a, HOY).filter((x) => x.causal === "PLAN_MEJORAMIENTO").map((x) => x.detalle);
  assert.equal(planes.length, 3);
  assert.match(planes[0], /Plan de Momento 2: el plazo venció el 1 de diciembre de 2026/);
  assert.match(planes[1], /Plan de Bitácoras: se cerró como No cumplido/);
  assert.match(planes[2], /Plan de Momento 3: Coordinación lo devolvió/);
});

test("novedades fuera de plazo: registro tardío y sin anotar en la bitácora", () => {
  const a = {
    ...base,
    novedades: [
      { fechaHecho: d("2026-11-02"), createdAt: new Date("2026-11-20T15:00:00Z"), fechaAnotacionBitacora: null },
      { fechaHecho: d("2026-12-10"), createdAt: new Date("2026-12-10T15:00:00Z"), fechaAnotacionBitacora: null },
    ],
    aplazamientos: [{ fechaSuspension: d("2026-09-01"), createdAt: new Date("2026-09-03T15:00:00Z") }],
  };
  const nov = alertasDelAprendiz(a, HOY).filter((x) => x.causal === "NOVEDAD_FUERA_DE_PLAZO").map((x) => x.detalle);
  assert.equal(nov.length, 2);
  assert.match(nov[0], /^Novedad del 2 de noviembre de 2026 registrada \d+ días hábiles después \(plazo: 3\)/);
  assert.match(nov[1], /^Novedad del 2 de noviembre de 2026 sin anotar en la bitácora/);
});

test("riesgo de deserción y plazo de 24 meses", () => {
  const a = {
    ...base,
    concertacion: null,
    ficha: { fechaLimiteIniciarEP: null, fechaFinFormacion: d("2026-10-01"), reglamento: "ACUERDO_007_2012", fechaInicioProductiva: d("2024-06-01") },
  };
  const alertas = alertasDelAprendiz(a, HOY);
  assert.match(alertas.find((x) => x.causal === "RIESGO_DESERCION").detalle, /No presentó la planeación/);
  assert.match(alertas.find((x) => x.causal === "PLAZO_24_MESES").detalle, /Venció el plazo de 24 meses/);
  // El orden de las causales es el de CAUSALES_ALERTA.
  const orden = alertas.map((x) => CAUSALES_ALERTA.indexOf(x.causal));
  assert.deepEqual(orden, [...orden].sort((x, y) => x - y));
  for (const c of CAUSALES_ALERTA) assert.ok(CAUSAL_ALERTA_INFO[c].etiqueta && CAUSAL_ALERTA_INFO[c].regla);
});

test("dónde se resuelve depende del rol; Coordinación de Formación solo ve el expediente", () => {
  assert.deepEqual(enlaceResolver("INSTRUCTOR", "bitacoras", "abc"), { href: "/formulario/instructor/bitacoras?aprendiz=abc", texto: "Bitácoras" });
  assert.equal(enlaceResolver("INSTRUCTOR", "desercion", "abc"), null);
  assert.equal(enlaceResolver("COORDINADOR", "bitacoras", "abc"), null);
  assert.equal(enlaceResolver("ADMIN", "desercion", "abc").href, "/formulario/coordinador/aprendices");
  assert.equal(enlaceResolver("COORDINADOR_FORMACION", "alternativa", "abc"), null);
  assert.equal(enlaceResolver("INSTRUCTOR", null, "abc"), null);
});
