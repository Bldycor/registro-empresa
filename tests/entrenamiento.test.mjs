// El caso de entrenamiento nunca envía correo (src/lib/entrenamiento.ts): si cualquier destinatario
// es @entrenamiento.invalid, el correo entero se descarta. Datos ficticios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@/": new URL("../src/", import.meta.url).pathname } });
const { correoDeEntrenamiento, esCedulaEntrenamiento, rutaDe } = await jiti.import("../src/lib/entrenamiento.ts");

test("un destinatario de entrenamiento descarta el correo entero", () => {
  assert.equal(correoDeEntrenamiento({ to: "daniela.rios@entrenamiento.invalid" }), true);
  assert.equal(correoDeEntrenamiento({ to: ["persona@example.com", "carlos.perez@entrenamiento.invalid"] }), true);
  assert.equal(correoDeEntrenamiento({ to: "persona@example.com", cc: "Luisa <luisa.martinez@ENTRENAMIENTO.invalid>" }), true);
  assert.equal(correoDeEntrenamiento({ to: "persona@example.com", bcc: [{ address: "x@entrenamiento.invalid" }] }), true);
});

test("los correos reales salen", () => {
  assert.equal(correoDeEntrenamiento({ to: "persona@example.com", cc: ["otra@example.com"] }), false);
  assert.equal(correoDeEntrenamiento({ to: "entrenamiento.invalid@example.com" }), false);
});

test("solo las tres cédulas de entrenamiento tienen ruta", () => {
  assert.equal(esCedulaEntrenamiento("9900000101"), true);
  assert.equal(esCedulaEntrenamiento("9900000093"), false);
  assert.equal(rutaDe("9900000103")?.pasos.length, 5);
  assert.equal(rutaDe("1234567890"), null);
});
