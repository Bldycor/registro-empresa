// Plazos detenidos en procesos cerrados (13 dic 2026): un certificado con evidencias sin avalar no
// queda «atrasado» (decisión del usuario: Reportes cuenta igual que Alertas). Datos ficticios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@/": new URL("../src/", import.meta.url).pathname } });
const { calcularSeguimiento } = await jiti.import("../src/lib/seguimiento-evidencias.ts");

const base = {
  hoy: new Date("2026-12-13T15:00:00.000Z"),
  fechaInicioEP: new Date("2026-01-05T05:00:00.000Z"),
  fechaFinEP: new Date("2026-07-05T05:00:00.000Z"),
  fechaLimiteIniciarEPFicha: null,
  alternativaAprobada: true,
  formalizacionAprobada: true,
  concertacionAprobada: false,
  bitacoras: [],
  totalBitacoras: 6,
  bitacoraInicioTramo: 1,
  evaluacion2Aprobada: false,
  evaluacion3Aprobada: false,
  certificacionAprobada: false,
};

test("activo con evidencias vencidas: atrasado", () => {
  const c = calcularSeguimiento({ ...base, estadoAprendiz: "ACTIVO" });
  assert.ok(c.some((i) => i.estado === "atrasada"));
});

test("certificado o desertado: nada atrasado, lo avalado se conserva y lo demás queda pendiente", () => {
  for (const [estado, detalle] of [["CERTIFICADO", "Proceso certificado"], ["DESERTADO", "Desertó del proceso"]]) {
    const c = calcularSeguimiento({ ...base, estadoAprendiz: estado });
    assert.ok(!c.some((i) => i.estado === "atrasada"), estado);
    assert.equal(c.find((i) => i.clave === "alternativa").estado, "completa");
    assert.equal(c.find((i) => i.clave === "concertacion").detalle, detalle);
  }
});
