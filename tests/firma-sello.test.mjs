// Copia sellada y verificación pública de la firma electrónica (9 dic 2026). Usa el formato de
// práctica del caso de entrenamiento (datos ficticios).
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFileSync } from "node:fs";
import { createJiti } from "jiti";
import { PDFDocument } from "pdf-lib";

const jiti = createJiti(import.meta.url, { alias: { "@/": new URL("../src/", import.meta.url).pathname } });
const { sellarPdf } = await jiti.import("../src/lib/firma-sello.ts");
const { iniciales, normalizarCodigo, HUELLA_VALIDA } = await jiti.import("../src/lib/firma-aval-texto.ts");

const original = readFileSync(new URL("../public/entrenamiento/practica/momento-1.pdf", import.meta.url));
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");

const datos = {
  codigo: "ABCD-1234-EF56",
  momento: 1,
  aprendiz: "Daniela Ríos Ospina",
  ficha: "9999900",
  firmante: "Carlos Andrés Pérez Mejía",
  firmadoEn: new Date("2026-12-09T15:30:00Z"),
  declaracion: "Declaro que revisé el Momento 1 de Daniela Ríos Ospina y lo avalo con mi firma electrónica.",
  huellaOriginal: sha(original),
  registradaAlFirmar: true,
  urlVerificacion: "https://sepa.example/verificar/ABCD-1234-EF56",
};

test("copia sellada: agrega una hoja final y no toca el original", async () => {
  const antes = sha(original);
  const sellado = await sellarPdf(new Uint8Array(original), datos);
  const paginasOriginal = (await PDFDocument.load(original)).getPageCount();
  const paginasSellado = (await PDFDocument.load(sellado)).getPageCount();
  assert.equal(paginasSellado, paginasOriginal + 1);
  assert.equal(sha(original), antes);
  assert.notEqual(sha(sellado), antes);
});

test("copia sellada: la misma firma produce siempre el mismo archivo (su huella sirve para verificar)", async () => {
  const a = await sellarPdf(new Uint8Array(original), datos);
  const b = await sellarPdf(new Uint8Array(original), datos);
  assert.equal(sha(a), sha(b));
  const otra = await sellarPdf(new Uint8Array(original), { ...datos, codigo: "ABCD-1234-EF57" });
  assert.notEqual(sha(a), sha(otra));
});

test("copia sellada: un nombre con caracteres fuera de Latin-1 no impide sellar", async () => {
  const sellado = await sellarPdf(new Uint8Array(original), { ...datos, aprendiz: "Đorđe Łukasz 🙂" });
  assert.ok(sellado.length > 0);
});

test("verificación pública: del aprendiz solo las iniciales", () => {
  assert.equal(iniciales("Daniela Ríos Ospina"), "D. R. O.");
  assert.equal(iniciales("  ángela   maría "), "Á. M.");
});

test("verificación pública: el código se acepta con o sin guiones y en minúsculas", () => {
  assert.equal(normalizarCodigo("abcd1234ef56"), "ABCD-1234-EF56");
  assert.equal(normalizarCodigo(" ABCD-1234-EF56 "), "ABCD-1234-EF56");
  assert.equal(normalizarCodigo("ABCD-1234"), null);
  assert.equal(normalizarCodigo("ZZZZ-1234-EF56"), null);
  assert.ok(HUELLA_VALIDA.test(sha(original)));
  assert.ok(!HUELLA_VALIDA.test("no-es-una-huella"));
});
