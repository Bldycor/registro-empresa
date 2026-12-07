// Pruebas del lector de la tabla de actividades de la bitácora (GFPI-F-147).
// Se corren con `npm test`. Los datos son ficticios, con las posiciones de un PDF real.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@/": new URL("../src/", import.meta.url).pathname } });
const { actividadesDelDocumento, leerPorPosicion } = await jiti.import("../src/lib/leer-gfpi147.ts");

const t = (s, x, y, w = 40) => ({ s, x, y, w, h: 5 });

// Encabezado de la tabla tal como lo exporta Excel; `fechas` decide qué va en las celdas de fecha.
function pagina(fechas) {
  return [
    t("Descripción de las actividades realizadas", 270, 364, 76),
    t("Descripción de la actividad", 87, 337, 51),
    t("Competencias del programa de formación aplicadas", 173, 340, 98),
    t("en el desarrollo de la actividad", 193, 334, 58),
    ...fechas,
    t("Evidencia de cumplimiento", 406, 348, 51),
    t("Observaciones, inasistencias, dificultades", 478, 343, 78),
    t("el aprendiz y/o jefe inmediato", 489, 332, 57),
    t("es el caso.", 422, 326, 19),
    // Fila 1
    t("Atender clientes en tienda", 71, 306, 84),
    t("Ventas", 197, 306, 50),
    t("01/11/2026", 293, 306, 22),
    t("15/11/2026", 350, 306, 22),
    t("Registro de ventas", 401, 306, 62),
    t("Sin novedad", 500, 306, 35),
    // Fila 2
    t("Inventario diario", 61, 290, 104),
    t("Control de inventario", 203, 290, 39),
    t("02/11/2026", 293, 290, 22),
    t("14/11/2026", 350, 290, 22),
    t("Planilla de inventario", 392, 290, 77),
    t("Actividad realizada", 500, 290, 35),
    t("Información afiliación a la ARL", 279, 225, 57),
  ];
}

const esperado = [
  { descripcion: "Atender clientes en tienda", competencias: "Ventas", fechaInicio: "01/11/2026", fechaFin: "15/11/2026", evidenciaCumplimiento: "Registro de ventas", observaciones: "Sin novedad" },
  { descripcion: "Inventario diario", competencias: "Control de inventario", fechaInicio: "02/11/2026", fechaFin: "14/11/2026", evidenciaCumplimiento: "Planilla de inventario", observaciones: "Actividad realizada" },
];

test("lee la tabla con los títulos de fecha de la plantilla", () => {
  const p = pagina([t("Fecha de inicio", 288, 340, 30), t("(dd/mm/aa)", 290, 334, 25), t("Fecha de fin", 347, 340, 28), t("(dd/mm/aa)", 349, 334, 25)]);
  assert.deepEqual(actividadesDelDocumento([p]), esperado);
});

test("lee la tabla cuando el aprendiz escribió fechas encima de los títulos de fecha (caso del 17 nov 2026)", () => {
  const p = pagina([t("01/11/2026", 293, 337, 22), t("15/11/2026", 350, 337, 22)]);
  assert.deepEqual(actividadesDelDocumento([p]), esperado);
});

test("lee la tabla cuando las celdas de título de fecha quedaron vacías", () => {
  assert.deepEqual(actividadesDelDocumento([pagina([])]), esperado);
});

test("sin la tabla de actividades no inventa filas", () => {
  assert.deepEqual(actividadesDelDocumento([[t("Bitácora N° 3", 50, 700, 60), t("Información afiliación a la ARL", 279, 225, 57)]]), []);
});

// Caso del 7 dic 2026 (bitácora 1 de un aprendiz de la ficha 3209928), con las posiciones del PDF
// real y textos ficticios: el título «Evidencia de cumplimiento» partido en dos renglones y la tabla
// que sigue en la página 2 sin repetir los títulos.
const encabezadoAngosto = [
  t("Descripción de las actividades realizadas", 337.8, 133.7, 102.5),
  t("Evidencia de", 536.2, 126.7, 31.8),
  t("Observaciones, inasistencias, dificultades", 594.5, 126.7, 104.5),
  t("Descripción de la actividad", 114.6, 122.6, 67.8),
  t("Competencias del programa de formación aplicadas en el", 229, 122.6, 144.9),
  t("Fecha de inicio", 395.4, 122.6, 37.6),
  t("Fecha de fin", 467.5, 122.6, 30.6),
  t("cumplimiento", 534.5, 118.4, 35.3),
  t("presentadas, y/o comentarios realizados por", 590.3, 118.4, 112.9),
  t("(Ingrese cuantas filas sean necesarias)", 99.1, 114.4, 97.5),
  t("desarrollo de la actividad", 270.2, 114.4, 64.1),
  t("(dd/mm/aa)", 398.5, 114.4, 31.4),
  t("(dd/mm/aa)", 467, 114.4, 31.4),
  t("Indique si corresponde a", 521.4, 110.2, 62),
  t("el aprendiz y/o jefe inmediato", 609.1, 110.2, 76.9),
];
const fila = (y, descripcion, competencia, inicio, fin, evidencia) => [
  t(descripcion, 73.7, y, 120),
  t(competencia, 260.8, y, 82.7),
  t(inicio, 399.6, y, 29.7),
  t(fin, 467.9, y, 29.7),
  t(evidencia, 521.5, y + 4, 61.2),
];

