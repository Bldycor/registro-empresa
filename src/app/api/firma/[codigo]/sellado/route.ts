import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth-guards";
import { copiaSellada } from "@/lib/firma-aval";
import { normalizarCodigo } from "@/lib/firma-aval-texto";
import { cuerpoEnTrozos } from "@/lib/respuesta-en-trozos";

// Copia sellada del formato firmado (9 dic 2026): el PDF original con la constancia de la firma
// electrónica en una hoja final y el código al pie de cada página. La descargan quienes ven el
// expediente: el instructor, Coordinación, Coordinación de Formación, el admin y el propio aprendiz.
export async function GET(request: Request, { params }: { params: Promise<{ codigo: string }> }) {
  const { user, response } = await requireApiUser([
    "APRENDIZ",
    "INSTRUCTOR",
    "COORDINADOR",
    "COORDINADOR_FORMACION",
    "ADMIN",
  ]);
  if (!user) return response;

  const codigo = normalizarCodigo((await params).codigo);
  if (!codigo) return NextResponse.json({ error: "Código de verificación no válido." }, { status: 400 });

  const resultado = await copiaSellada(codigo, new URL(request.url).origin);
  if (!resultado.ok) return NextResponse.json({ error: resultado.error }, { status: resultado.status });
  // El aprendiz solo descarga la suya.
  if (user.role === "APRENDIZ" && resultado.aprendizId !== user.id) {
    return NextResponse.json({ error: "No existe una firma con ese código." }, { status: 404 });
  }

  return new NextResponse(cuerpoEnTrozos(resultado.bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${resultado.nombre}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
