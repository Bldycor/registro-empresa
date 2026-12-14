import nodemailer, { type Transporter } from "nodemailer";
import { createEvent, type EventAttributes } from "ics";
import { readFile } from "fs/promises";
import path from "path";
import { getVideoConferenceUrl } from "@/lib/video";
import { componerAvisoPlazos, type AvisoPlazoCorreo } from "@/lib/aviso-plazos-correo";
import { componerPlanMejoramiento } from "@/lib/plan-mejoramiento-correo";
import { componerResumenSemanal, type DatosResumenSemanal } from "@/lib/resumen-semanal-correo";
import { componerRechazoEvidencia, type EvidenciaRechazada } from "@/lib/rechazo-evidencia-correo";
import { componerLlamadoAtencion } from "@/lib/llamado-atencion";
import {
  atributosInvitacion,
  componerCitacion,
  componerRecordatorioReunion,
  componerRechazoExtraordinaria,
  componerDevolucionMomento,
  componerSolicitudExtraordinaria,
  type HorarioReunion,
} from "@/lib/citacion-correo";
import { correoDeEntrenamiento } from "@/lib/entrenamiento";

let cachedTransporter: Transporter | null = null;
let usingTestAccount = false;

// Ningún correo que toque el caso de entrenamiento sale (src/lib/entrenamiento.ts): si un
// destinatario es @entrenamiento.invalid, no se envía a nadie. Envuelve a todos los envíos.
function sinEntrenamiento(t: Transporter): Transporter {
  return new Proxy(t, {
    get(objetivo, prop, receptor) {
      if (prop !== "sendMail") return Reflect.get(objetivo, prop, receptor);
      return async (opciones: Parameters<Transporter["sendMail"]>[0]) => {
        if (correoDeEntrenamiento(opciones)) {
          console.log("[mailer] Correo de entrenamiento: no se envía.", opciones.subject ?? "");
          return { messageId: "entrenamiento", accepted: [], rejected: [], pending: [], envelope: {}, response: "entrenamiento" };
        }
        return objetivo.sendMail(opciones);
      };
    },
  });
}

async function getTransporter(): Promise<Transporter> {
  if (cachedTransporter) return cachedTransporter;
  cachedTransporter = sinEntrenamiento(await crearTransporter());
  return cachedTransporter;
}

async function crearTransporter(): Promise<Transporter> {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;

  if (SMTP_HOST && SMTP_USER && SMTP_PASS) {
    return nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT ?? 587),
      secure: Number(SMTP_PORT) === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
  }

  // No hay SMTP configurado: usamos una cuenta de prueba (Ethereal) solo para
  // desarrollo. Los correos NO se entregan de verdad; se pueden ver con la
  // URL de vista previa que se imprime en la consola del servidor.
  usingTestAccount = true;
  const testAccount = await nodemailer.createTestAccount();
  return nodemailer.createTransport({
    host: "smtp.ethereal.email",
    port: 587,
    secure: false,
    auth: { user: testAccount.user, pass: testAccount.pass },
  });
}

function buildIcsEvent(attributes: EventAttributes): Promise<string> {
  return new Promise((resolve, reject) => {
    createEvent(attributes, (error, value) => {
      if (error) reject(error);
      else resolve(value);
    });
  });
}

// `EMAIL_FROM` puede venir en formato "Nombre <correo@dominio.com>" (válido para el header `from`
// de nodemailer) — pero el validador de `ics` exige `organizer.email` como dirección desnuda, sin
// el nombre ni los `<>`, o rechaza el evento entero con "organizer.email must be a valid email".
function direccionDesnuda(from: string): string {
  const match = from.match(/<([^>]+)>/);
  return match ? match[1].trim() : from.trim();
}

const roleLabel: Record<string, string> = {
  APRENDIZ: "Aprendiz",
  INSTRUCTOR: "Instructor",
  COORDINADOR: "Coordinador de Etapa Productiva",
  COORDINADOR_FORMACION: "Coordinación de Formación",
};