test("lee la tabla con el título de evidencia partido y que sigue en la página 2 (caso del 7 dic 2026)", () => {
  const pagina1 = [
    ...encabezadoAngosto,
    ...fila(99.2, "Visitar clientes", "Atención al cliente", "20/10/2026", "20/11/2026", "Aplicativo de visitas"),
    ...fila(82.7, "Rotar productos", "Exhibición", "20/10/2026", "20/11/2026", "Registro fotográfico"),
  ];
  const pagina2 = [
    ...fila(529.4, "Elaborar planograma", "Exhibición", "20/10/2026", "7/11/2026", "Planograma"),
    t("de la marca", 73.7, 525.2, 30),
    ...fila(510.7, "Surtir productos", "Inventarios", "20/10/2026", "20/11/2026", "Planilla de surtido"),
    t("Información afiliación a la ARL", 350.5, 376.8, 76.9),
    t("Decreto 055 de 2015, texto de la plantilla", 145.3, 368.2, 370),
  ];
  const leidas = actividadesDelDocumento([pagina1, pagina2]);
  assert.deepEqual(
    leidas.map((a) => [a.descripcion, a.competencias, a.fechaInicio, a.fechaFin, a.evidenciaCumplimiento]),
    [
      ["Visitar clientes", "Atención al cliente", "20/10/2026", "20/11/2026", "Aplicativo de visitas"],
      ["Rotar productos", "Exhibición", "20/10/2026", "20/11/2026", "Registro fotográfico"],
      ["Elaborar planograma de la marca", "Exhibición", "20/10/2026", "7/11/2026", "Planograma"],
      ["Surtir productos", "Inventarios", "20/10/2026", "20/11/2026", "Planilla de surtido"],
    ],
  );
});

test("la tabla termina en la ARL: lo que sigue en otras páginas no son actividades", () => {
  const pagina1 = [...encabezadoAngosto, ...fila(99.2, "Visitar clientes", "Atención al cliente", "20/10/2026", "20/11/2026", "Aplicativo"), t("Información afiliación a la ARL", 350.5, 60, 76.9)];
  const pagina2 = [...fila(500, "Texto de otra hoja", "Otra", "01/01/2026", "02/01/2026", "Otra")];
  assert.equal(actividadesDelDocumento([pagina1, pagina2]).length, 1);
});

test("lee la ARL cuando las preguntas están partidas en dos renglones (caso del 7 dic 2026)", () => {
  const pagina = [
    t("Bitácora N°", 172.4, 429.2, 28.7),
    t("¿El aprendiz cuenta con", 522.1, 318.8, 60),
    t("¿El aprendiz se encuentra", 75.1, 318.5, 65),
    t("Indique el nivel de riesgo actual", 182.2, 314.8, 80.6),
    t("¿El nivel de riesgo de la ARL corresponde a las", 315.6, 314.8, 116.8),
    t("SI", 480.5, 311.8, 4.5),
    t("SI", 645.2, 311.8, 4.6),
    t("los elementos de", 530.5, 310.6, 43.3),
    t("afiliado a la ARL?", 86.5, 310.2, 43.6),
    t("actividades que desarrolla el aprendiz en la empresa?", 305.9, 306.5, 137.4),
    t("NIVEL 2", 212.8, 302.4, 19.5),
    t("protección personal (EPP),", 518.8, 302.3, 66.6),
    t("si", 106.3, 302, 3.9),
  ];
  const d = leerPorPosicion([pagina]);
  assert.equal(d.arlAfiliado, true);
  assert.equal(d.arlNivelRiesgo, "II");
  assert.equal(d.arlRiesgoCorresponde, true);
  assert.equal(d.arlTieneEPP, true);
});

test("lee la tabla repartida en tres páginas sin títulos repetidos", () => {
  const p1 = [...encabezadoAngosto, ...fila(99.2, "Actividad uno", "Ventas", "20/10/2026", "20/11/2026", "Evidencia uno")];
  const p2 = [
    ...fila(529.4, "Actividad dos", "Ventas", "20/10/2026", "20/11/2026", "Evidencia dos"),
    ...fila(510.7, "Actividad tres", "Ventas", "20/10/2026", "20/11/2026", "Evidencia tres"),
  ];
  const p3 = [...fila(529.4, "Actividad cuatro", "Ventas", "20/10/2026", "20/11/2026", "Evidencia cuatro"), t("Información afiliación a la ARL", 350.5, 400, 76.9)];
  assert.deepEqual(
    actividadesDelDocumento([p1, p2, p3]).map((a) => a.descripcion),
    ["Actividad uno", "Actividad dos", "Actividad tres", "Actividad cuatro"],
  );
});

test("lee la tabla cuando Excel repite los títulos en la página 2", () => {
  const p1 = [...encabezadoAngosto, ...fila(99.2, "Actividad uno", "Ventas", "20/10/2026", "20/11/2026", "Evidencia uno")];
  const subir = (items, dy) => items.map((i) => ({ ...i, y: i.y + dy }));
  const p2 = [
    ...subir(encabezadoAngosto, 400),
    ...fila(490, "Actividad dos", "Ventas", "20/10/2026", "20/11/2026", "Evidencia dos"),
    t("Información afiliación a la ARL", 350.5, 400, 76.9),
  ];
  assert.deepEqual(actividadesDelDocumento([p1, p2]).map((a) => a.descripcion), ["Actividad uno", "Actividad dos"]);
});
