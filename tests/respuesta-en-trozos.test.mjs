// Archivos que salen de SEPA en trozos (14 dic 2026): Vercel corta en 4,5 MB las respuestas que no
// se transmiten así, y SEPA acepta PDF de hasta 10 MB.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@/": new URL("../src/", import.meta.url).pathname } });
const { cuerpoEnTrozos } = await jiti.import("../src/lib/respuesta-en-trozos.ts");

async function leer(stream) {
  const trozos = [];
  for await (const t of stream) trozos.push(t);
  return trozos;
}

test("un PDF de 10 MB sale entero, en trozos de 256 kB", async () => {
  const original = new Uint8Array(10 * 1024 * 1024);
  for (let i = 0; i < original.length; i++) original[i] = i % 251;
  const trozos = await leer(cuerpoEnTrozos(original));
  assert.equal(trozos.length, 40);
  assert.ok(trozos.every((t) => t.byteLength <= 256 * 1024));
  const unido = Buffer.concat(trozos);
  assert.ok(unido.equals(Buffer.from(original)));
});

test("acepta ArrayBuffer y archivos pequeños o vacíos", async () => {
  const pequeño = new TextEncoder().encode("%PDF-1.7").buffer;
  assert.equal(Buffer.concat(await leer(cuerpoEnTrozos(pequeño))).toString(), "%PDF-1.7");
  assert.equal((await leer(cuerpoEnTrozos(new Uint8Array(0)))).length, 0);
});

test("la respuesta HTTP no declara Content-Length: se transmite", async () => {
  const r = new Response(cuerpoEnTrozos(new Uint8Array(600 * 1024)), { headers: { "Content-Type": "application/pdf" } });
  assert.equal(r.headers.get("content-length"), null);
  assert.equal((await r.arrayBuffer()).byteLength, 600 * 1024);
});
