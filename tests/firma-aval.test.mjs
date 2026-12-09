// Firma electrónica de aval de los Momentos (8 dic 2026). Datos ficticios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@/": new URL("../src/", import.meta.url).pathname } });
const { declaracionFirma, formatoCodigo, textoConstancia, TEXTO_SIN_FIRMA } = await jiti.import("../src/lib/firma-aval-texto.ts");
const { codigoVerificacion } = await jiti.import("../src/lib/firma-aval.ts");

const base = {
  momento: 2,
  entidadId: "eval-1",
  firmanteCedula: "9900000001",
  firmadoEn: new Date("2026-12-08T20:15:00Z"),
  archivoSha256: "ab".repeat(32),
};

test("la declaración nombra el Momento y al aprendiz, y dice que complementa la firma a mano", () => {
  const t = declaracionFirma(2, "Ana Prueba");
  assert.ok(t.includes("Momento 2") && t.includes("Ana Prueba"));
  assert.ok(t.includes("complementa la firma a mano"));
});

test("el código de verificación es estable y tiene el formato XXXX-XXXX-XXXX", () => {
  const c = codigoVerificacion(base);
  assert.match(c, /^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/);
  assert.equal(codigoVerificacion({ ...base }), c);
});

test("el código cambia si cambia el archivo, el firmante, la hora o el Momento", () => {
  const c = codigoVerificacion(base);
  assert.notEqual(codigoVerificacion({ ...base, archivoSha256: "cd".repeat(32) }), c);
  assert.notEqual(codigoVerificacion({ ...base, archivoSha256: null }), c);
  assert.notEqual(codigoVerificacion({ ...base, firmanteCedula: "9900000002" }), c);
  assert.notEqual(codigoVerificacion({ ...base, firmadoEn: new Date("2026-12-08T20:16:00Z") }), c);
  assert.notEqual(codigoVerificacion({ ...base, momento: 3 }), c);
});

test("formatoCodigo agrupa en mayúsculas", () => {
  assert.equal(formatoCodigo("abcdef0123456789"), "ABCD-EF01-2345");
});

test("la constancia muestra quién, cuándo (hora de Colombia) y el código, sin cédula", () => {
  const t = textoConstancia({ firmante: "Carlos Prueba", firmadoEn: "2026-12-08T20:15:00Z", codigo: "ABCD-EF01-2345", conHuella: true });
  assert.ok(t.startsWith("Firmado electrónicamente por Carlos Prueba"));
  assert.ok(t.includes("3:15"));
  assert.ok(t.includes("ABCD-EF01-2345"));
  assert.ok(!t.includes("9900000001"));
  assert.ok(TEXTO_SIN_FIRMA.includes("antes de la firma electrónica"));
});
