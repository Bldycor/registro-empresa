import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth-guards";
import { cargarEvidenciaPdf } from "@/lib/anotaciones-pdf";
import { EvidenciaSchema, permisosAnotacion } from "@/lib/anotaciones-pdf-reglas";
import { esPdf } from "@/lib/leer-pdf";
import { cuerpoEnTrozos } from "@/lib/respuesta-en-trozos";

export const dynamic = "force-dynamic";

// El PDF vigente de una evidencia, para dibujarlo en el visor de anotaciones. Pasa por SEPA (y no se
// pide directo al almacenamiento) para comprobar quién lo pide y no depender de los permisos entre
// dominios del navegador. No se guarda ni se modifica.
export async function GET(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const { searchParams } = new URL(request.url);
  const parsed = EvidenciaSchema.safeParse({ tipo: searchParams.get("tipo"), id: searchParams.get("id") });
  if (!parsed.success) return NextResponse.json({ error: "Evidencia inválida." }, { status: 400 });

  const evidencia = await cargarEvidenciaPdf(parsed.data.tipo, parsed.data.id);
  if (!evidencia?.archivoUrl) return NextResponse.json({ error: "La evidencia no tiene archivo." }, { status: 404 });
  if (!permisosAnotacion(user, parsed.data.tipo, evidencia).ver) {
    return NextResponse.json({ error: "No puedes ver esta evidencia." }, { status: 403 });
  }

  let datos: ArrayBuffer;
  try {
    const res = await fetch(evidencia.archivoUrl, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`El almacenamiento respondió ${res.status}`);
    datos = await res.arrayBuffer();
  } catch (error) {
    console.error("[anotaciones/pdf] No se pudo descargar el archivo:", error);
    return NextResponse.json({ error: "No se pudo abrir el archivo. Inténtalo de nuevo." }, { status: 502 });
  }
  if (!esPdf(datos)) {
    return NextResponse.json({ error: "El archivo no es un PDF: no se puede anotar." }, { status: 415 });
  }
  return new NextResponse(cuerpoEnTrozos(datos), {
    headers: { "Content-Type": "application/pdf", "Cache-Control": "private, no-store" },
  });
}
