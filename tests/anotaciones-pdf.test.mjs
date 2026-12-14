// Anotaciones del revisor sobre el PDF de una evidencia (13 dic 2026): quién ve, quién anota y qué
// dicen los correos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@/": new URL("../src/", import.meta.url).pathname } });
const { permisosAnotacion, visibles, ordenLectura, AnotacionSchema } = await jiti.import("../src/lib/anotaciones-pdf-reglas.ts");
const { componerRechazoEvidencia } = await jiti.import("../src/lib/rechazo-evidencia-correo.ts");
const { componerDevolucionMomento } = await jiti.import("../src/lib/citacion-correo.ts");

const evidencia = { userId: "apr", instructorId: "ins", estado: "PENDIENTE", archivoUrl: "https://x/b.pdf" };
const u = (id, role) => ({ id, role });

test("anota quien revisa: el instructor de la ficha, y Coordinación solo en la Alternativa", () => {
  assert.deepEqual(permisosAnotacion(u("ins", "INSTRUCTOR"), "BITACORA", evidencia), { ver: true, revisor: true, anotar: true });
  // Otro instructor consulta, pero no anota ni ve borradores.
  assert.deepEqual(permisosAnotacion(u("otro", "INSTRUCTOR"), "BITACORA", evidencia), { ver: true, revisor: false, anotar: false });
  assert.equal(permisosAnotacion(u("c", "COORDINADOR"), "BITACORA", evidencia).revisor, false);
  assert.equal(permisosAnotacion(u("c", "COORDINADOR"), "ALTERNATIVA", evidencia).anotar, true);
  assert.equal(permisosAnotacion(u("a", "ADMIN"), "ALTERNATIVA", evidencia).anotar, true);
  assert.equal(permisosAnotacion(u("ins", "INSTRUCTOR"), "ALTERNATIVA", evidencia).anotar, true);
  // Coordinación de Formación solo lee.
  assert.deepEqual(permisosAnotacion(u("f", "COORDINADOR_FORMACION"), "ALTERNATIVA", evidencia), { ver: true, revisor: false, anotar: false });
});

test("el aprendiz ve solo lo suyo y no anota; una evidencia decidida o sin archivo no se anota", () => {
  assert.deepEqual(permisosAnotacion(u("apr", "APRENDIZ"), "BITACORA", evidencia), { ver: true, revisor: false, anotar: false });
  assert.equal(permisosAnotacion(u("otro-apr", "APRENDIZ"), "BITACORA", evidencia).ver, false);
  assert.equal(permisosAnotacion(u("ins", "INSTRUCTOR"), "BITACORA", { ...evidencia, estado: "APROBADA" }).anotar, false);
  assert.equal(permisosAnotacion(u("ins", "INSTRUCTOR"), "BITACORA", { ...evidencia, estado: "RECHAZADA" }).anotar, false);
  assert.equal(permisosAnotacion(u("ins", "INSTRUCTOR"), "BITACORA", { ...evidencia, archivoUrl: null }).anotar, false);
});

test("los borradores solo los ve el revisor; el orden es por página y de arriba abajo", () => {
  const lista = [
    { id: "b", pagina: 2, y: 0.1, x: 0.5, publicadaEn: null },
    { id: "a", pagina: 1, y: 0.8, x: 0.1, publicadaEn: new Date() },
    { id: "c", pagina: 1, y: 0.2, x: 0.9, publicadaEn: new Date() },
  ];
  assert.deepEqual(visibles(lista, { ver: true, revisor: true, anotar: true }).map((a) => a.id), ["b", "a", "c"]);
  assert.deepEqual(visibles(lista, { ver: true, revisor: false, anotar: false }).map((a) => a.id), ["a", "c"]);
  assert.deepEqual(visibles(lista, { ver: false, revisor: false, anotar: false }), []);
  assert.deepEqual(ordenLectura(lista).map((a) => a.id), ["c", "a", "b"]);
});

test("una anotación necesita texto y una posición dentro de la página", () => {
  assert.equal(AnotacionSchema.safeParse({ pagina: 1, x: 0.5, y: 0.5, texto: "  Falta la firma  " }).data.texto, "Falta la firma");
  assert.equal(AnotacionSchema.safeParse({ pagina: 1, x: 0.5, y: 0.5, texto: "   " }).success, false);
  assert.equal(AnotacionSchema.safeParse({ pagina: 0, x: 0.5, y: 0.5, texto: "x" }).success, false);
  assert.equal(AnotacionSchema.safeParse({ pagina: 1, x: 1.2, y: 0.5, texto: "x" }).success, false);
});

test("los correos de rechazo y de devolución dicen cuántas anotaciones hay, solo si hay", () => {
  const base = {
    aprendizNombre: "Daniela Ríos Ospina",
    evidencia: { tipo: "BITACORA", numero: 4 },
    revisorNombre: "Carlos Pérez",
    revisorRol: "instructor de seguimiento",
    observacion: "Corrige el período.",
    loginUrl: "https://ep.mkdirection.com/login",
  };
  const con = componerRechazoEvidencia({ ...base, anotaciones: 3 });
  assert.match(con.text, /3 anotaciones sobre su documento/);
  assert.match(con.html, /Ver anotaciones del revisor/);
  assert.match(componerRechazoEvidencia({ ...base, anotaciones: 1 }).text, /una anotación sobre/);
  assert.doesNotMatch(componerRechazoEvidencia(base).text, /anotaci/);

  const dev = {
    aprendizNombre: "Daniela",
    numero: 2,
    instructorNombre: "Carlos",
    motivo: "No corresponde",
    anteriorPendiente: false,
    reunionCancelada: false,
    appUrl: "https://ep.mkdirection.com/x",
  };
  assert.match(componerDevolucionMomento({ ...dev, anotaciones: 2 }).text, /2 anotaciones sobre tu formato/);
  assert.doesNotMatch(componerDevolucionMomento(dev).text, /anotaci/);
});
