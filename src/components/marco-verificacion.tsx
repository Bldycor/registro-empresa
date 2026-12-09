import Link from "next/link";
import { textoConstancia, type VerificacionPublica } from "@/lib/firma-aval-texto";
import { NOMBRE_MOMENTO } from "@/lib/momentos";

// Marco de la página pública de verificación (9 dic 2026): la marca de SEPA y nada del panel,
// porque la abre gente que no tiene cuenta.
export function MarcoVerificacion({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-1 justify-center bg-zinc-50 p-4 dark:bg-zinc-950 sm:p-8">
      <main className="w-full max-w-2xl">
        <header className="mb-6 flex items-center gap-3">
          <span aria-hidden className="grid h-10 w-10 place-items-center rounded-xl bg-azul text-sm font-bold text-white">
            SP
          </span>
          <div className="leading-tight">
            <p className="font-semibold text-zinc-900 dark:text-zinc-50">SEPA · Verificar firma electrónica</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">SENA · Seguimiento de Etapa Productiva</p>
          </div>
        </header>
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-6">
          {children}
        </div>
        <p className="mt-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
          ¿Tienes cuenta en SEPA? <Link href="/login" className="underline">Ingresa</Link>
        </p>
      </main>
    </div>
  );
}

export function FormularioCodigo({ codigo = "" }: { codigo?: string }) {
  return (
    <form action="/verificar" method="get" className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-sm text-zinc-700 dark:text-zinc-300">
        Código de verificación
        <input
          name="codigo"
          defaultValue={codigo}
          required
          placeholder="XXXX-XXXX-XXXX"
          autoComplete="off"
          className="w-56 rounded-md border border-zinc-300 px-3 py-2 font-mono text-sm uppercase tracking-wider outline-none focus:border-sena dark:border-zinc-700 dark:bg-zinc-950"
        />
      </label>
      <button type="submit" className="rounded-md bg-sena px-4 py-2 text-sm font-medium text-white hover:bg-sena-oscuro">
        Verificar
      </button>
    </form>
  );
}

// Resultado de un código: los datos mínimos que decidió el usuario (del aprendiz, sus iniciales).
export function ResultadoFirma({ firma }: { firma: VerificacionPublica }) {
  const filas: [string, string][] = [
    ["Documento", `Formato GFPI-F-023 · ${NOMBRE_MOMENTO[firma.momento as 1 | 2 | 3] ?? `Momento ${firma.momento}`}`],
    ["Aprendiz", firma.ficha ? `${firma.aprendizIniciales} · Ficha ${firma.ficha}` : firma.aprendizIniciales],
    ["Firmado por", `${firma.firmante} · Instructor de seguimiento`],
  ];
  return (
    <div>
      <p className="flex items-center gap-2 text-lg font-semibold text-azul dark:text-emerald-400">
        <span aria-hidden className="grid h-7 w-7 place-items-center rounded-full bg-sena text-sm text-white">✓</span>
        Firma electrónica válida
      </p>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{textoConstancia({ ...firma, conHuella: true })}</p>
      <dl className="mt-4 divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
        {filas.map(([etiqueta, valor]) => (
          <div key={etiqueta} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:gap-4">
            <dt className="text-xs uppercase tracking-wide text-zinc-500 sm:w-32 dark:text-zinc-400">{etiqueta}</dt>
            <dd className="text-zinc-900 dark:text-zinc-100">{valor}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
        Por protección de datos (Ley 1581 de 2012), aquí solo se muestra lo necesario para comprobar el documento.
      </p>
    </div>
  );
}
