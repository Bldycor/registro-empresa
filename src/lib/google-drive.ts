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

// Un error de Drive ya clasificado. Los de configuración (`fatal`) se repiten igual en todos los
// archivos —la API apagada, la autorización revocada, la carpeta que no existe—: la copia se detiene en
// el primero y la pantalla muestra un solo mensaje con qué hacer, en vez de uno por archivo.
export type TipoErrorDrive =
  | "SIN_AUTORIZACION"
  | "API_DESHABILITADA"
  | "CARPETA_NO_EXISTE"
  | "SIN_PERMISO"
  | "DRIVE_LLENO"
  | "LIMITE"
  | "ARCHIVO";

const CONECTAR = { enlace: "/api/google/auth?para=drive", enlaceTexto: "Volver a conectar Google Drive" };

export class ErrorDrive extends Error {
  readonly fatal: boolean;
  constructor(
    readonly tipo: TipoErrorDrive,
    mensaje: string,
    readonly accion = "",
    readonly enlace?: { enlace: string; enlaceTexto: string },
  ) {
    super(mensaje);
    this.fatal = tipo !== "ARCHIVO";
  }
}

const errorCarpeta = () =>
  new ErrorDrive(
    "CARPETA_NO_EXISTE",
    "La carpeta de destino no existe o la cuenta conectada no puede verla.",
    "Revisa GOOGLE_DRIVE_FOLDER_ID en Vercel: debe ser lo que sigue a /folders/ en la dirección de una carpeta de la cuenta conectada.",
  );

const errorSinPermiso = () =>
  new ErrorDrive(
    "SIN_PERMISO",
    "La cuenta conectada no puede escribir en la carpeta de destino.",
    "Usa una carpeta de esa misma cuenta, o dale permiso de edición sobre ella, y vuelve a conectar Google Drive.",
    CONECTAR,
  );

// Lee la respuesta de error de Google (`{ error: { message, errors[].reason, details[].reason } }`).
export function clasificarErrorDrive(status: number, cuerpo: string): ErrorDrive {
  let mensaje = "";
  const razones = new Set<string>();
  let activacion: string | undefined;
  try {
    const e = (JSON.parse(cuerpo) as { error?: Record<string, unknown> }).error ?? {};
    mensaje = typeof e.message === "string" ? e.message : "";
    for (const x of [...((e.errors as { reason?: string }[]) ?? []), ...((e.details as { reason?: string }[]) ?? [])]) {
      if (x.reason) razones.add(x.reason);
    }
    activacion = ((e.details as { metadata?: { activationUrl?: string } }[]) ?? []).find((d) => d.metadata?.activationUrl)
      ?.metadata?.activationUrl;
  } catch {
    mensaje = cuerpo.slice(0, 200);
  }
  const es = (...r: string[]) => r.some((x) => razones.has(x));

  if (status === 401) {
    return new ErrorDrive(
      "SIN_AUTORIZACION",
      "Google Drive ya no acepta la autorización de SEPA (se revocó o caducó).",
      "Vuelve a conectar la cuenta, copia el token nuevo en GOOGLE_DRIVE_REFRESH_TOKEN en Vercel y vuelve a desplegar.",
      CONECTAR,
    );
  }
  if (es("accessNotConfigured", "SERVICE_DISABLED") || /has not been used in project|is disabled/i.test(mensaje)) {
    const proyecto = mensaje.match(/project (\d+)/)?.[1];
    const enlace =
      activacion ??
      `https://console.developers.google.com/apis/api/drive.googleapis.com/overview${proyecto ? `?project=${proyecto}` : ""}`;
    return new ErrorDrive(
      "API_DESHABILITADA",
      `La API de Google Drive está apagada en el proyecto de Google Cloud de SEPA${proyecto ? ` (${proyecto})` : ""}.`,
      "Habilítala y vuelve a intentar en unos minutos: Google tarda un poco en aplicarlo.",
      { enlace, enlaceTexto: "Habilitar la API de Google Drive" },
    );
  }
  if (es("storageQuotaExceeded")) {
    return new ErrorDrive(
      "DRIVE_LLENO",
      "El almacenamiento de la cuenta de Google está lleno.",
      "Libera espacio o amplía el plan de esa cuenta y vuelve a intentar.",
    );
  }
  if (status === 429 || es("rateLimitExceeded", "userRateLimitExceeded", "RATE_LIMIT_EXCEEDED")) {
    return new ErrorDrive(
      "LIMITE",
      "Google pidió esperar: se alcanzó el límite de uso de la API de Drive.",
      "Vuelve a intentar en unos minutos; lo ya copiado no se pierde.",
    );
  }
  if (status === 403 && es("insufficientPermissions", "insufficientFilePermissions", "forbidden", "ACCESS_TOKEN_SCOPE_INSUFFICIENT")) {
    return errorSinPermiso();
  }
  return new ErrorDrive("ARCHIVO", `Drive respondió ${status}${mensaje ? `: ${mensaje.slice(0, 160)}` : "."}`);
}

export type Drive = {
  // Devuelve el id de la carpeta (la crea si no existe) siguiendo la ruta desde la carpeta de respaldo.
  carpeta(ruta: string[]): Promise<string>;
  subir(p: { carpetaId: string; nombre: string; tipo: string; datos: Uint8Array }): Promise<string>;
};

async function tokenDeAcceso(): Promise<string> {
  const cliente = getOAuthClient();
  cliente.setCredentials({ refresh_token: process.env.GOOGLE_DRIVE_REFRESH_TOKEN });
  try {
    const { token } = await cliente.getAccessToken();
    if (token) return token;
  } catch {
    // invalid_grant y similares: el token se revocó, caducó o es de otro cliente.
  }
  return Promise.reject(clasificarErrorDrive(401, ""));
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
  if (!res.ok) throw clasificarErrorDrive(res.status, await res.text().catch(() => ""));
  return res;
}

export async function abrirDrive(): Promise<Drive> {
  const raiz = process.env.GOOGLE_DRIVE_FOLDER_ID as string;
  const token = await tokenDeAcceso();

  // Antes de copiar nada se comprueba la carpeta de destino: si la API está apagada, la autorización ya
  // no sirve o la carpeta no existe, se sabe aquí, con un solo error, sin descargar ningún archivo.
  const destino = await pedir(
    token,
    `${API}/files/${encodeURIComponent(raiz)}?fields=mimeType,capabilities(canAddChildren)&supportsAllDrives=true`,
  )
    .then((r) => r.json() as Promise<{ mimeType?: string; capabilities?: { canAddChildren?: boolean } }>)
    .catch((e) => Promise.reject(e instanceof ErrorDrive && e.tipo === "ARCHIVO" ? errorCarpeta() : e));
  if (destino.mimeType !== "application/vnd.google-apps.folder") throw errorCarpeta();
  if (destino.capabilities?.canAddChildren === false) throw errorSinPermiso();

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
        let promesa = carpetas.get(clave);
        if (!promesa) {
          promesa = padre.then((id) => buscarOCrear(nombre, id));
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
      const cuerpo = Buffer.concat([cabeza, datos, cola]);
      const subido = await pedir(token, `${SUBIDA}?uploadType=multipart&fields=id&supportsAllDrives=true`, {
        method: "POST",
        headers: { "Content-Type": `multipart/related; boundary=${frontera}` },
        body: cuerpo,
      }).then((r) => r.json() as Promise<{ id: string }>);
      return subido.id;
    },
  };
}
