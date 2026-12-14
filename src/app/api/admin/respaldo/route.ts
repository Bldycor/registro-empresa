import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth-guards";
import { registrarAuditoria } from "@/lib/auditoria";
import { abrirDrive, driveConfigurado, ErrorDrive } from "@/lib/google-drive";
import { estadoRespaldo, respaldarTanda } from "@/lib/respaldo-drive";

export const dynamic = "force-dynamic";
// Cada tanda copia durante unos 50 s; el administrador la repite desde la pantalla hasta terminar.
export const maxDuration = 120;

const TANDA_MS = 50_000;

// Copia de seguridad a Google Drive (13 dic 2026): solo el administrador.
export async function GET() {
  const { user, response } = await requireApiUser(["ADMIN"]);
  if (!user) return response;

  const configurado = driveConfigurado();
  const conexion = {
    configurado,
    faltaCuenta: !process.env.GOOGLE_DRIVE_REFRESH_TOKEN,
    faltaCarpeta: !process.env.GOOGLE_DRIVE_FOLDER_ID,
  };
  // Sin conexión la pantalla solo muestra los pasos: no hace falta contar los archivos.
  if (!configurado) return NextResponse.json(conexion);
  return NextResponse.json({ ...conexion, ...(await estadoRespaldo()) });
}

export async function POST() {
  const { user, response } = await requireApiUser(["ADMIN"]);
  if (!user) return response;

  if (!driveConfigurado()) {
    return NextResponse.json({ error: "Google Drive todavía no está conectado." }, { status: 409 });
  }

  let resultado;
  try {
    resultado = await respaldarTanda(await abrirDrive(), TANDA_MS);
  } catch (error) {
    console.error("[respaldo] La tanda falló:", error);
    // Un error de configuración (API apagada, autorización revocada, carpeta inexistente…): un solo
    // mensaje con qué hacer, y el enlace para arreglarlo cuando lo hay.
    if (error instanceof ErrorDrive) {
      return NextResponse.json(
        { error: error.message, tipo: error.tipo, accion: error.accion, ...error.enlace },
        { status: error.tipo === "LIMITE" ? 503 : 409 },
      );
    }
    return NextResponse.json(
      { error: "No se pudo conectar con Google Drive. Revisa que la cuenta siga autorizada y vuelve a intentar." },
      { status: 502 },
    );
  }

  await registrarAuditoria({
    accion: "RESPALDO_DRIVE_TANDA",
    entidad: "Respaldo",
    entidadId: user.id,
    detalle: { copiados: resultado.copiados, pendientes: resultado.pendientes, conError: resultado.errores.length },
  });

  return NextResponse.json(resultado);
}
