// Llamado de atención verbal por entregas atrasadas (13 dic 2026). Datos ficticios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@/": new URL("../src/", import.meta.url).pathname } });
const { causalDelLlamado, componerLlamadoAtencion, resumenLlamadosParaPlan, detalleDelLlamado } = await jiti.import(
  "../src/lib/llamado-atencion.ts",
);

const entrega = (etiqueta, dias, estado = "vencida") => ({
  etiqueta,
  dias,
  estado,
  fechaLimite: new Date("2026-11-20T00:00:00Z"),
});

test("una sola entrega vencida hace 15 días o menos no da pie al llamado", () => {
  assert.equal(causalDelLlamado([entrega("Bitácora 3", 15)]), null);
  assert.equal(causalDelLlamado([]), null);
});

test("una entrega vencida hace más de 15 días da pie al llamado", () => {
  const r = causalDelLlamado([entrega("Bitácora 3", 16)]);
  assert.equal(r.causal, "ATRASO_MAS_DE_15_DIAS");
  assert.equal(r.vencidas.length, 1);
});

test("dos vencidas al mismo tiempo dan pie, aunque ninguna pase de 15 días", () => {
  const r = causalDelLlamado([entrega("Bitácora 3", 4), entrega("Momento 2", 9)]);
  assert.equal(r.causal, "ENTREGAS_ACUMULADAS");
  assert.deepEqual(r.vencidas.map((e) => e.etiqueta), ["Momento 2", "Bitácora 3"]);
});

test("las entregas por vencer no cuentan, y el atraso largo manda sobre la acumulación", () => {
  assert.equal(causalDelLlamado([entrega("Bitácora 3", 4), entrega("Bitácora 4", 2, "proxima")]), null);
  const r = causalDelLlamado([entrega("Bitácora 3", 20), entrega("Momento 2", 9)]);
  assert.equal(r.causal, "ATRASO_MAS_DE_15_DIAS");
  assert.equal(r.vencidas.length, 2);
});

test("el correo nombra al aprendiz, al instructor, el Acuerdo 009, las entregas y la observación", () => {
  const vencidas = [entrega("Bitácora 3", 18), entrega("Momento 2 — Seguimiento", 5)];
  const c = componerLlamadoAtencion({
    aprendizNombre: "Daniela Ríos Ospina",
    instructorNombre: "Carlos Andrés Pérez Mejía",
    causal: "ATRASO_MAS_DE_15_DIAS",
    vencidas,
    numeroLlamado: 2,
    observacion: "Hablamos el lunes <por teléfono>",
    loginUrl: "https://ep.mkdirection.com/login",
  });
  assert.match(c.subject, /Llamado de atención verbal/);
  for (const t of [c.text, c.html]) {
    assert.match(t, /Daniela Ríos Ospina/);
    assert.match(t, /Carlos Andrés Pérez Mejía/);
    assert.match(t, /Acuerdo 009 de 2024/);
    assert.match(t, /Bitácora 3/);
    assert.match(t, /llamado N° 2/);
  }
  assert.match(c.text, /más de 15 días vencida/);
  // La observación entra escapada en el HTML y tal cual en el texto.
  assert.match(c.html, /&lt;por teléfono&gt;/);
  assert.match(c.text, /<por teléfono>/);
});

test("sin observación el correo no inventa ninguna", () => {
  const c = componerLlamadoAtencion({
    aprendizNombre: "A",
    instructorNombre: "B",
    causal: "ENTREGAS_ACUMULADAS",
    vencidas: [entrega("Bitácora 1", 3), entrega("Bitácora 2", 2)],
    numeroLlamado: 1,
    observacion: "   ",
    loginUrl: "https://x/login",
  });
  assert.doesNotMatch(c.text, /Observación de su instructor/);
  assert.doesNotMatch(c.html, /Observación de su instructor/);
});

test("el resumen para el plan de mejoramiento lista los llamados en orden", () => {
  const v = [entrega("Bitácora 3", 18)];
  const texto = resumenLlamadosParaPlan([
    { createdAt: new Date("2026-12-10T15:00:00Z"), causal: "ENTREGAS_ACUMULADAS", detalle: detalleDelLlamado(v) },
    { createdAt: new Date("2026-12-01T15:00:00Z"), causal: "ATRASO_MAS_DE_15_DIAS", detalle: detalleDelLlamado(v) },
  ]);
  const lineas = texto.split("\n");
  assert.equal(lineas.length, 2);
  assert.match(lineas[0], /^Llamado 1 \(1 de diciembre de 2026\)/);
  assert.match(lineas[1], /^Llamado 2 \(10 de diciembre de 2026\)/);
  assert.equal(resumenLlamadosParaPlan([]), "");
});

test("un solo llamado cada 24 horas", async () => {
  const { llamadoReciente, SIN_CAUSAL_TEXTO } = await jiti.import("../src/lib/llamado-atencion.ts");
  const ahora = new Date("2026-12-13T15:00:00Z");
  assert.equal(llamadoReciente(null, ahora), false);
  assert.equal(llamadoReciente(new Date("2026-12-13T08:00:00Z"), ahora), true);
  assert.equal(llamadoReciente("2026-12-12T14:59:00Z", ahora), false);
  assert.match(SIN_CAUSAL_TEXTO, /15 días/);
});
