import { requireUser } from "@/lib/auth-guards";
import { estadoEntrenamiento } from "@/lib/entrenamiento-caso";
import {
  CUENTAS_ENTRENAMIENTO,
  FICHA_ENTRENAMIENTO,
  KIT_PRACTICA,
  RUTA_APRENDIZ_COMPLETO,
  RUTA_APRENDIZ_PRACTICA,
  RUTA_INSTRUCTOR,
  type PasoRuta,
} from "@/lib/entrenamiento";
import { RestaurarEntrenamiento } from "@/components/restaurar-entrenamiento";

export const dynamic = "force-dynamic";

// Entrenamiento (2 dic 2026): lo que Coordinación necesita para enseñar SEPA con el caso ficticio.
// Las cuentas, su ruta, los PDF de práctica y el botón que deja el caso como al principio.
const CUENTAS = [
  {
    rol: "Instructor",
    cuenta: CUENTAS_ENTRENAMIENTO.instructor,
    para: "Revisa, avala, convoca y valora a los dos aprendices de la ficha.",
    ruta: RUTA_INSTRUCTOR,
  },
  {
    rol: "Aprendiz · a mitad de camino",
    cuenta: CUENTAS_ENTRENAMIENTO.practica,
    para: "Practica lo que hace un aprendiz: entrega su bitácora 3 y su Momento 2.",
    ruta: RUTA_APRENDIZ_PRACTICA,
  },
  {
    rol: "Aprendiz · caso completo",
    cuenta: CUENTAS_ENTRENAMIENTO.completo,
    para: "Muestra una etapa productiva terminada, con las seis evidencias avaladas.",
    ruta: RUTA_APRENDIZ_COMPLETO,
  },
];

function Ruta({ pasos }: { pasos: PasoRuta[] }) {
  return (
    <ol className="flex flex-col gap-2">
      {pasos.map((p, i) => (
        <li key={p.titulo} className="flex gap-2 text-sm">
          <span aria-hidden className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-azul text-[11px] font-bold text-white">
            {i + 1}
          </span>
          <span>
            <span className="font-medium text-zinc-900 dark:text-zinc-100">{p.titulo}</span>
            <span className="text-zinc-500 dark:text-zinc-400"> · {p.donde}. </span>
            <span className="text-zinc-700 dark:text-zinc-300">{p.detalle}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export default async function EntrenamientoPage() {
  await requireUser(["COORDINADOR", "ADMIN"]);
  const estado = await estadoEntrenamiento();

  return (
    <div className="flex flex-1 flex-col px-4 py-8 sm:px-8">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">Entrenamiento</h1>
          <p className="mt-1 max-w-3xl text-sm text-zinc-600 dark:text-zinc-400">
            Un caso ficticio para enseñar SEPA sin tocar datos reales: la ficha {FICHA_ENTRENAMIENTO}, con un instructor y
            dos aprendices de Técnico en Asesoría Comercial, y sus formatos oficiales diligenciados en PDF. Quien se entrena
            entra con una de estas cuentas y sigue su ruta, que también ve arriba de cada pantalla.
          </p>
        </div>

        <section className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">1. Prepara el caso</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {estado.preparado
              ? `El caso está listo desde el ${estado.desde.toLocaleDateString("es-CO", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Bogota" })}, con ${estado.aprendices} aprendices. Antes de cada sesión, restáuralo: borra lo que hicieron quienes se entrenaron y deja todo como al principio.`
              : "Todavía no existe. Prepáralo una vez y restáuralo antes de cada sesión."}
          </p>
          <RestaurarEntrenamiento preparado={estado.preparado} />
        </section>

        <section className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">2. Entrega las cuentas</h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Se ingresa con la cédula, y la contraseña es la misma cédula. Si dos cuentas se usan en un mismo computador, cada una
            va en un navegador distinto o en una ventana privada: en un mismo navegador, la última que ingresa reemplaza a la otra.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                <tr>
                  <th className="py-2 pr-4 font-medium">Cuenta</th>
                  <th className="py-2 pr-4 font-medium">Nombre</th>
                  <th className="py-2 pr-4 font-medium">Usuario y contraseña</th>
                  <th className="py-2 font-medium">Para qué sirve</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {CUENTAS.map((c) => (
                  <tr key={c.cuenta.cedula}>
                    <td className="py-2 pr-4 font-medium text-zinc-900 dark:text-zinc-100">{c.rol}</td>
                    <td className="py-2 pr-4 text-zinc-700 dark:text-zinc-300">
                      {c.cuenta.nombres} {c.cuenta.apellidos}
                    </td>
                    <td className="py-2 pr-4 font-mono tabular-nums text-zinc-900 dark:text-zinc-100">{c.cuenta.cedula}</td>
                    <td className="py-2 text-zinc-700 dark:text-zinc-300">{c.para}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">3. Sigue la ruta de cada cuenta</h2>
          <div className="grid gap-4 lg:grid-cols-3">
            {CUENTAS.map((c) => (
              <article key={c.cuenta.cedula} className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-sena-oscuro dark:text-emerald-400">{c.rol}</p>
                  <p className="font-semibold text-zinc-900 dark:text-zinc-50">
                    {c.cuenta.nombres} {c.cuenta.apellidos}
                  </p>
                </div>
                <Ruta pasos={c.ruta} />
              </article>
            ))}
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            <span className="font-medium text-zinc-900 dark:text-zinc-100">PDF de práctica para el aprendiz a mitad de camino:</span>{" "}
            {KIT_PRACTICA.map((k, i) => (
              <span key={k.href}>
                {i > 0 && " · "}
                <a href={k.href} download className="font-medium text-azul underline dark:text-sky-300">
                  {k.nombre}
                </a>
              </span>
            ))}
            .
          </p>
        </section>

        <section className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white p-5 text-sm dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">Qué protege el caso</h2>
          <ul className="list-disc space-y-1 pl-5 text-zinc-700 dark:text-zinc-300">
            <li>No cuenta en el tablero de indicadores, Reportes, el Excel, Gestión de instructores ni Funciones en la empresa.</li>
            <li>No envía correos ni crea eventos de Google Calendar: sus direcciones son del dominio reservado @entrenamiento.invalid.</li>
            <li>No entra en los avisos de plazo, los recordatorios, el resumen semanal ni los avisos de rechazo.</li>
            <li>Sí aparece, marcada como ficha {FICHA_ENTRENAMIENTO}, en las listas de trabajo de Coordinación (Fichas, Aprendices). No la asignes a aprendices reales.</li>
            <li>Todos los datos y documentos son ficticios: cada PDF lleva la marca «EJEMPLO DIDÁCTICO — DATOS FICTICIOS».</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
