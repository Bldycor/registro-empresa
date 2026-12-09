import { NextResponse } from "next/server";
import { verificacionPublica } from "@/lib/firma-aval";
import { HUELLA_VALIDA, normalizarCodigo } from "@/lib/firma-aval-texto";

// Verificación pública de la firma electrónica de aval (9 dic 2026). Sin sesión, a propósito: la
// usa quien tiene el documento en la mano (la empresa, un auditor). Solo recibe un código o la
// huella SHA-256 que el navegador calculó del archivo —el PDF nunca se sube— y responde lo mínimo
// (ver `verificacionPublica`).
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const huella = (params.get("huella") ?? "").trim().toLowerCase();
  const codigo = normalizarCodigo(params.get("codigo") ?? "");

  if (huella) {
    if (!HUELLA_VALIDA.test(huella)) return NextResponse.json({ error: "Huella no válida." }, { status: 400 });
    const firma = await verificacionPublica({ huella });
    return firma
      ? NextResponse.json({ firma })
      : NextResponse.json({ error: "Ese archivo no coincide con ningún documento firmado en SEPA." }, { status: 404 });
  }
  if (!codigo) return NextResponse.json({ error: "Escribe el código de verificación (XXXX-XXXX-XXXX)." }, { status: 400 });
  const firma = await verificacionPublica({ codigo });
  return firma
    ? NextResponse.json({ firma })
    : NextResponse.json({ error: "No existe una firma con ese código." }, { status: 404 });
}
