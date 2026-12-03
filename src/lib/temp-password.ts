import bcrypt from "bcryptjs";

// Contraseña temporal para una cuenta creada por otro rol (el ADMIN crea Coordinadores, el
// Coordinador crea Instructores — ninguno de los dos se autoregistra ni elige su propia
// contraseña). Se usa la cédula como contraseña inicial: fácil de comunicar y de recordar en el
// primer ingreso. El correo de bienvenida ya recuerda cambiarla después de entrar.
export function generarPasswordTemporal(cedula: string): string {
  return cedula;
}

// Al corregir la cédula de una cuenta (decisión de Coordinación, 3 dic 2026), la contraseña pasa a
// ser la nueva cédula: se ingresa con cédula y contraseña iguales, como al crear la cuenta. Sin
// esto, la persona quedaba con la cédula nueva y la contraseña vieja y no podía entrar. También
// levanta un bloqueo por intentos fallidos. Devuelve los campos que se suman al `data` del update,
// o nada si la cédula no cambió.
export async function claveSiCambiaCedula(
  cedulaActual: string,
  cedulaNueva: string | undefined,
): Promise<{ passwordHash: string; intentosFallidos: number; bloqueadoHasta: null } | Record<string, never>> {
  if (cedulaNueva === undefined || cedulaNueva === cedulaActual) return {};
  return {
    passwordHash: await bcrypt.hash(generarPasswordTemporal(cedulaNueva), 10),
    intentosFallidos: 0,
    bloqueadoHasta: null,
  };
}
