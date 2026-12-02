import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth-guards";
import { restaurarEntrenamiento } from "@/lib/entrenamiento-caso";

// Prepara o restaura el caso de entrenamiento (2 dic 2026; src/lib/entrenamiento-caso.ts). Solo
// toca las cuentas 99000001xx, la ficha 9999900 y su empresa ficticia.
export const maxDuration = 60;

export async function POST(request: Request) {
  const { user, response } = await requireApiUser(["COORDINADOR", "ADMIN"]);
  if (!user) return response;
  try {
    const resultado = await restaurarEntrenamiento(new URL(request.url).origin);
    return NextResponse.json(resultado);
  } catch (e) {
    console.error("[entrenamiento] No se pudo restaurar el caso:", e);
    return NextResponse.json({ error: "No se pudo preparar el caso de entrenamiento. Vuelve a intentarlo." }, { status: 500 });
  }
}
