// Victorias rápidas del análisis comparativo (8 dic 2026): bandeja «Por revisar», observación
// obligatoria al rechazar y columnas elegibles del Excel. Datos ficticios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@/": new URL("../src/", import.meta.url).pathname } });
const { armarBandeja, enlaceRevision, DIAS_DEMORADO } = await jiti.import("../src/lib/por-revisar.ts");
const { observacionRechazoValida, decisionConObservacion, MIN_OBSERVACION_RECHAZO } = await jiti.import(
  "../src/lib/rechazo-observacion.ts",
);
const { leerColumnas, COLUMNAS_LISTADO } = await jiti.import("../src/lib/excel-columnas.ts");

const persona = (id, nombres, ficha) => ({
  id,
  nombres,
  apellidos: "Prueba",
  ficha: ficha ? { codigo: ficha, programa: "Programa ficticio" } : null,
});
// Lunes 7 de diciembre de 2026, mediodía.
const ahora = new Date("2026-12-07T17:00:00Z");
const dia = (iso) => new Date(`${iso}T15:00:00Z`);

test("bandeja: agrupa por ficha, cuenta por tipo y ordena por espera", () => {
  const b = armarBandeja(
    [
      { tipo: "bitacora", fila: { id: "b1", desde: dia("2026-12-04"), etiqueta: "Bitácora 2", user: persona("a1", "Ana", "100") } },
      { tipo: "momento", fila: { id: "m1", desde: dia("2026-11-20"), etiqueta: "Momento 2", user: persona("a2", "Beto", "100") } },
      { tipo: "formalizacion", fila: { id: "f1", desde: dia("2026-12-07"), etiqueta: "Formalización", user: persona("a3", "Caro", "200") } },
    ],
    ahora,
  );
  assert.equal(b.total, 3);
  assert.equal(b.fichas.length, 2);
  const f100 = b.fichas.find((f) => f.codigo === "100");
  assert.deepEqual(f100.porTipo, { bitacora: 1, momento: 1 });
  // Lo que más espera va primero: el Momento del 20 de noviembre.
  assert.equal(f100.items[0].id, "m1");
  assert.ok(f100.items[0].diasHabiles > DIAS_DEMORADO);
  assert.equal(f100.demorados, 1);
  // La ficha con demoras va antes que la que no tiene.
  assert.equal(b.fichas[0].codigo, "100");
  // Llegó hoy: cuenta como nuevo.
  assert.equal(b.fichas[1].nuevos, 1);
  assert.equal(b.nuevos, 2); // el viernes 4 es el día hábil anterior al lunes 7
});

test("bandeja: aprendiz sin ficha y bandeja vacía", () => {
  const b = armarBandeja(
    [{ tipo: "certificacion", fila: { id: "c1", desde: dia("2026-12-01"), etiqueta: "Certificación", user: persona("a4", "Dani", null) } }],
    ahora,
  );
  assert.equal(b.fichas[0].codigo, "Sin ficha");
  assert.deepEqual(armarBandeja([], ahora), { total: 0, nuevos: 0, demorados: 0, fichas: [] });
});

test("bandeja: el enlace centra en el aprendiz, salvo en las extraordinarias", () => {
  assert.equal(enlaceRevision("bitacora", "a1"), "/formulario/instructor/bitacoras?aprendiz=a1");
  assert.equal(enlaceRevision("concertacion", "a1"), "/formulario/instructor/evaluaciones?aprendiz=a1");
  assert.equal(enlaceRevision("extraordinaria", "a1"), "/formulario/instructor/extraordinarias");
});

test("rechazo: exige una observación de al menos 10 caracteres", () => {
  assert.equal(MIN_OBSERVACION_RECHAZO, 10);
  assert.equal(observacionRechazoValida(null), false);
  assert.equal(observacionRechazoValida("   corto   "), false);
  assert.equal(observacionRechazoValida("Falta la firma del coformador"), true);
  assert.equal(decisionConObservacion("RECHAZADA", ""), false);
  assert.equal(decisionConObservacion("RECHAZADA", "Falta la firma del coformador"), true);
  // Avalar no la pide.
  assert.equal(decisionConObservacion("APROBADA", null), true);
});

test("Excel: columnas elegidas en el orden de la hoja; sin elección, todas", () => {
  assert.deepEqual(leerColumnas(["ficha", "aprendiz"]), ["aprendiz", "ficha"]);
  assert.deepEqual(leerColumnas(["inventada", "nit"]), ["nit"]);
  assert.equal(leerColumnas([]).length, COLUMNAS_LISTADO.length);
  assert.equal(leerColumnas(["inventada"]).length, COLUMNAS_LISTADO.length);
});

test("bandeja: los días se cuentan con la fecha de Colombia", () => {
  // Enviado el 8 dic a las 4:18 p. m. de Colombia y revisado a las 9:20 p. m. (ya 9 dic en UTC).
  const b = armarBandeja(
    [{ tipo: "bitacora", fila: { id: "b9", desde: new Date("2026-12-08T21:18:00Z"), etiqueta: "Bitácora 2", user: persona("a5", "Eva", "300") } }],
    new Date("2026-12-09T02:20:00Z"),
  );
  assert.equal(b.fichas[0].items[0].diasHabiles, 0);
});
