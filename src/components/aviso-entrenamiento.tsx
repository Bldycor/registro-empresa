import Link from "next/link";
import { KIT_PRACTICA, CUENTAS_ENTRENAMIENTO, rutaDe } from "@/lib/entrenamiento";

// Franja que ve quien entra con una cuenta de entrenamiento (2 dic 2026): le recuerda que los
// datos son ficticios y le muestra su ruta paso a paso, plegada para no estorbar.
export function AvisoEntrenamiento({ cedula }: { cedula: string }) {
  const ruta = rutaDe(cedula);
  if (!ruta) return null;
  const conKit = cedula === CUENTAS_ENTRENAMIENTO.practica.cedula;

  return (
    <details className="group border-b border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100 print:hidden">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm sm:px-6">
        <span aria-hidden>🎓</span>
        <span className="font-semibold">Cuenta de entrenamiento</span>
        <span className="text-amber-900/80 dark:text-amber-200/80">
          {ruta.cuenta} · datos ficticios: no salen correos ni cuentan en los reportes.
        </span>
        <span className="ml-auto font-medium underline group-open:hidden">Ver la ruta ({ruta.pasos.length} pasos)</span>
        <span className="ml-auto hidden font-medium underline group-open:inline">Ocultar la ruta</span>
      </summary>
      <div className="flex flex-col gap-3 px-4 pb-4 sm:px-6">
        <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {ruta.pasos.map((p, i) => (
            <li key={p.titulo} className="flex gap-3 rounded-lg border border-amber-200 bg-white p-3 dark:border-amber-900 dark:bg-zinc-900">
              <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-amber-500 text-xs font-bold text-white">
                {i + 1}
              </span>
              <div className="min-w-0 text-sm">
                <Link href={p.href} className="font-semibold text-zinc-900 underline-offset-2 hover:underline dark:text-zinc-50">
                  {p.titulo}
                </Link>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">{p.donde}</p>
                <p className="mt-1 text-zinc-700 dark:text-zinc-300">{p.detalle}</p>
              </div>
            </li>
          ))}
        </ol>
        {conKit && (
          <p className="text-sm">
            <span className="font-semibold">PDF para practicar:</span>{" "}
            {KIT_PRACTICA.map((k, i) => (
              <span key={k.href}>
                {i > 0 && " · "}
                <a href={k.href} download className="font-medium underline">
                  {k.nombre}
                </a>
              </span>
            ))}
            . Descárgalos y adjúntalos donde dice la ruta.
          </p>
        )}
      </div>
    </details>
  );
}