// Notificación de bienvenida al registrarse: confirma la creación de la cuenta y
// recuerda las credenciales de acceso (usuario = correo, y la contraseña elegida).
// OJO seguridad: enviar la contraseña en texto plano por correo no es la práctica
// más segura (el correo no es un canal cifrado ni controlado por nosotros); se
// implementa así porque fue un requerimiento explícito. Si más adelante se quiere
// reforzar esto, lo ideal sería reemplazarlo por un enlace de "activa tu cuenta /
// crea tu contraseña" de un solo uso, sin transmitir la contraseña real.
export async function sendWelcomeEmail({
  nombres,
  email,
  cedula,
  password,
  role,
}: {
  nombres: string;
  email: string;
  cedula: string;
  password: string;
  role: string;
}) {
  const from = process.env.EMAIL_FROM || "no-responder@registro-empresa.local";
  const rolLegible = roleLabel[role] ?? role;
  const loginUrl = process.env.APP_URL
    ? `${process.env.APP_URL.replace(/\/$/, "")}/login`
    : "/login";

  const transporter = await getTransporter();

  const info = await transporter.sendMail({
    from,
    to: email,
    subject: "Bienvenido a Registro Empresa — tu cuenta fue creada",
    text: `Hola ${nombres},\n\nTu cuenta en Registro Empresa (SENA - Etapa Productiva) fue creada correctamente como ${rolLegible}.\n\nUsuario (cédula): ${cedula}\nContraseña: ${password}\n\nIngresa en: ${loginUrl}\n\nPor seguridad, te recomendamos cambiar esta contraseña luego de tu primer ingreso. Si alguna vez la olvidas, puedes recuperarla desde el enlace "¿Olvidaste tu contraseña?" en la pantalla de inicio de sesión.`,
    html: `
      <p>Hola ${nombres},</p>
      <p>Tu cuenta en <strong>Registro Empresa</strong> (SENA - Etapa Productiva) fue creada correctamente como <strong>${rolLegible}</strong>.</p>
      <ul>
        <li><strong>Usuario (cédula):</strong> ${cedula}</li>
        <li><strong>Contraseña:</strong> ${password}</li>
      </ul>
      <p><a href="${loginUrl}">Ingresar a la plataforma</a></p>
      <p>Por seguridad, te recomendamos cambiar esta contraseña luego de tu primer ingreso. Si alguna vez la olvidas, puedes recuperarla desde el enlace "¿Olvidaste tu contraseña?" en la pantalla de inicio de sesión.</p>
    `,
  });

  if (usingTestAccount) {
    console.log(
      `[mailer] Cuenta de prueba (Ethereal) — vista previa del correo de bienvenida: ${nodemailer.getTestMessageUrl(info)}`
    );
  }

  return { info };
}

