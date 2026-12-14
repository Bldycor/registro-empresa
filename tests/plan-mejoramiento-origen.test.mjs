// Origen del plan de mejoramiento (13 dic 2026): un Momento (1, 2 o 3) o las Bitácoras (0).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@/": new URL("../src/", import.meta.url).pathname } });
const { etiquetaOrigenPlan, origenPlanConArticulo } = await jiti.import("../src/lib/momentos.ts");
const { componerPlanMejoramiento } = await jiti.import("../src/lib/plan-mejoramiento-correo.ts");

test("la etiqueta del origen nunca dice «Momento 0»", () => {
  assert.equal(etiquetaOrigenPlan(0), "Bitácoras");
  assert.equal(etiquetaOrigenPlan(2), "Momento 2");
  assert.equal(origenPlanConArticulo(0), "de las Bitácoras");
  assert.equal(origenPlanConArticulo(3), "del Momento 3");
});

test("el correo de un plan de Bitácoras habla de las Bitácoras", () => {
  const base = {
    aprendizNombre: "Daniela Ríos Ospina",
    aprendizEmail: "daniela@entrenamiento.invalid",
    instructorEmail: null,
    resultadosNoSuperados: "RA 1",
    actividades: "Actividad",
    evidencias: "Evidencia",
    fechaLimite: new Date("2026-12-30T00:00:00Z"),
    diasPlazo: 15,
    autorizadoPor: "Coordinación",
    observacionesCoordinacion: null,
    appUrl: "https://ep.mkdirection.com",
  };
  const bitacoras = componerPlanMejoramiento({ ...base, momento: 0 });
  assert.match(bitacoras.subject, /de las Bitácoras/);
  assert.match(bitacoras.text, /tus Bitácoras/);
  assert.doesNotMatch(bitacoras.text + bitacoras.subject, /Momento 0/);
  assert.match(componerPlanMejoramiento({ ...base, momento: 2 }).subject, /del Momento 2/);
});
