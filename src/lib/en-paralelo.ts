// Recorre `items` con hasta `limite` tareas a la vez: cada trabajador toma el siguiente en cuanto termina
// el suyo, así uno lento no deja quietos a los demás. `seguir` se consulta antes de tomar cada uno
// (para cortar por tiempo o por un error que detiene todo).
export async function enParalelo<T>(
  items: readonly T[],
  limite: number,
  tarea: (item: T) => Promise<void>,
  seguir: () => boolean = () => true,
): Promise<void> {
  let siguiente = 0;
  async function trabajador() {
    while (siguiente < items.length && seguir()) await tarea(items[siguiente++]);
  }
  await Promise.all(Array.from({ length: Math.min(limite, items.length) }, trabajador));
}