// Citación por videollamada (respaldo Jitsi cuando no hay integración de Google Calendar) —
// reutilizada por Concertación (Momento 1) y por las evaluaciones de seguimiento/cierre
// (Momento 2/3): `titulo` identifica la reunión en el asunto/ICS, `destinatarios` ya trae
// resueltos los correos correctos: Coordinación, instructor, aprendiz y coformador en la
// Concertación; instructor, aprendiz y coformador en los Momentos 2 y 3.
export async function sendCitacionEmail({
  reunionId,
  titulo = "Concertación de funciones",
  prefijoSala,
  aprendizNombre,
  destinatarios,
  fecha,
  horaInicio,
  horaFin,
  videollamadaUrl: videollamadaUrlOverride,
  anterior = null,
  detalle = null,
  reprogramadaPor = null,
  motivoCambio = null,
  invitacionGoogle = false,
}: {
  reunionId: string;
  titulo?: string;
  prefijoSala?: string;
  aprendizNombre: string;
  destinatarios: string[];
  fecha: string;
  horaInicio: string;
  horaFin: string;
  // Enlace real ya resuelto (p. ej. Google Meet) para que el correo enlace exactamente a la
  // misma videollamada que ve el aprendiz en la app — si se omite, se genera el enlace Jitsi de
  // respaldo a partir de `reunionId`/`prefijoSala`.
  videollamadaUrl?: string;
  // Horario que tenía la reunión antes, cuando se está reprogramando (ver `cambioDeHorario`):
  // el correo pasa a decir que la reunión cambió y muestra el horario anterior y el nuevo.
  anterior?: HorarioReunion | null;
  // Texto adicional para el correo, p. ej. el motivo de una reunión extraordinaria.
  detalle?: string | null;
  // Al reprogramar desde el panel del instructor: quién la movió y por qué.
  reprogramadaPor?: string | null;
  motivoCambio?: string | null;
  // true cuando Google Calendar ya creó o movió el evento en esta misma petición: Google envía su
  // invitación a los mismos destinatarios, así que el correo sale sin el .ics para que nadie vea
  // la reunión dos veces en su calendario.
  invitacionGoogle?: boolean;
}) {
  const from = process.env.EMAIL_FROM || "no-responder@registro-empresa.local";
  const to = Array.from(new Set(destinatarios.filter(Boolean)));

  const videollamadaUrl = videollamadaUrlOverride || getVideoConferenceUrl(reunionId, prefijoSala);
  const horario = { fecha, horaInicio, horaFin };
  const correo = componerCitacion({
    titulo,
    aprendizNombre,
    horario,
    videollamadaUrl,
    anterior,
    detalle,
    reprogramadaPor,
    motivoCambio,
    invitacion: invitacionGoogle ? "GOOGLE" : "ADJUNTA",
  });

  // La invitación de calendario es un complemento del correo, no una condición para enviarlo: si
  // no se puede armar, la citación sale igual, sin el adjunto. Antes, un fallo al armar el .ics
  // tumbaba el envío completo y nadie recibía la citación.
  let icsContent: string | null = null;
  if (!invitacionGoogle) {
    try {
      icsContent = await buildIcsEvent(
        atributosInvitacion({
          reunionId,
          titulo,
          aprendizNombre,
          horario,
          videollamadaUrl,
          organizador: { name: "Registro Empresa", email: direccionDesnuda(from) },
          asistentes: to,
        }),
      );
    } catch (err) {
      console.error("[mailer] No se pudo armar la invitación de calendario; se envía sin adjunto:", err);
    }
  }

  const transporter = await getTransporter();

  const info = await transporter.sendMail({
    from,
    to,
    subject: correo.subject,
    text: correo.text,
    html: correo.html,
    ...(icsContent
      ? { icalEvent: { filename: "invitacion.ics", method: "REQUEST", content: icsContent } }
      : {}),
  });

  if (usingTestAccount) {
    console.log(
      `[mailer] Cuenta de prueba (Ethereal) — vista previa del correo: ${nodemailer.getTestMessageUrl(info)}`
    );
  }

  return { info, videollamadaUrl };
}

// Enlace de recuperación de contraseña (flujo "olvidé mi contraseña"). El usuario se identifica
// con su cédula, pero el enlace se envía al correo registrado en la cuenta — es el único canal
// que confirma que quien pide el cambio es el dueño real de la cuenta. El enlace expira pronto
// (ver expiresAt del token) y solo sirve una vez.
export async function sendPasswordResetEmail({
  nombres,
  email,
  resetUrl,
}: {
  nombres: string;
  email: string;
  resetUrl: string;
}) {
  const from = process.env.EMAIL_FROM || "no-responder@registro-empresa.local";

  const transporter = await getTransporter();

  const info = await transporter.sendMail({
    from,
    to: email,
    subject: "Recupera tu contraseña — Registro Empresa",
    text: `Hola ${nombres},\n\nRecibimos una solicitud para restablecer tu contraseña en Registro Empresa (SENA - Etapa Productiva).\n\nCrea una nueva contraseña aquí: ${resetUrl}\n\nEste enlace es válido por 1 hora y solo se puede usar una vez. Si no solicitaste este cambio, puedes ignorar este correo — tu contraseña actual sigue siendo válida.`,
    html: `
      <p>Hola ${nombres},</p>
      <p>Recibimos una solicitud para restablecer tu contraseña en <strong>Registro Empresa</strong> (SENA - Etapa Productiva).</p>
      <p><a href="${resetUrl}">Crear una nueva contraseña</a></p>
      <p>Este enlace es válido por 1 hora y solo se puede usar una vez.</p>
      <p>Si no solicitaste este cambio, puedes ignorar este correo — tu contraseña actual sigue siendo válida.</p>
    `,
  });

  if (usingTestAccount) {
    console.log(
      `[mailer] Cuenta de prueba (Ethereal) — vista previa del correo de recuperación: ${nodemailer.getTestMessageUrl(info)}`
    );
  }

  return { info };
}

