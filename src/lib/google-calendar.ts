// Solo el cliente de Calendar (2 MB) en vez de todo `googleapis` (más de 200 MB): las funciones
// que agendan reuniones arrancan mucho más rápido en Vercel.
import { auth, calendar } from "@googleapis/calendar";
import crypto from "crypto";
import { esCorreoEntrenamiento } from "@/lib/entrenamiento";

const TIME_ZONE = "America/Bogota";

export function getOAuthClient() {
  return new auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );
}

export function isGoogleCalendarConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.GOOGLE_REFRESH_TOKEN
  );
}

function getCalendarClient() {
  const client = getOAuthClient();
  client.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });
  return calendar({ version: "v3", auth: client });
}

type EventInput = {
  summary: string;
  description: string;
  fecha: string;
  horaInicio: string;
  horaFin: string;
  attendees: string[];
};

const SIN_EVENTO = { meetLink: null, eventLink: null, eventId: null };

export async function createCalendarMeetEvent({
  summary,
  description,
  fecha,
  horaInicio,
  horaFin,
  attendees,
}: EventInput) {
  // Caso de entrenamiento: no se crea ningún evento real (cae al enlace de respaldo).
  if (attendees.some(esCorreoEntrenamiento)) return SIN_EVENTO;
  const calendar = getCalendarClient();

  const { data } = await calendar.events.insert({
    calendarId: "primary",
    sendUpdates: "all",
    conferenceDataVersion: 1,
    requestBody: {
      summary,
      description,
      start: { dateTime: `${fecha}T${horaInicio}:00`, timeZone: TIME_ZONE },
      end: { dateTime: `${fecha}T${horaFin}:00`, timeZone: TIME_ZONE },
      attendees: attendees.map((email) => ({ email })),
      conferenceData: {
        createRequest: {
          requestId: crypto.randomUUID(),
          conferenceSolutionKey: { type: "hangoutsMeet" },
        },
      },
    },
  });

  return {
    meetLink: data.hangoutLink ?? null,
    eventLink: data.htmlLink ?? null,
    eventId: data.id ?? null,
  };
}

export async function updateCalendarMeetEvent({
  eventId,
  summary,
  description,
  fecha,
  horaInicio,
  horaFin,
  attendees,
}: EventInput & { eventId: string }) {
  if (attendees.some(esCorreoEntrenamiento)) return SIN_EVENTO;
  const calendar = getCalendarClient();

  const { data } = await calendar.events.update({
    calendarId: "primary",
    eventId,
    sendUpdates: "all",
    requestBody: {
      summary,
      description,
      start: { dateTime: `${fecha}T${horaInicio}:00`, timeZone: TIME_ZONE },
      end: { dateTime: `${fecha}T${horaFin}:00`, timeZone: TIME_ZONE },
      attendees: attendees.map((email) => ({ email })),
    },
  });

  return {
    meetLink: data.hangoutLink ?? null,
    eventLink: data.htmlLink ?? null,
    eventId: data.id ?? null,
  };
}

// Cancela el evento (momento devuelto por el instructor, 9 oct 2026): Google avisa a los invitados
// y lo quita de sus calendarios. Un evento que ya no existe se da por cancelado.
export async function cancelCalendarMeetEvent(eventId: string) {
  const calendar = getCalendarClient();
  try {
    await calendar.events.delete({ calendarId: "primary", eventId, sendUpdates: "all" });
  } catch (error) {
    // gaxios deja el código HTTP en `status` (en `code` solo van los errores de red).
    const estado = (error as { status?: number }).status;
    if (estado !== 404 && estado !== 410) throw error;
  }
}
