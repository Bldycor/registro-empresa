// Importación de aprendices desde hoja de cálculo: sin encabezado, las columnas se reconocen por su
// contenido (9 dic 2026: una hoja con la ficha antes del correo dio «Correo no válido» en todas las
// filas) y la alternativa es opcional. Datos ficticios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@/": new URL("../src/", import.meta.url).pathname } });
const { parseAprendizImportText } = await jiti.import("../src/lib/aprendiz-import.ts");

const fila = (...celdas) => celdas.join("\t");
const PROGRAMA = "OPERACIONES DE LOGISTICA COMERCIAL EN GRANDES SUPERFICIES";

test("hoja sin encabezado con la ficha antes del correo (el caso real)", () => {
  const texto = [
    fila("1000000001", "ANA MARIA", "PEREZ GOMEZ", "3001234567", "9999901", PROGRAMA, "ana.ejemplo@example.com"),
    fila("1000000002", "LUIS", "RAMIREZ SOTO", "3109876543", "9999901", PROGRAMA, "luis.ejemplo@example.com"),
  ].join("\n");
  const { filas, errores } = parseAprendizImportText(texto);
  assert.deepEqual(errores, []);
  assert.equal(filas.length, 2);
  assert.deepEqual(filas[0], {
    linea: 1,
    cedula: "1000000001",
    nombres: "ANA MARIA",
    apellidos: "PEREZ GOMEZ",
    celular: "3001234567",
    email: "ana.ejemplo@example.com",
    fichaCodigo: "9999901",
    alternativaEtapaProductiva: null,
  });
});

test("el orden de siempre sigue funcionando, con alternativa", () => {
  const texto = fila("52000001", "SOFIA", "DIAZ", "3001112233", "sofia@example.com", "9999901", PROGRAMA, "Instructor X", "Contrato de aprendizaje");
  const { filas, errores } = parseAprendizImportText(texto);
  assert.deepEqual(errores, []);
  assert.equal(filas[0].fichaCodigo, "9999901");
  assert.equal(filas[0].celular, "3001112233");
  assert.equal(filas[0].alternativaEtapaProductiva, "CONTRATO_APRENDIZAJE");
});

test("con encabezado manda el encabezado, aunque no empiece por Documento", () => {
  const texto = [
    fila("NOMBRES", "APELLIDOS", "DOCUMENTO", "CORREO", "FICHA", "TELÉFONO"),
    fila("PEDRO", "GIL", "1000000003", "pedro@example.com", "9999901", "3201234567"),
  ].join("\n");
  const { filas, errores } = parseAprendizImportText(texto);
  assert.deepEqual(errores, []);
  assert.equal(filas[0].linea, 2);
  assert.equal(filas[0].cedula, "1000000003");
  assert.equal(filas[0].nombres, "PEDRO");
  assert.equal(filas[0].celular, "3201234567");
});

// Sin encabezado, un texto que no es una alternativa de la guía no se distingue del nombre del
// programa: se ignora y el aprendiz la declara después. Con encabezado, sí se reporta.
test("con encabezado, una alternativa que no es de la guía es error", () => {
  const texto = [
    fila("DOCUMENTO", "NOMBRES", "APELLIDOS", "TELEFONO", "CORREO", "FICHA", "ALTERNATIVA EP"),
    fila("1000000004", "EVA", "LUNA", "3001234567", "eva@example.com", "9999901", "Pasantía libre"),
  ].join("\n");
  const { filas, errores } = parseAprendizImportText(texto);
  assert.equal(filas.length, 0);
  assert.match(errores[0].motivo, /Alternativa de Etapa Productiva no reconocida/);
});

test("una fila sin correo se reporta como dato faltante, no como correo inválido", () => {
  const texto = [
    fila("1000000005", "JUAN", "PAZ", "3001234567", "9999901", PROGRAMA, "juan@example.com"),
    fila("1000000006", "MARTA", "RIOS", "3007654321", "9999901", PROGRAMA, ""),
  ].join("\n");
  const { filas, errores } = parseAprendizImportText(texto);
  assert.equal(filas.length, 1);
  assert.equal(errores[0].linea, 2);
  assert.match(errores[0].motivo, /Faltan datos obligatorios/);
});
