// Cuentas de entrenamiento (2 dic 2026, decisión del usuario): un caso ficticio en producción para
// que instructores y aprendices aprendan SEPA viendo evidencias ya ingresadas y practicando. Vive en
// la ficha 9999900, con cédulas 99000001xx y correos @entrenamiento.invalid, y queda FUERA de todo
// lo que mide o avisa: tableros, reportes, Excel, avisos automáticos, correos y Google Calendar.
// Coordinación lo prepara y lo restaura desde «Entrenamiento» (src/lib/entrenamiento-caso.ts).

import type { Prisma } from "@/generated/prisma/client";

export const FICHA_ENTRENAMIENTO = "9999900";

// `.invalid` es un dominio reservado (RFC 2606): ningún correo se entrega allí. Además, el mailer y
// Google Calendar descartan todo envío que incluya una de estas direcciones.
export const DOMINIO_ENTRENAMIENTO = "entrenamiento.invalid";

export const CUENTAS_ENTRENAMIENTO = {
  instructor: { cedula: "9900000101", nombres: "Carlos Andrés", apellidos: "Pérez Mejía", usuario: "carlos.perez" },
  completo: { cedula: "9900000102", nombres: "Valentina", apellidos: "Gómez Ruiz", usuario: "valentina.gomez" },
  practica: { cedula: "9900000103", nombres: "Daniela", apellidos: "Ríos Ospina", usuario: "daniela.rios" },
} as const;

export const CEDULAS_ENTRENAMIENTO: string[] = Object.values(CUENTAS_ENTRENAMIENTO).map((c) => c.cedula);

export function correoEntrenamiento(usuario: string): string {
  return `${usuario}@${DOMINIO_ENTRENAMIENTO}`;
}

export function esCedulaEntrenamiento(cedula: string | null | undefined): boolean {
  return Boolean(cedula && CEDULAS_ENTRENAMIENTO.includes(cedula));
}

export function esCorreoEntrenamiento(correo: string | null | undefined): boolean {
  return Boolean(correo && correo.trim().toLowerCase().endsWith(`@${DOMINIO_ENTRENAMIENTO}`));
}

// Direcciones de un campo to/cc/bcc de nodemailer (texto con comas, lista u objetos {address}).
function direcciones(campo: unknown): string[] {
  if (!campo) return [];
  if (Array.isArray(campo)) return campo.flatMap(direcciones);
  if (typeof campo === "string") return campo.split(",").map((d) => d.replace(/^.*</, "").replace(/>.*$/, "").trim());
  if (typeof campo === "object" && "address" in (campo as object)) return [String((campo as { address: unknown }).address)];
  return [];
}

// ¿El correo toca el caso de entrenamiento? Si cualquiera de sus destinatarios es de entrenamiento,
// no sale para nadie (así tampoco le llega a Coordinación la citación de un Momento 1 ficticio).
export function correoDeEntrenamiento(opciones: { to?: unknown; cc?: unknown; bcc?: unknown }): boolean {
  return [opciones.to, opciones.cc, opciones.bcc].flatMap(direcciones).some(esCorreoEntrenamiento);
}

// Filtros para dejar el caso fuera de lo que se mide. Por cédula y no por correo: el correo se puede
// cambiar en «Mi perfil», la cédula no.
export const USUARIO_REAL: Prisma.UserWhereInput = { cedula: { notIn: CEDULAS_ENTRENAMIENTO } };
export const FICHA_REAL: Prisma.FichaWhereInput = { codigo: { not: FICHA_ENTRENAMIENTO } };

// Las rutas de entrenamiento de cada cuenta: lo que se recorre, en orden. Las usan el aviso que ve
// quien entra con una cuenta de entrenamiento y la página de Coordinación.
export type PasoRuta = { titulo: string; donde: string; href: string; detalle: string };

