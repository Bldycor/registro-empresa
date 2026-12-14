// Prueba de carga SOLO contra el servidor local (localhost:3005, con la base PGlite sembrada por
// sembrar.mjs). Da a las cuentas de prueba la contraseña Scratch123! en la base local y entra por el
// formulario de NextAuth (13 dic 2026). Uso, desde la raíz del proyecto:
//   node scripts/escala/carga.mjs secuencial            # cada pantalla, admin e instructor
//   node scripts/escala/carga.mjs concurrente 40        # 40 instructores recorriendo sus pantallas a la vez
//   node scripts/escala/carga.mjs pesar <ruta> [cédula] # tamaño de una página (HTML y datos de React)
import bcrypt from "bcryptjs";
import pg from "pg";
const BASE = "http://localhost:3005";
const DB = "postgresql://postgres:postgres@localhost:55432/postgres?sslmode=disable";
const modo = process.argv[2] ?? "secuencial";
const N = Number(process.argv[3] ?? 40);

async function entrar(cedula, clave) {
  const jar = new Map();
  const guardar = (r) => { for (const c of r.headers.getSetCookie()) { const [kv] = c.split(";"); const i = kv.indexOf("="); jar.set(kv.slice(0, i), kv.slice(i + 1)); } };
  const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  let r = await fetch(`${BASE}/api/auth/csrf`); guardar(r); const { csrfToken } = await r.json();
  r = await fetch(`${BASE}/api/auth/callback/credentials`, { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookie() }, body: new URLSearchParams({ csrfToken, cedula, password: clave, callbackUrl: BASE }) });
  guardar(r);
  if (![...jar.keys()].some((k) => k.includes("session-token"))) throw new Error("No entró " + cedula);
  return cookie();
}
async function pedir(cookie, url) {
  const t = performance.now();
  const r = await fetch(BASE + url, { headers: { cookie } });
  const b = await r.arrayBuffer();
  return { url, ms: Math.round(performance.now() - t), kB: Math.round(b.byteLength / 1024), status: r.status };
}
const PANTALLAS_INSTRUCTOR = [
  "/formulario/instructor/seguimiento", "/api/instructor/seguimiento",
  "/formulario/instructor/por-revisar", "/formulario/instructor/bitacoras", "/api/instructor/bitacoras",
  "/formulario/instructor/evaluaciones", "/api/instructor/evaluaciones",
  "/formulario/instructor/agenda", "/api/instructor/agenda?desde=2026-12-07&hasta=2026-12-13",
  "/formulario/alertas", "/formulario/instructor/aprendices",
];
const PANTALLAS_COORDINACION = [
  "/formulario/alertas", "/formulario/reportes", "/formulario/formacion", "/formulario/reportes/instructores",
  "/formulario/reportes/funciones", "/formulario/coordinador/aprendices", "/formulario/coordinador/fichas",
  "/formulario/coordinador/alternativas", "/formulario/coordinador/planes", "/api/reportes/excel",
  "/formulario/coordinador/auditoria", "/formulario/expediente/escala-10",
];

const c = new pg.Client({ connectionString: DB }); await c.connect();
const hash = await bcrypt.hash("Scratch123!", 10);
const ced = Array.from({ length: 50 }, (_, i) => `990020${String(i).padStart(4, "0")}`);
await c.query(`update "User" set "passwordHash"=$1 where cedula = any($2)`, [hash, ced]);
await c.end();

if (modo === "pesar") {
  const ck = await entrar(process.argv[4] ?? "9900000001", "Scratch123!");
  const r = await fetch(BASE + process.argv[3], { headers: { cookie: ck } });
  const html = await r.text();
  const fs = await import("node:fs");
  fs.writeFileSync((await import("node:os")).tmpdir() + "/sepa-pagina.html", html);
  const vuelo = [...html.matchAll(/self\.__next_f\.push\((.*?)\)<\/script>/gs)].reduce((n, m) => n + m[1].length, 0);
  console.log(JSON.stringify({ total: html.length, vuelo, dom: html.length - vuelo }));
} else if (modo === "secuencial") {
  const admin = await entrar("9900000001", "Scratch123!");
  const ins = await entrar(ced[0], "Scratch123!");
  const filas = [];
  for (const u of PANTALLAS_COORDINACION) { await pedir(admin, u); filas.push({ rol: "admin", ...(await pedir(admin, u)) }); }
  for (const u of PANTALLAS_INSTRUCTOR) { await pedir(ins, u); filas.push({ rol: "instructor", ...(await pedir(ins, u)) }); }
  console.log(JSON.stringify(filas));
} else {
  // N instructores entran y recorren sus pantallas al mismo tiempo, cada uno en distinto orden.
  const cookies = [];
  for (let i = 0; i < N; i++) cookies.push(await entrar(ced[i], "Scratch123!"));
  const t0 = performance.now();
  const resultados = await Promise.all(cookies.map(async (ck, i) => {
    const lista = PANTALLAS_INSTRUCTOR.map((_, j) => PANTALLAS_INSTRUCTOR[(i + j) % PANTALLAS_INSTRUCTOR.length]);
    const out = [];
    for (const u of lista) out.push(await pedir(ck, u));
    return out;
  }));
  const total = Math.round(performance.now() - t0);
  const todas = resultados.flat();
  const ms = todas.map((r) => r.ms).sort((a, b) => a - b);
  const p = (q) => ms[Math.min(ms.length - 1, Math.floor(q * ms.length))];
  const errores = todas.filter((r) => r.status >= 400).length;
  const porUrl = {};
  for (const r of todas) (porUrl[r.url] ??= []).push(r.ms);
  const resumen = Object.fromEntries(Object.entries(porUrl).map(([u, v]) => [u, { mediana: v.sort((a, b) => a - b)[Math.floor(v.length / 2)], max: Math.max(...v) }]));
  console.log(JSON.stringify({ instructores: N, peticiones: todas.length, totalMs: total, porSegundo: +(todas.length / (total / 1000)).toFixed(1), p50: p(0.5), p90: p(0.9), p99: p(0.99), max: ms.at(-1), errores, resumen }));
}