// Ficha institucional con los requisitos del proceso de certificación (documentos a entregar,
// encuestas, dependencias involucradas) — se adjunta tal cual al correo de "Por certificar".
const RUTA_FICHA_REQUISITOS_CERTIFICACION = path.join(
  process.cwd(),
  "public/documentos/requisitos-certificacion.pdf"
);

// Aviso de que el instructor marcó al aprendiz como "Por certificar": ya avaló las 6 evidencias
// de Etapa Productiva, así que puede iniciar el trámite institucional de certificación. Se
// adjunta la ficha de requisitos vigente para que sepa exactamente qué entregar y a dónde.
export async function sendPorCertificarEmail({
  nombres,
  email,
}: {
  nombres: string;
  email: string;
}) {
  const from = process.env.EMAIL_FROM || "no-responder@registro-empresa.local";
  const adjunto = await readFile(RUTA_FICHA_REQUISITOS_CERTIFICACION);

  const transporter = await getTransporter();

  const info = await transporter.sendMail({
    from,
    to: email,
    subject: "Ya puedes iniciar tu proceso de certificación",
    text: `Hola ${nombres},\n\n¡Buenas noticias! Tu instructor confirmó que has cumplido con todas las evidencias de tu Etapa Productiva y tu registro quedó en estado "Por certificar".\n\nCon esto ya puedes iniciar tu proceso de certificación ante el SENA, entregando los documentos y trámites que se detallan en la ficha de requisitos adjunta a este correo.\n\nCualquier duda sobre el trámite de certificación en sí (no sobre esta plataforma), consulta directamente los datos de contacto que aparecen en la ficha adjunta.`,
    html: `
      <p>Hola ${nombres},</p>
      <p>¡Buenas noticias! Tu instructor confirmó que has cumplido con todas las evidencias de tu Etapa Productiva y tu registro quedó en estado <strong>"Por certificar"</strong>.</p>
      <p>Con esto ya puedes iniciar tu proceso de certificación ante el SENA, entregando los documentos y trámites que se detallan en la <strong>ficha de requisitos adjunta</strong> a este correo.</p>
      <p>Cualquier duda sobre el trámite de certificación en sí (no sobre esta plataforma), consulta directamente los datos de contacto que aparecen en la ficha adjunta.</p>
    `,
    attachments: [
      {
        filename: "Requisitos de certificación.pdf",
        content: adjunto,
        contentType: "application/pdf",
      },
    ],
  });

  if (usingTestAccount) {
    console.log(
      `[mailer] Cuenta de prueba (Ethereal) — vista previa del correo de "Por certificar": ${nodemailer.getTestMessageUrl(info)}`
    );
  }

  return { info };
}

// Aviso de plazos de Etapa Productiva (requisito §3.3). La redacción —destinatarios, copias,
// asunto y cuerpo— la arma `componerAvisoPlazos`; aquí solo se envía.
export async function sendAvisoPlazosEmail(params: {
  aprendizNombre: string;
  aprendizEmail: string;
  instructorEmail: string | null;
  coformadorEmail: string | null;
  avisos: AvisoPlazoCorreo[];
}) {
  const from = process.env.EMAIL_FROM || "no-responder@registro-empresa.local";
  const appUrl = process.env.APP_URL
    ? `${process.env.APP_URL.replace(/\/$/, "")}/formulario/etapa-productiva`
    : "/formulario/etapa-productiva";
  const correo = componerAvisoPlazos({ ...params, appUrl });

  const transporter = await getTransporter();

  const info = await transporter.sendMail({
    from,
    to: correo.to,
    cc: correo.cc.length ? correo.cc : undefined,
    subject: correo.subject,
    text: correo.text,
    html: correo.html,
  });

  if (usingTestAccount) {
    console.log(
      `[mailer] Cuenta de prueba (Ethereal) — vista previa del aviso de plazos: ${nodemailer.getTestMessageUrl(info)}`
    );
  }

  return { info, destinatarios: correo.destinatarios };
}