export const RUTA_INSTRUCTOR: PasoRuta[] = [
  { titulo: "Mira el semáforo", donde: "Seguimiento", href: "/formulario/instructor/seguimiento", detalle: "Elige «Todos» en el filtro: Valentina está por certificar y Daniela va al día, a mitad de camino. Haz clic en un chip para abrir esa evidencia." },
  { titulo: "Recorre el caso completo", donde: "Seguimiento → Ver expediente de Valentina", href: "/formulario/instructor/seguimiento", detalle: "Las seis evidencias avaladas, con sus PDF: alternativa, formalización, Momento 1, seis bitácoras, Momentos 2 y 3 y la carta." },
  { titulo: "Revisa una bitácora", donde: "Bitácoras", href: "/formulario/instructor/bitacoras", detalle: "La bitácora 2 de Daniela espera tu revisión. Ábrela, compara lo que SEPA leyó con el PDF y pulsa «Avalar» o «Rechazar» con una observación." },
  { titulo: "Convoca una sesión grupal", donde: "Sesiones grupales", href: "/formulario/instructor/sesiones-grupales", detalle: "Convoca a Daniela al Momento 2. En entrenamiento no sale ningún correo." },
  { titulo: "Valora el Momento 2", donde: "Evaluaciones", href: "/formulario/instructor/evaluaciones", detalle: "Cuando Daniela envíe su formato, valora las 13 variables y escribe la retroalimentación." },
  { titulo: "Cierra el caso completo", donde: "Seguimiento", href: "/formulario/instructor/seguimiento", detalle: "Valentina tiene las seis evidencias avaladas: marca «Por certificar»." },
];

export const RUTA_APRENDIZ_PRACTICA: PasoRuta[] = [
  { titulo: "Mira tu inicio", donde: "Inicio", href: "/formulario", detalle: "Qué llevas, qué sigue y cuándo vence cada evidencia." },
  { titulo: "Revisa lo que ya entregaste", donde: "Alternativa EP, Formalización y Evaluaciones", href: "/formulario/etapa-productiva/alternativa", detalle: "Tu alternativa, tu contrato y el Momento 1 ya están avalados: abre cada PDF." },
  { titulo: "Mira tus bitácoras", donde: "Bitácoras", href: "/formulario/etapa-productiva/bitacoras", detalle: "La 1 está avalada y la 2 espera la revisión del instructor." },
  { titulo: "Entrega la bitácora 3", donde: "Bitácoras", href: "/formulario/etapa-productiva/bitacoras", detalle: "Descarga el PDF de práctica, adjúntalo en el espacio de la bitácora 3, revisa lo que SEPA leyó, confirma y envía." },
  { titulo: "Agenda y envía el Momento 2", donde: "Evaluaciones", href: "/formulario/etapa-productiva/evaluaciones", detalle: "Agenda la reunión (o espera la sesión grupal) y adjunta el GFPI-F-023 de práctica." },
];

export const RUTA_APRENDIZ_COMPLETO: PasoRuta[] = [
  { titulo: "Mira tu expediente", donde: "Expediente", href: "/formulario/etapa-productiva/expediente", detalle: "Así se ve una etapa productiva terminada: las seis evidencias avaladas en un solo lugar." },
  { titulo: "Abre cada evidencia", donde: "Alternativa EP, Formalización, Bitácoras, Evaluaciones y Certificación", href: "/formulario/etapa-productiva/bitacoras", detalle: "Cada una con su PDF diligenciado, su fecha y quién la avaló." },
  { titulo: "Lee las valoraciones", donde: "Evaluaciones", href: "/formulario/etapa-productiva/evaluaciones", detalle: "La rúbrica de los Momentos 2 y 3, el compromiso de mejora y el juicio final." },
];

// Formatos diligenciados para practicar: los adjunta quien se entrena como Daniela.
export const KIT_PRACTICA = [
  { nombre: "Bitácora N° 3 (GFPI-F-147)", href: "/entrenamiento/practica/bitacora-3.pdf" },
  { nombre: "Momento 2 (GFPI-F-023)", href: "/entrenamiento/practica/momento-2.pdf" },
];

export function rutaDe(cedula: string | null | undefined): { cuenta: string; pasos: PasoRuta[] } | null {
  if (cedula === CUENTAS_ENTRENAMIENTO.instructor.cedula) return { cuenta: "Instructor de entrenamiento", pasos: RUTA_INSTRUCTOR };
  if (cedula === CUENTAS_ENTRENAMIENTO.practica.cedula) return { cuenta: "Aprendiz de práctica (a mitad de camino)", pasos: RUTA_APRENDIZ_PRACTICA };
  if (cedula === CUENTAS_ENTRENAMIENTO.completo.cedula) return { cuenta: "Aprendiz con el caso completo", pasos: RUTA_APRENDIZ_COMPLETO };
  return null;
}
