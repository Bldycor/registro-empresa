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
    if (u.includes("/files/RAIZ?")) {
      return Response.json({ mimeType: "application/vnd.google-apps.folder", capabilities: { canAddChildren: true } });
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

// Respuestas de error como las de Google (forma `{ error: { code, message, errors[], details[] } }`).
const errorGoogle = (status, reason, message, extra = {}) =>
  new Response(JSON.stringify({ error: { code: status, message, errors: [{ reason }], ...extra } }), { status });

test("los errores de Drive se clasifican: los de configuración detienen la copia, los de un archivo no", async () => {
  const { clasificarErrorDrive } = await jiti.import("../src/lib/google-drive.ts");
  const cuerpo = async (r) => [r.status, await r.text()];

  const apagada = clasificarErrorDrive(
    ...(await cuerpo(
      errorGoogle(403, "accessNotConfigured", "Google Drive API has not been used in project 908620665094 before or it is disabled.", {
        details: [{ reason: "SERVICE_DISABLED", metadata: { activationUrl: "https://console.developers.google.com/apis/api/drive.googleapis.com/overview?project=908620665094" } }],
      }),
    )),
  );
  assert.equal(apagada.tipo, "API_DESHABILITADA");
  assert.equal(apagada.fatal, true);
  assert.match(apagada.message, /908620665094/);
  assert.match(apagada.enlace.enlace, /project=908620665094/);

  // Sin activationUrl, el enlace se arma con el número de proyecto del mensaje.
  const sinEnlace = clasificarErrorDrive(403, JSON.stringify({ error: { message: "Google Drive API has not been used in project 42 before" } }));
  assert.equal(sinEnlace.tipo, "API_DESHABILITADA");
  assert.match(sinEnlace.enlace.enlace, /project=42$/);

  const revocada = clasificarErrorDrive(401, "");
  assert.equal(revocada.tipo, "SIN_AUTORIZACION");
  assert.equal(revocada.enlace.enlace, "/api/google/auth?para=drive");

  assert.equal(clasificarErrorDrive(...(await cuerpo(errorGoogle(403, "storageQuotaExceeded", "full")))).tipo, "DRIVE_LLENO");
  assert.equal(clasificarErrorDrive(...(await cuerpo(errorGoogle(429, "rateLimitExceeded", "slow")))).tipo, "LIMITE");
  assert.equal(clasificarErrorDrive(...(await cuerpo(errorGoogle(403, "insufficientFilePermissions", "no")))).tipo, "SIN_PERMISO");

  const archivo = clasificarErrorDrive(...(await cuerpo(errorGoogle(400, "badRequest", "Invalid multipart body"))));
  assert.equal(archivo.tipo, "ARCHIVO");
  assert.equal(archivo.fatal, false);
});

test("abrirDrive comprueba la carpeta antes de copiar: API apagada o carpeta inexistente fallan una sola vez", async () => {
  const { abrirDrive, ErrorDrive } = await jiti.import("../src/lib/google-drive.ts");
  const real = globalThis.fetch;
  try {
    let llamadas = 0;
    globalThis.fetch = async () => {
      llamadas += 1;
      return errorGoogle(403, "accessNotConfigured", "Google Drive API has not been used in project 7 before");
    };
    await assert.rejects(abrirDrive(), (e) => e instanceof ErrorDrive && e.tipo === "API_DESHABILITADA");
    assert.equal(llamadas, 1, "una sola petición, no una por archivo");

    globalThis.fetch = async () => errorGoogle(404, "notFound", "File not found: RAIZ.");
    await assert.rejects(abrirDrive(), (e) => e instanceof ErrorDrive && e.tipo === "CARPETA_NO_EXISTE");

    globalThis.fetch = async () => Response.json({ mimeType: "application/pdf" });
    await assert.rejects(abrirDrive(), (e) => e instanceof ErrorDrive && e.tipo === "CARPETA_NO_EXISTE");

    globalThis.fetch = async () =>
      Response.json({ mimeType: "application/vnd.google-apps.folder", capabilities: { canAddChildren: false } });
    await assert.rejects(abrirDrive(), (e) => e instanceof ErrorDrive && e.tipo === "SIN_PERMISO");
  } finally {
    globalThis.fetch = real;
  }
});

test("enParalelo no pasa del límite, recorre todo y se detiene cuando se le pide", async () => {
  const { enParalelo } = await jiti.import("../src/lib/en-paralelo.ts");
  let activos = 0;
  let maximo = 0;
  const hechos = [];
  await enParalelo([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
    activos += 1;
    maximo = Math.max(maximo, activos);
    await new Promise((r) => setTimeout(r, 5));
    hechos.push(n);
    activos -= 1;
  });
  assert.equal(maximo, 3);
  assert.deepEqual(hechos.sort(), [1, 2, 3, 4, 5, 6, 7]);

  const vistos = [];
  await enParalelo([1, 2, 3, 4, 5], 1, async (n) => void vistos.push(n), () => vistos.length < 2);
  assert.deepEqual(vistos, [1, 2]);
});
