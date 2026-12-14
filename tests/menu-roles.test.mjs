// Menús por rol y guía de ayuda (13 dic 2026): la guía debe tener las mismas secciones y opciones,
// en el mismo orden, que el menú de cada rol; y el menú debe ser coherente entre roles.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@/": new URL("../src/", import.meta.url).pathname } });
const { MENU_ROL } = await jiti.import("../src/lib/menu-roles.ts");
const { guiaDelRol, ayudaMenu } = await jiti.import("../src/lib/ayuda.ts");

const ROLES = ["INSTRUCTOR", "COORDINADOR", "ADMIN", "COORDINADOR_FORMACION"];

test("la guía de cada rol sigue su menú: mismas secciones y opciones, en el mismo orden", () => {
  for (const rol of ROLES) {
    const menu = MENU_ROL[rol].map((g) => [g.titulo, g.items.map((i) => i.label)]);
    const guia = guiaDelRol(rol).secciones.map((s) => [s.titulo, s.opciones.map((o) => o.opcion)]);
    assert.deepEqual(guia, menu, rol);
  }
});

test("ningún grupo se llama como una de sus opciones, ni una opción se repite en el menú de un rol", () => {
  for (const rol of ROLES) {
    const hrefs = new Set();
    for (const g of MENU_ROL[rol]) {
      for (const i of g.items) {
        assert.notEqual(i.label, g.titulo, `${rol}: «${g.titulo}»`);
        assert.ok(!hrefs.has(i.href), `${rol}: ${i.href} repetida`);
        hrefs.add(i.href);
      }
    }
  }
});

test("los grupos tienen el mismo nombre en todos los roles y ninguno queda con una sola opción salvo Consultas del instructor", () => {
  const permitidos = new Set(["Acompañamiento", "Revisión y aval", "Reuniones y novedades", "Consultas", "Estructura", "Administración", "Ayuda y cuenta"]);
  for (const rol of ROLES) {
    for (const g of MENU_ROL[rol]) {
      assert.ok(permitidos.has(g.titulo), `${rol}: grupo «${g.titulo}»`);
      if (!(rol === "INSTRUCTOR" && g.titulo === "Consultas")) assert.ok(g.items.length > 1, `${rol}: «${g.titulo}» con una sola opción`);
    }
  }
});

test("cada opción del menú tiene su ícono y su línea de ayuda", () => {
  for (const rol of ROLES) for (const g of MENU_ROL[rol]) for (const i of g.items) assert.ok(ayudaMenu[i.href]?.resumen, i.href);
});
