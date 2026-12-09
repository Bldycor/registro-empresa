import Link from "next/link";
import { requireUser } from "@/lib/auth-guards";
import {
  bandejaPorRevisar,
  DIAS_DEMORADO,
  DIAS_NUEVO,
  ETIQUETA_TIPO,
  TIPOS_POR_REVISAR,
  type ItemPorRevisar,
} from "@/lib/por-revisar";

export const dynamic = "force-dynamic";

function espera(dias: number) {
  if (dias === 0) return "Llegó hoy";
  return `Espera hace ${dias} día${dias === 1 ? "" : "s"} hábil${dias === 1 ? "" : "es"}`;
}

function Estado({ item }: { item: ItemPorRevisar }) {
  if (item.diasHabiles > DIAS_DEMORADO) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900 dark:bg-amber-900/50 dark:text-amber-100">
        <span aria-hidden>!</span> Más de {DIAS_DEMORADO} días hábiles
      </span>
    );
  }
  if (item.diasHabiles <= DIAS_NUEVO) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-900 dark:bg-sky-900/50 dark:text-sky-100">
        <span aria-hidden>●</span> Nuevo
      </span>
    );
  }
  return null;
}

// Bandeja «Por revisar» (8 dic 2026): todo lo que espera la revisión del instructor, de todas sus
// fichas, agrupado por ficha y con lo que más espera primero. Cada fila abre la pantalla de esa
// evidencia centrada en el aprendiz. Ver src/lib/por-revisar.ts.
export default async function PorRevisarPage() {
  const user = await requireUser(["INSTRUCTOR"]);
  const bandeja = await bandejaPorRevisar(user.id);

  return (
    <div className="flex flex-1 flex-col px-4 py-10 sm:px-8">
      <div className="mx-auto w-full max-w-4xl">
        <h1 className="mb-1 text-2xl font-semibold text-zinc-900 dark:text-zinc-50">Por revisar</h1>
        <p className="mb-6 text-sm text-zinc-500 dark:text-zinc-400">
          Lo que espera tu revisión en todas tus fichas, con lo que más espera primero. Los Momentos aparecen cuando
          la reunión ya pasó.
        </p>

        {bandeja.total === 0 ? (
          <p className="rounded-xl border border-zinc-200 bg-white p-6 text-sm text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
            Estás al día: no tienes evidencias ni reuniones esperando tu revisión.
          </p>
        ) : (
          <>
            <dl className="mb-6 grid grid-cols-3 gap-3">
              {[
                { t: "Por revisar", v: bandeja.total },
                { t: "Nuevos (hoy o ayer)", v: bandeja.nuevos },
                { t: `Más de ${DIAS_DEMORADO} días hábiles`, v: bandeja.demorados },
              ].map((k) => (
                <div
                  key={k.t}
                  className="rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <dt className="text-xs text-zinc-500 dark:text-zinc-400">{k.t}</dt>
                  <dd className="text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">{k.v}</dd>
                </div>
              ))}
            </dl>

            <div className="flex flex-col gap-5">
              {bandeja.fichas.map((f) => (
                <section
                  key={f.codigo}
                  aria-labelledby={`ficha-${f.codigo}`}
                  className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-zinc-100 px-5 py-3 dark:border-zinc-800">
                    <h2 id={`ficha-${f.codigo}`} className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                      Ficha {f.codigo}
                      {f.programa && (
                        <span className="ml-2 text-sm font-normal text-zinc-500 dark:text-zinc-400">{f.programa}</span>
                      )}
                    </h2>
                    <p className="text-sm tabular-nums text-zinc-600 dark:text-zinc-300">
                      {f.items.length} por revisar
                      {f.nuevos > 0 && ` · ${f.nuevos} nuevo${f.nuevos === 1 ? "" : "s"}`}
                    </p>
                    <ul className="flex w-full flex-wrap gap-1.5" aria-label="Por tipo">
                      {TIPOS_POR_REVISAR.filter((t) => f.porTipo[t]).map((t) => (
                        <li
                          key={t}
                          className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                        >
                          {ETIQUETA_TIPO[t]}: <span className="font-semibold tabular-nums">{f.porTipo[t]}</span>
                        </li>
                      ))}
                    </ul>
                  </header>
                  <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {f.items.map((i) => (
                      <li key={`${i.tipo}-${i.id}`}>
                        <Link
                          href={i.href}
                          className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 hover:bg-zinc-50 focus-visible:bg-zinc-50 focus-visible:outline-none dark:hover:bg-zinc-800/60 dark:focus-visible:bg-zinc-800/60"
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium text-zinc-900 dark:text-zinc-100">
                              {i.aprendiz.nombre}
                            </span>
                            <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                              {i.etiqueta} · {espera(i.diasHabiles)}
                            </span>
                          </span>
                          <Estado item={i} />
                          <span className="text-sm font-medium text-emerald-700 dark:text-emerald-500">Revisar →</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
