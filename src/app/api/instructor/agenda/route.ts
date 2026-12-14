import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth-guards";
import { MAXIMO_DIAS_AGENDA, agendaDelInstructor } from "@/lib/agenda-instructor";
import { diasCalendarioEntre } from "@/lib/plazos-institucionales";

export const dynamic = "force-dynamic";

// Agenda del instructor entre dos fechas (máximo ~2 meses): lo que SEPA sabe de su tiempo ocupado.
export async function GET(request: Request) {
  const { user, response } = await requireApiUser(["INSTRUCTOR"]);
  if (!user) return response;

  const { searchParams } = new URL(request.url);
  const desde = searchParams.get("desde") ?? "";
  const hasta = searchParams.get("hasta") ?? "";
  const formato = /^\d{4}-\d{2}-\d{2}$/;
  if (!formato.test(desde) || !formato.test(hasta)) {
    return NextResponse.json({ error: "Fechas inválidas." }, { status: 400 });
  }
  const d = new Date(`${desde}T00:00:00.000Z`);
  const h = new Date(`${hasta}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || Number.isNaN(h.getTime()) || h < d) {
    return NextResponse.json({ error: "Fechas inválidas." }, { status: 400 });
  }
  if (diasCalendarioEntre(d, h) > MAXIMO_DIAS_AGENDA) {
    return NextResponse.json({ error: `El rango no puede pasar de ${MAXIMO_DIAS_AGENDA} días.` }, { status: 400 });
  }

  return NextResponse.json({ eventos: await agendaDelInstructor(user.id, d, h) });
}
