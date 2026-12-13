// Orden de la copia de seguridad en Google Drive y cliente REST (13 dic 2026). Sin red: `fetch` se
// reemplaza por un Drive simulado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@/": new URL("../src/", import.meta.url).pathname } });
const { rutaDeArchivo, limpiarNombre, extensionDe } = await jiti.import("../src/lib/respaldo-drive-plan.ts");

const base = {
  url: "https://abc.public.blob.vercel-storage.com/bitacora-3-xYz.pdf",
  programa: "Tecnólogo en Análisis y Desarrollo de Software",
  ficha: "3209928",
  instructor: "Carlos Andrés Pérez Mejía",
  aprendiz: { nombres: "Daniela", apellidos: "Ríos Ospina", cedula: "9900000103" },
  etiqueta: "Bitácora 03 (GFPI-F-147)",
};

test("la ruta va por programa, ficha, instructor y aprendiz", () => {
  const r = rutaDeArchivo(base);
  assert.deepEqual(r.carpetas, [
    "Tecnólogo en Análisis y Desarrollo de Software",
    "3209928",
    "Carlos Andrés Pérez Mejía",
    "RÍOS OSPINA DANIELA (9900000103)",
  ]);
  assert.equal(r.archivo, "Bitácora 03 (GFPI-F-147).pdf");
});

test("sin ficha, programa ni instructor cae en carpetas «Sin …»", () => {
  const r = rutaDeArchivo({ ...base, programa: null, ficha: null, instructor: null });
  assert.deepEqual(r.carpetas.slice(0, 3), ["Sin programa", "Sin ficha", "Sin instructor"]);
});

test("las evidencias que pueden repetirse llevan la fecha y la extensión sale de la dirección", () => {
  const r = rutaDeArchivo({
    ...base,
    etiqueta: "Soporte de novedad",
    fecha: new Date("2026-11-05T10:00:00Z"),
    url: "https://x.example/soporte.JPG?token=1",
  });
  assert.equal(r.archivo, "Soporte de novedad 2026-11-05.jpg");
  assert.equal(extensionDe("https://x.example/sin-extension"), ".pdf");
});

test("limpiarNombre quita lo que Drive y el sistema de archivos no aceptan y acota el largo", () => {
  assert.equal(limpiarNombre('a/b\\c:d*e?f"g<h>i|j', "x"), "a b c d e f g h i j");
  assert.equal(limpiarNombre("   ", "Vacío"), "Vacío");
  assert.equal(limpiarNombre("x".repeat(200), "v").length, 90);
});

test("el cliente de Drive crea cada carpeta una sola vez aunque se pidan a la vez, y sube con multipart", async () => {
  process.env.GOOGLE_CLIENT_ID = "id";
  process.env.GOOGLE_CLIENT_SECRET = "secreto";
  process.env.GOOGLE_DRIVE_REFRESH_TOKEN = "token";
  process.env.GOOGLE_DRIVE_FOLDER_ID = "RAIZ";

  // El cliente OAuth no sale a Google: se reemplaza por uno que entrega un token fijo.
  const calendario = await jiti.import("../src/lib/google-calendar.ts");
  calendario.getOAuthClient = () => ({ setCredentials() {}, getAccessToken: async () => ({ token: "TOKEN" }) });
  const { abrirDrive } = await jiti.import("../src/lib/google-drive.ts");

  const llamadas = [];
  const carpetas = new Map();
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    llamadas.push({ u, metodo: init.method ?? "GET", auth: init.headers?.Authorization });
    if (u.includes("/files?q=")) {
      const q = decodeURIComponent(u.split("q=")[1].split("&")[0]);
      const nombre = q.match(/name='(.*?)' and/)[1];
      const padre = q.match(/and '(.*?)' in parents/)[1];
      const id = carpetas.get(`${padre}/${nombre}`);
      return Response.json({ files: id ? [{ id }] : [] });
    }
    if (u.includes("uploadType=multipart")) return Response.json({ id: "ARCHIVO1" });
    const cuerpo = JSON.parse(init.body);
    const id = `C${carpetas.size + 1}`;
    carpetas.set(`${cuerpo.parents[0]}/${cuerpo.name}`, id);
    return Response.json({ id });
  };
  try {
    const drive = await abrirDrive();
    const [a, b] = await Promise.all([drive.carpeta(["P", "F"]), drive.carpeta(["P", "F", "I"])]);
    assert.equal(a, "C2");
    assert.equal(b, "C3");
    assert.equal(carpetas.size, 3, "P, F e I se crean una sola vez");
    const id = await drive.subir({ carpetaId: a, nombre: "x.pdf", tipo: "application/pdf", datos: new Uint8Array([1, 2, 3]) });
    assert.equal(id, "ARCHIVO1");
    assert.ok(llamadas.every((l) => l.auth === "Bearer TOKEN"));
  } finally {
    globalThis.fetch = real;
  }
});
