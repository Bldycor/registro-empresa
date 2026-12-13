import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth-guards";
import { getOAuthClient } from "@/lib/google-calendar";
import { SCOPE_DRIVE } from "@/lib/google-drive";

// Conexión de SEPA con Google Calendar: tarea de configuración que hace una vez el administrador
// (4 oct 2026: antes podía iniciarla cualquier usuario con sesión). El `state` aleatorio, guardado
// en una cookie de corta duración, impide que alguien complete la conexión con un enlace armado
// por un tercero.
export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (user.role !== "ADMIN") {
    return NextResponse.json({ error: "Solo el administrador conecta Google Calendar." }, { status: 403 });
  }
  // `?para=drive` conecta la copia de seguridad en Google Drive (13 dic 2026): mismo flujo, otro
  // permiso y otro token (`GOOGLE_DRIVE_REFRESH_TOKEN`), para no tocar el de Calendar.
  const paraDrive = new URL(request.url).searchParams.get("para") === "drive";

  const state = crypto.randomBytes(24).toString("hex");
  const client = getOAuthClient();
  const url = client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: [paraDrive ? SCOPE_DRIVE : "https://www.googleapis.com/auth/calendar.events"],
    state,
  });

  const respuesta = NextResponse.redirect(url);
  respuesta.cookies.set("sepa_google_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 10 * 60,
    path: "/api/google",
  });
  respuesta.cookies.set("sepa_google_para", paraDrive ? "drive" : "calendar", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 10 * 60,
    path: "/api/google",
  });
  return respuesta;
}