// Recordatorio de una reunión de hoy o de mañana (requisito §3.2). La redacción la arma
// `componerRecordatorioReunion`; los destinatarios son los mismos de la citación.
export async function sendRecordatorioReunionEmail(params: {
  destinatarios: string[];
  titulo: string;
  aprendizNombre: string;
  horario: HorarioReunion;
  videollamadaUrl: string;
  cuando: "hoy" | "manana";
  detalle: string | null;
  lugar?: string | null;
}) {
  const from = process.env.EMAIL_FROM || "no-responder@registro-empresa.local";
  const correo = componerRecordatorioReunion(params);
  const transporter = await getTransporter();
  const info = await transporter.sendMail({ from, to: params.destinatarios, ...correo });
  if (usingTestAccount) {
    console.log(`[mailer] Vista previa (Ethereal) del recordatorio de reunión: ${nodemailer.getTestMessageUrl(info)}`);
  }
  return { info, destinatarios: params.destinatarios };
}

// Resumen semanal de pendientes para un coordinador (cada lunes). Redacción en
// `componerResumenSemanal`.
export async function sendResumenSemanalEmail(params: {
  nombre: string;
  email: string;
  semana: string;
  datos: DatosResumenSemanal;
}) {
  const from = process.env.EMAIL_FROM || "no-responder@registro-empresa.local";
  const correo = componerResumenSemanal({
    nombre: params.nombre,
    semana: params.semana,
    datos: params.datos,
    enlaces: {
      alternativas: urlApp("/formulario/coordinador/alternativas"),
      interrupciones: urlApp("/formulario/coordinador/interrupciones"),
      aplazamientos: urlApp("/formulario/coordinador/aplazamientos"),
      planes: urlApp("/formulario/coordinador/planes"),
      reportes: urlApp("/formulario/reportes"),
    },
  });
  const transporter = await getTransporter();
  const info = await transporter.sendMail({ from, to: params.email, ...correo });
  if (usingTestAccount) {
    console.log(`[mailer] Vista previa (Ethereal) del resumen semanal: ${nodemailer.getTestMessageUrl(info)}`);
  }
  return { info };
}

function urlApp(ruta: string): string {
  return process.env.APP_URL ? `${process.env.APP_URL.replace(/\/$/, "")}${ruta}` : ruta;
}

// Solicitud de reunión extraordinaria: solo al instructor, para que la apruebe o la rechace.
export async function sendSolicitudExtraordinariaEmail(params: {
  instructorEmail: string;
  aprendizNombre: string;
  horario: HorarioReunion;
  motivo: string;
  solicitadaPor: "APRENDIZ" | "COFORMADOR";
}) {
  const from = process.env.EMAIL_FROM || "no-responder@registro-empresa.local";
  const correo = componerSolicitudExtraordinaria({
    ...params,
    panelUrl: urlApp("/formulario/instructor/extraordinarias"),
  });
  const transporter = await getTransporter();
  const info = await transporter.sendMail({ from, to: params.instructorEmail, ...correo });
  if (usingTestAccount) {
    console.log(`[mailer] Vista previa (Ethereal) de la solicitud extraordinaria: ${nodemailer.getTestMessageUrl(info)}`);
  }
  return { info };
}

