// Cliente mínimo de Google Drive (API v3 por REST, sin la librería): solo lo que necesita la copia de
// seguridad —buscar o crear una carpeta y subir un archivo—. Usa la misma credencial OAuth de SEPA
// (`getOAuthClient`) con su propio refresh token (`GOOGLE_DRIVE_REFRESH_TOKEN`): la de Calendar solo
// tiene permiso sobre eventos, y para escribir dentro de una carpeta que ya existía en Drive hace
// falta el permiso completo de Drive.
import { getOAuthClient } from "@/lib/google-calendar";

const API = "https://www.googleapis.com/drive/v3";
const SUBIDA = "https://www.googleapis.com/upload/drive/v3/files";

export const SCOPE_DRIVE = "https://www.googleapis.com/auth/drive";

export function driveConfigurado(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.GOOGLE_DRIVE_REFRESH_TOKEN &&
      process.env.GOOGLE_DRIVE_FOLDER_ID,
  );
}

export type Drive = {
  // Devuelve el id de la carpeta (la crea si no existe) siguiendo la ruta desde la carpeta de respaldo.
  carpeta(ruta: string[]): Promise<string>;
  subir(p: { carpetaId: string; nombre: string; tipo: string; datos: Uint8Array }): Promise<string>;
};

async function tokenDeAcceso(): Promise<string> {
  const cliente = getOAuthClient();
  cliente.setCredentials({ refresh_token: process.env.GOOGLE_DRIVE_REFRESH_TOKEN });
  const { token } = await cliente.getAccessToken();
  if (!token) throw new Error("Google no entregó un token de acceso para Drive.");
  return token;
}

function escapar(nombre: string): string {
  return nombre.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

async function pedir(token: string, url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) {
    const cuerpo = await res.text().catch(() => "");
    throw new Error(`Drive respondió ${res.status}: ${cuerpo.slice(0, 200)}`);
  }
  return res;
}

export async function abrirDrive(): Promise<Drive> {
  const raiz = process.env.GOOGLE_DRIVE_FOLDER_ID as string;
  const token = await tokenDeAcceso();
  // Una promesa por ruta: si dos archivos piden la misma carpeta a la vez, se crea una sola vez.
  const carpetas = new Map<string, Promise<string>>();

  async function buscarOCrear(nombre: string, padre: string): Promise<string> {
    const q = `name='${escapar(nombre)}' and '${padre}' in parents and mimeType='application/vnd.google-apps.folder' and trashed=false`;
    const encontrada = await pedir(
      token,
      `${API}/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=1&supportsAllDrives=true&includeItemsFromAllDrives=true`,
    ).then((r) => r.json() as Promise<{ files: { id: string }[] }>);
    if (encontrada.files[0]) return encontrada.files[0].id;
    const creada = await pedir(token, `${API}/files?fields=id&supportsAllDrives=true`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: nombre, mimeType: "application/vnd.google-apps.folder", parents: [padre] }),
    }).then((r) => r.json() as Promise<{ id: string }>);
    return creada.id;
  }

  return {
    carpeta(ruta) {
      let padre = Promise.resolve(raiz);
      let acumulada = "";
      for (const nombre of ruta) {
        acumulada += `/${nombre}`;
        const clave = acumulada;
        const anterior = padre;
        let promesa = carpetas.get(clave);
        if (!promesa) {
          promesa = anterior.then((id) => buscarOCrear(nombre, id));
          // Si falla, se olvida para que el siguiente intento no reutilice el error.
          promesa.catch(() => carpetas.delete(clave));
          carpetas.set(clave, promesa);
        }
        padre = promesa;
      }
      return padre;
    },

    async subir({ carpetaId, nombre, tipo, datos }) {
      const frontera = `sepa-${Math.random().toString(36).slice(2)}`;
      const meta = JSON.stringify({ name: nombre, parents: [carpetaId] });
      const cabeza = Buffer.from(
        `--${frontera}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${frontera}\r\nContent-Type: ${tipo}\r\n\r\n`,
      );
      const cola = Buffer.from(`\r\n--${frontera}--`);
      const cuerpo = Buffer.concat([cabeza, Buffer.from(datos), cola]);
      const subido = await pedir(token, `${SUBIDA}?uploadType=multipart&fields=id&supportsAllDrives=true`, {
        method: "POST",
        headers: { "Content-Type": `multipart/related; boundary=${frontera}` },
        body: cuerpo,
      }).then((r) => r.json() as Promise<{ id: string }>);
      return subido.id;
    },
  };
}
