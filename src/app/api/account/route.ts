import { requireApiUser } from "@/lib/auth-guards";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { PersonalUpdateSchema } from "@/lib/validations";
import { esCorreoEntrenamiento } from "@/lib/entrenamiento";

export async function GET() {
  const { user: sesion, response } = await requireApiUser();
  if (!sesion) return response;

  const user = await prisma.user.findUnique({
    where: { id: sesion.id },
    select: {
      nombres: true,
      apellidos: true,
      cedula: true,
      ficha: { select: { codigo: true } },
      email: true,
      celular: true,
      direccionResidencia: true,
      departamento: true,
      ciudad: true,
    },
  });

  return NextResponse.json({ user });
}

export async function PATCH(request: Request) {
  const { user: sesion, response } = await requireApiUser();
  if (!sesion) return response;

  const body = await request.json();
  const parsed = PersonalUpdateSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten().fieldErrors },
      { status: 400 }
    );
  }

  const { email, celular, direccionResidencia, departamento, ciudad, correoCalendario } = parsed.data;

  // Una cuenta de entrenamiento conserva su correo reservado: así ningún correo real le llega.
  const actual = await prisma.user.findUnique({ where: { id: sesion.id }, select: { email: true, role: true } });
  const esEntrenamiento = esCorreoEntrenamiento(actual?.email);
  if (esEntrenamiento && !esCorreoEntrenamiento(email)) {
    return NextResponse.json(
      { error: { email: ["Esta es una cuenta de entrenamiento: su correo no se puede cambiar."] } },
      { status: 400 }
    );
  }

  // Segundo correo para el calendario: solo instructores (7 dic 2026). Si no viene en la petición,
  // se deja como estaba.
  let calendario: { correoCalendario: string | null } | Record<string, never> = {};
  if (actual?.role === "INSTRUCTOR" && correoCalendario !== undefined) {
    if (correoCalendario && esEntrenamiento) {
      return NextResponse.json(
        { error: { correoCalendario: ["Esta es una cuenta de entrenamiento: no lleva un segundo correo."] } },
        { status: 400 }
      );
    }
    if (correoCalendario && correoCalendario.toLowerCase() === email.toLowerCase()) {
      return NextResponse.json(
        { error: { correoCalendario: ["Es el mismo correo principal. Escribe el otro o déjalo vacío."] } },
        { status: 400 }
      );
    }
    calendario = { correoCalendario };
  }

  const existingEmail = await prisma.user.findUnique({ where: { email } });
  if (existingEmail && existingEmail.id !== sesion.id) {
    return NextResponse.json(
      { error: { email: ["Ya existe una cuenta con este correo."] } },
      { status: 409 }
    );
  }

  const user = await prisma.user.update({
    where: { id: sesion.id },
    data: { email, celular, direccionResidencia, departamento, ciudad, ...calendario },
    select: {
      nombres: true,
      apellidos: true,
      cedula: true,
      ficha: { select: { codigo: true } },
      email: true,
      celular: true,
      direccionResidencia: true,
      departamento: true,
      ciudad: true,
    },
  });

  return NextResponse.json({ user });
}
