// Tipo de documento leído del GFPI-F-023 (9 dic 2026): el aprendiz escribió «CC» y SEPA lo dejaba en
// blanco porque solo reconocía el nombre completo. También el correo institucional con leyenda. Datos ficticios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@/": new URL("../src/", import.meta.url).pathname } });
const { tipoDocumentoDeTexto, etiquetaTipoDocumento } = await jiti.import("../src/lib/tipo-documento.ts");

test("tipo de documento: reconoce la sigla como la escriben los aprendices", () => {
  for (const texto of ["CC", "cc", "C.C.", "C.C", "C. C.", "CC.", " CC "]) {
    assert.equal(tipoDocumentoDeTexto(texto), "CC", texto);
  }
  assert.equal(tipoDocumentoDeTexto("TI"), "TI");
  assert.equal(tipoDocumentoDeTexto("T.I."), "TI");
  assert.equal(tipoDocumentoDeTexto("CE"), "CE");
  assert.equal(tipoDocumentoDeTexto("NUIP"), "NUIP");
  assert.equal(tipoDocumentoDeTexto("PEP"), "PEP");
});

test("tipo de documento: reconoce el nombre completo, con o sin tildes", () => {
  assert.equal(tipoDocumentoDeTexto("Cédula de ciudadanía"), "CC");
  assert.equal(tipoDocumentoDeTexto("CEDULA DE CIUDADANIA"), "CC");
  assert.equal(tipoDocumentoDeTexto("Cédula de extranjería"), "CE");
  assert.equal(tipoDocumentoDeTexto("Tarjeta de identidad"), "TI");
  assert.equal(etiquetaTipoDocumento(tipoDocumentoDeTexto("CC")), "Cédula de ciudadanía");
});

test("tipo de documento: lo que no reconoce queda vacío, no se adivina", () => {
  for (const texto of ["", "NA", "Este tipo de documento debe coincidir", "1003000000", "CCC"]) {
    assert.equal(tipoDocumentoDeTexto(texto), null, texto);
  }
  assert.equal(etiquetaTipoDocumento(null), null);
});

// Correo institucional (9 dic 2026): el aprendiz que no lo tiene activo escribe una leyenda.
const { DatosFormatoEPSchema } = await jiti.import("../src/lib/validations.ts");

test("correo institucional: acepta un correo o una leyenda como N/A", () => {
  for (const v of ["aprendiz@soy.sena.edu.co", "N/A", "NA", "No aplica", "Sin activar todavía", ""]) {
    assert.equal(DatosFormatoEPSchema.safeParse({ correoInstitucional: v }).success, true, v);
  }
  for (const v of ["aprendiz@", "@soy.sena.edu.co", "aprendiz @soy"]) {
    assert.equal(DatosFormatoEPSchema.safeParse({ correoInstitucional: v }).success, false, v);
  }
});
