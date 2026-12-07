// Citación de reuniones: una sola invitación de calendario por persona y lista de destinatarios
// depurada (7 dic 2026). Datos ficticios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@/": new URL("../src/", import.meta.url).pathname } });
const { componerCitacion } = await jiti.import("../src/lib/citacion-correo.ts");
const { destinatariosReunion } = await jiti.import("../src/lib/reuniones.ts");

const base = {
  titulo: "Reunión extraordinaria",
  aprendizNombre: "Ana Pérez",
  horario: { fecha: "2026-12-10", horaInicio: "08:00", horaFin: "09:00" },
  videollamadaUrl: "https://meet.example.com/abc",
  detalle: "Cambio de funciones",
};

test("sin Google, el correo anuncia el .ics adjunto", () => {
  const c = componerCitacion(base);
  assert.ok(c.text.includes("calendario adjunto") && c.html.includes("calendario adjunto"));
});

test("con Google, el correo no promete adjunto y remite a la invitación de Google", () => {
  const c = componerCitacion({ ...base, invitacion: "GOOGLE" });
  assert.ok(!c.text.includes("adjunt") && !c.html.includes("adjunt"));
  assert.ok(c.text.includes("Google Calendar") && c.html.includes("Google Calendar"));
});

test("al reprogramar con Google, tampoco menciona adjunto", () => {
  const anterior = { fecha: "2026-12-09", horaInicio: "08:00", horaFin: "09:00" };
  const c = componerCitacion({ ...base, anterior, invitacion: "GOOGLE" });
  assert.ok(c.subject.startsWith("Reunión reprogramada"));
  assert.ok(!c.text.includes("adjunt") && c.text.includes("Google Calendar"));
  const sinGoogle = componerCitacion({ ...base, anterior });
  assert.ok(sinGoogle.text.includes("adjunta reemplaza"));
});

test("extraordinaria: instructor, aprendiz y coformador, sin repetidos ni correos mal escritos", () => {
  assert.deepEqual(
    destinatariosReunion({
      tipo: "EVALUACION",
      aprendizEmail: "ana@example.com",
      instructorEmail: "Instructor@Example.com",
      coformadorEmail: "instructor@example.com",
    }),
    ["Instructor@Example.com", "ana@example.com"],
  );
  assert.deepEqual(
    destinatariosReunion({
      tipo: "EVALUACION",
      aprendizEmail: "ana@example.com",
      instructorEmail: "instructor@example.com",
      coformadorEmail: "coformador@empresa",
    }),
    ["instructor@example.com", "ana@example.com"],
  );
});

test("el segundo correo del instructor recibe también la citación, sin repetirlo", () => {
  assert.deepEqual(
    destinatariosReunion({
      tipo: "EVALUACION",
      aprendizEmail: "ana@example.com",
      instructorEmail: "instructor@gmail.example",
      instructorCorreoCalendario: "instructor@outlook.example",
      coformadorEmail: "coformador@empresa.example",
    }),
    ["instructor@gmail.example", "instructor@outlook.example", "ana@example.com", "coformador@empresa.example"],
  );
  assert.deepEqual(
    destinatariosReunion({
      tipo: "EVALUACION",
      aprendizEmail: "ana@example.com",
      instructorEmail: "instructor@gmail.example",
      instructorCorreoCalendario: "INSTRUCTOR@gmail.example",
      coformadorEmail: null,
    }),
    ["instructor@gmail.example", "ana@example.com"],
  );
});

test("el segundo correo es opcional: vacío lo quita y uno mal escrito se rechaza", async () => {
  const { CorreoCalendarioSchema } = await jiti.import("../src/lib/validations.ts");
  assert.equal(CorreoCalendarioSchema.parse("  "), null);
  assert.equal(CorreoCalendarioSchema.parse(undefined), undefined);
  assert.equal(CorreoCalendarioSchema.parse(" instructor@outlook.example "), "instructor@outlook.example");
  assert.equal(CorreoCalendarioSchema.safeParse("instructor@").success, false);
});