// Rechazo de la reunión extraordinaria: al aprendiz, con la razón que dio el instructor.
export async function sendRechazoExtraordinariaEmail(params: {
  aprendizEmail: string;
  aprendizNombre: string;
  horario: HorarioReunion;
  motivoRechazo: string;
}) {
  const from = process.env.EMAIL_FROM || "no-responder@registro-empresa.local";
  const correo = componerRechazoExtraordinaria({
    aprendizNombre: params.aprendizNombre,
    horario: params.horario,
    motivoRechazo: params.motivoRechazo,
    appUrl: urlApp("/formulario/etapa-productiva/evaluaciones"),
  });
  const transporter = await getTransporter();
  const info = await transporter.sendMail({ from, to: params.aprendizEmail, ...correo });
  if (usingTestAccount) {
    console.log(`[mailer] Vista previa (Ethereal) del rechazo extraordinario: ${nodemailer.getTestMessageUrl(info)}`);
  }
  return { info };
}

// Momento 2 o 3 devuelto por el instructor (9 oct 2026): al aprendiz, con copia a los demás citados
// a la reunión (instructor y coformador, de `destinatariosReunion`).
export async function sendDevolucionMomentoEmail(params: {
  aprendizEmail: string;
  copias: string[];
  aprendizNombre: string;
  instructorNombre: string;
  numero: 2 | 3;
  motivo: string;
  anteriorPendiente: boolean;
  reunionCancelada: boolean;
  anotaciones?: number;
}) {
  const from = process.env.EMAIL_FROM || "no-responder@registro-empresa.local";
  const correo = componerDevolucionMomento({ ...params, appUrl: urlApp("/formulario/etapa-productiva/evaluaciones") });
  const transporter = await getTransporter();
  const info = await transporter.sendMail({
    from,
    to: params.aprendizEmail,
    cc: params.copias,
    ...correo,
  });
  if (usingTestAccount) {
    console.log(`[mailer] Vista previa (Ethereal) del momento devuelto: ${nodemailer.getTestMessageUrl(info)}`);
  }
  return { info };
}

// Plan de mejoramiento autorizado (guía GFPI-G-040 §9.4; Acuerdo 009): es la comunicación escrita
// del coordinador al aprendiz. Copia al instructor que lo redactó, que es quien lo verifica.
export async function sendPlanMejoramientoEmail(params: {
  aprendizEmail: string;
  aprendizNombre: string;
  instructorEmail: string | null;
  momento: number;
  resultadosNoSuperados: string;
  actividades: string;
  evidencias: string;
  fechaLimite: Date;
  diasPlazo: number;
  autorizadoPor: string;
  observacionesCoordinacion: string | null;
}) {
  const from = process.env.EMAIL_FROM || "no-responder@registro-empresa.local";
  const { to, cc, ...correo } = componerPlanMejoramiento({
    ...params,
    appUrl: urlApp("/formulario/etapa-productiva/evaluaciones"),
  });
  const transporter = await getTransporter();
  const info = await transporter.sendMail({ from, to, cc: cc.length ? cc : undefined, ...correo });
  if (usingTestAccount) {
    console.log(`[mailer] Vista previa (Ethereal) del plan de mejoramiento: ${nodemailer.getTestMessageUrl(info)}`);
  }
  return { info };
}

// Evidencia rechazada (10 nov 2026): al aprendiz, con copia a su instructor y a su coformador, con
// la observación del revisor y el enlace de ingreso a SEPA.
export async function sendRechazoEvidenciaEmail(params: {
  aprendizEmail: string;
  copias: string[];
  aprendizNombre: string;
  evidencia: EvidenciaRechazada;
  revisorNombre: string;
  revisorRol: string;
  observacion: string | null;
  anotaciones?: number;
}) {
  const from = process.env.EMAIL_FROM || "no-responder@registro-empresa.local";
  const correo = componerRechazoEvidencia({ ...params, loginUrl: urlApp("/login") });
  const transporter = await getTransporter();
  const info = await transporter.sendMail({
    from,
    to: params.aprendizEmail,
    cc: params.copias.length ? params.copias : undefined,
    ...correo,
  });
  if (usingTestAccount) {
    console.log(`[mailer] Vista previa (Ethereal) de la evidencia rechazada: ${nodemailer.getTestMessageUrl(info)}`);
  }
  return { info };
}

