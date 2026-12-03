// Al corregir la cédula, la contraseña pasa a ser la nueva cédula (3 dic 2026).
import { test } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { claveSiCambiaCedula } from "../src/lib/temp-password.ts";

test("si la cédula cambia, la contraseña queda igual a la nueva cédula y se levanta el bloqueo", async () => {
  const r = await claveSiCambiaCedula("1000000001", "1000000002");
  assert.ok(await bcrypt.compare("1000000002", r.passwordHash));
  assert.equal(await bcrypt.compare("1000000001", r.passwordHash), false);
  assert.equal(r.intentosFallidos, 0);
  assert.equal(r.bloqueadoHasta, null);
});

test("si la cédula no cambia o no viene, no se toca la contraseña", async () => {
  assert.deepEqual(await claveSiCambiaCedula("1000000001", "1000000001"), {});
  assert.deepEqual(await claveSiCambiaCedula("1000000001", undefined), {});
});
