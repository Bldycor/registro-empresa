import { COLUMNAS_LISTADO } from "@/lib/excel-columnas";
import type { FiltrosReporte } from "@/lib/reportes";

// «Elegir columnas» del Excel de Reportes (8 dic 2026): un formulario GET a la misma ruta del
// Excel con los filtros aplicados y una casilla por columna de la hoja «Aprendices». No necesita
// JavaScript: el navegador arma la URL (`?ficha=…&col=aprendiz&col=ficha…`) y descarga el archivo.
// Las demás hojas salen completas.
export function SelectorColumnasExcel({ filtros }: { filtros: FiltrosReporte }) {
  return (
    <details className="group relative print:hidden">
      <summary className="cursor-pointer list-none rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800 [&::-webkit-details-marker]:hidden">
        Elegir columnas
      </summary>
      <form
        method="get"
        action="/api/reportes/excel"
        className="absolute left-0 z-20 mt-2 flex w-[min(36rem,90vw)] flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
      >
        {Object.entries(filtros).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
        <fieldset>
          <legend className="mb-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Columnas de la hoja «Aprendices»
          </legend>
          <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">
            Desmarca las que no necesites. Las demás hojas salen completas y con los mismos filtros.
          </p>
          <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
            {COLUMNAS_LISTADO.map((c) => (
              <label key={c.clave} className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
                <input type="checkbox" name="col" value={c.clave} defaultChecked className="accent-sena" />
                {c.titulo}
              </label>
            ))}
          </div>
        </fieldset>
        <button
          type="submit"
          className="self-end rounded-md bg-sena px-4 py-2 text-sm font-medium text-white hover:bg-sena-oscuro"
        >
          Descargar Excel con estas columnas
        </button>
      </form>
    </details>
  );
}