// Llamado de atención verbal del instructor por entregas atrasadas (13 dic 2026; texto en
// `src/lib/llamado-atencion.ts`): al aprendiz, con copia al instructor y a Coordinación.
export async function sendLlamadoAtencionEmail(
  params: Omit<Parameters<typeof componerLlamadoAtencion>[0], "loginUrl"> & {
    aprendizEmail: string;
    copias: string[];
  },
) {
  const from = process.env.EMAIL_FROM || "no-responder@registro-empresa.local";
  const { aprendizEmail, copias, ...datos } = params;
  const correo = componerLlamadoAtencion({ ...datos, loginUrl: urlApp("/login") });
  const transporter = await getTransporter();
  const info = await transporter.sendMail({
    from,
    to: aprendizEmail,
    cc: copias.length ? copias : undefined,
    ...correo,
  });
  if (usingTestAccount) {
    console.log(`[mailer] Vista previa (Ethereal) del llamado de atención: ${nodemailer.getTestMessageUrl(info)}`);
  }
  return { info };
}

// Citación, reprogramación o cancelación de una sesión grupal (25 nov 2026; texto en
// `src/lib/sesion-grupal-correo.ts`). Un correo por aprendiz (con su coformador) y uno para el
// instructor con la lista de convocados: así ningún aprendiz ve los correos de los demás. La
// invitación de calendario va con la citación y la reprogramación, no con la cancelación.
export async function sendSesionGrupalEmail(p: {
  sesionId: string;
  destinatarios: string[];
  correo: { subject: string; text: string; html: string };
  sesion: import("@/lib/sesion-grupal-correo").SesionCorreo;
  cancelada?: boolean;
  // true cuando Google Calendar creó o movió el evento en esta misma petición y estos
  // destinatarios son sus invitados: Google ya les envía la invitación, así que va sin .ics.
  invitacionGoogle?: boolean;
}) {
  const from = process.env.EMAIL_FROM || "no-responder@registro-empresa.local";
  const to = Array.from(new Set(p.destinatarios.filter(Boolean)));
  if (!to.length) return;

  let icsContent: string | null = null;
  if (!p.cancelada && !p.invitacionGoogle) {
    try {
      const base = atributosInvitacion({
        reunionId: `grupal-${p.sesionId}`,
        titulo: `Sesión grupal - ${p.sesion.titulo}`,
        aprendizNombre: "SEPA",
        horario: p.sesion.horario,
        videollamadaUrl: p.sesion.videollamadaUrl ?? "",
        organizador: { name: "Registro Empresa", email: direccionDesnuda(from) },
        asistentes: to,
      });
      const presencial = p.sesion.modalidad === "PRESENCIAL";
      icsContent = await buildIcsEvent({
        ...base,
        title: `Sesión grupal - ${p.sesion.titulo}`,
        description: presencial
          ? `Sesión grupal presencial${p.sesion.lugar ? ` en ${p.sesion.lugar}` : ""} (etapa productiva).`
          : `Sesión grupal virtual (etapa productiva).\n\nUnirse: ${p.sesion.videollamadaUrl ?? ""}`,
        location: presencial ? (p.sesion.lugar ?? "Presencial") : (p.sesion.videollamadaUrl ?? undefined),
        url: presencial ? undefined : (p.sesion.videollamadaUrl ?? undefined),
      });
    } catch (err) {
      console.error("[mailer] No se pudo armar la invitación de la sesión grupal; se envía sin adjunto:", err);
    }
  }

  const transporter = await getTransporter();
  const info = await transporter.sendMail({
    from,
    to,
    subject: p.correo.subject,
    text: p.correo.text,
    html: p.correo.html,
    ...(icsContent ? { icalEvent: { filename: "invitacion.ics", method: "REQUEST", content: icsContent } } : {}),
  });
  if (usingTestAccount) {
    console.log(`[mailer] Cuenta de prueba (Ethereal) — vista previa: ${nodemailer.getTestMessageUrl(info)}`);
  }
}
