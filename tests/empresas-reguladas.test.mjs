// NIT con o sin dígito de verificación y lectura de la lista de empresas reguladas (3 dic 2026).
// NIT y nombres ficticios, salvo 811045607-6, el ejemplo que ya usa SEPA en sus pantallas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@/": new URL("../src/", import.meta.url).pathname } });
const { candidatosNit, digitoVerificacion } = await jiti.import("../src/lib/nit.ts");
const { leerListaReguladas } = await jiti.import("../src/lib/empresas-reguladas-lista.ts");

test("con guion hay una sola lectura y se valida el DV", () => {
  const r = candidatosNit("811.045.607-6");
  assert.equal(r.ok, true);
  assert.deepEqual(r.candidatos.map((c) => c.nit), ["811045607-6"]);
  assert.equal(candidatosNit("811045607-5").ok, false);
});

test("sin guion se buscan las dos lecturas: con el último número como DV y sin DV", () => {
  const conDv = candidatosNit("8110456076");
  assert.deepEqual(conDv.candidatos.map((c) => c.nit), ["811045607-6", `8110456076-${digitoVerificacion("8110456076")}`]);
  const sinDv = candidatosNit("811045607");
  // 81104560-7 no cuadra como DV, así que solo queda el número completo sin DV.
  assert.deepEqual(sinDv.candidatos.map((c) => c.nit), ["811045607-6"]);
});

test("con 9 dígitos que admiten las dos lecturas, primero el número completo sin DV", () => {
  // 99999999-1 cuadra como NIT de 8 dígitos con su DV, pero lo común es un NIT de 9 sin DV.
  const r = candidatosNit("999999991");
  assert.deepEqual(r.candidatos.map((c) => c.nit), [`999999991-${digitoVerificacion("999999991")}`, "99999999-1"]);
});

test("texto que no es un NIT", () => {
  assert.equal(candidatosNit("").ok, false);
  assert.equal(candidatosNit("abc123").ok, false);
  assert.equal(candidatosNit("12345").ok, false);
});

test("la hoja se lee por sus encabezados, en cualquier orden", () => {
  const r = leerListaReguladas([
    ["Lista de empresas"],
    ["Razón social", "Regional", "NIT"],
    ["EMPRESA UNO S.A.S.", "REGIONAL ANTIOQUIA", "900000001"],
    ["EMPRESA DOS SAS", "REGIONAL ANTIOQUIA", 900000002],
    ["EMPRESA UNO REPETIDA", "REGIONAL ANTIOQUIA", "900000001"],
    [null, null, null],
    ["SIN NIT SAS", "REGIONAL ANTIOQUIA", ""],
    ["", "REGIONAL ANTIOQUIA", "900000003"],
    ["CON DV", "REGIONAL ANTIOQUIA", "811045607-6"],
  ]);
  assert.equal(r.ok, true);
  assert.deepEqual(r.lista.filas.map((f) => f.nitBase), ["900000001", "900000002", "811045607"]);
  assert.equal(r.lista.filas[0].razonSocial, "EMPRESA UNO S.A.S.");
  assert.equal(r.lista.filas[0].regional, "REGIONAL ANTIOQUIA");
  assert.equal(r.lista.repetidas, 1);
  assert.equal(r.lista.totalErrores, 2);
  assert.deepEqual(r.lista.errores.map((e) => e.fila), [7, 8]);
});

test("sin encabezados no se carga nada", () => {
  assert.equal(leerListaReguladas([["900000001", "EMPRESA UNO"]]).ok, false);
});
