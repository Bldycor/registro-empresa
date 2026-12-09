import { requireUser } from "@/lib/auth-guards";
import { FORMATOS } from "@/components/plantilla-enlace";

export const dynamic = "force-dynamic";

// Formatos oficiales para descargar, en un solo lugar y para todos los roles (8 dic 2026). Los
// enlaces de cada pantalla (Bitácoras, Evaluaciones) siguen ahí; esto los reúne.
export default async function FormatosPage() {
  const user = await requireUser();
  const esAprendiz = user.role === "APRENDIZ";

  return (
    <div className="flex flex-1 flex-col px-4 py-10 sm:px-8">
      <div className="mx-auto w-full max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-wide text-sena">Formatos</p>
        <h1 className="mb-2 text-2xl font-semibold text-zinc-900 dark:text-zinc-50">Formatos oficiales</h1>
        <p className="mb-8 text-base text-zinc-600 dark:text-zinc-300">
          {esAprendiz
            ? "Descarga aquí las plantillas que diligencias durante tu etapa productiva. Envíalas siempre firmadas y en PDF."
            : "Las plantillas que diligencian los aprendices durante la etapa productiva, para tenerlas a mano al orientarlos."}
        </p>

        <ul className="flex flex-col gap-4">
          {FORMATOS.map((f) => (
            <li
              key={f.href}
              className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="flex flex-col gap-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  {f.codigo} · {f.tipo}
                </p>
                <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">{f.nombre}</h2>
                <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                  {esAprendiz ? f.usoAprendiz : f.usoPersonal}
                </p>
              </div>
              <a
                href={f.href}
                download
                className="inline-flex shrink-0 items-center justify-center rounded-md bg-sena px-4 py-2 text-sm font-medium text-white hover:bg-sena-oscuro focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sena"
              >
                Descargar {f.tipo}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
