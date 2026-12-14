import Link from "next/link";
import { CampoFechaFiltro } from "@/components/campo-fecha-filtro";

// Piezas comunes de las pantallas de consulta (13 dic 2026, pedido del usuario: navegación y
// presentación más simples). Todas siguen el mismo orden: encabezado con el grupo del menú, el
// título igual al de la opción del menú y la acción de imprimir a la derecha; una barra de filtros
// compacta; un índice de secciones que queda fijo arriba al desplazarse; y las secciones, cada una
// con su ancla.

export const CAMPO_FILTRO =
  "w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";

export function EncabezadoConsulta({
  titulo,
  descripcion,
  acciones,
}: {
  titulo: string;
  descripcion: React.ReactNode;
  acciones?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="flex max-w-3xl flex-col gap-1">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-sena">Consultas</p>
        <h1 className="text-2xl font-semibold text-zinc-900 [text-wrap:balance] dark:text-zinc-50 sm:text-3xl">{titulo}</h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">{descripcion}</p>
      </div>
      {acciones && <div className="flex flex-wrap gap-2 print:hidden">{acciones}</div>}
    </header>
  );
}

// Los filtros en una sola franja: cada campo ocupa su columna y el botón queda al final de la fila.
export function BarraFiltros({
  children,
  boton,
  limpiarHref,
}: {
  children: React.ReactNode;
  boton: string;
  limpiarHref: string | null;
}) {
  return (
    <form
      method="get"
      className="grid grid-cols-1 items-end gap-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] print:hidden"
    >
      {children}
      <div className="flex items-center gap-3">
        <button type="submit" className="whitespace-nowrap rounded-md bg-sena px-4 py-1.5 text-sm font-medium text-white hover:bg-sena-oscuro">
          {boton}
        </button>
        {limpiarHref && (
          <Link href={limpiarHref} className="whitespace-nowrap text-sm text-zinc-600 underline dark:text-zinc-400">
            Quitar filtros
          </Link>
        )}
      </div>
    </form>
  );
}

export function CampoSelect({
  etiqueta,
  name,
  valor,
  todos,
  opciones,
}: {
  etiqueta: string;
  name: string;
  valor: string;
  todos: string;
  opciones: { valor: string; texto: string }[];
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-zinc-500 dark:text-zinc-400">
      {etiqueta}
      <select name={name} defaultValue={valor} className={CAMPO_FILTRO}>
        <option value="">{todos}</option>
        {opciones.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.texto}
          </option>
        ))}
      </select>
    </label>
  );
}

// «Inicio de EP» desde–hasta como un solo filtro: antes eran dos campos sueltos y el «hasta» caía
// solo en otra fila.
export function RangoInicioEP({ desde, hasta }: { desde: string; hasta: string }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-1 sm:col-span-2">
      <legend className="mb-1 text-xs text-zinc-500 dark:text-zinc-400">Inicio de la etapa productiva</legend>
      <div className="grid grid-cols-2 gap-2">
        <CampoFechaFiltro label="Desde" name="desde" inicial={desde} />
        <CampoFechaFiltro label="Hasta" name="hasta" inicial={hasta} />
      </div>
    </fieldset>
  );
}

// Índice de la pantalla: queda fijo arriba al desplazarse, así se salta de una sección a otra sin
// volver al principio.
export function IndiceSecciones({ secciones, etiqueta }: { secciones: [string, string][]; etiqueta: string }) {
  return (
    <nav
      aria-label={etiqueta}
      className="sticky top-0 z-20 -mx-1 flex gap-1 overflow-x-auto bg-[var(--background)]/95 px-1 py-2 text-sm backdrop-blur print:hidden"
    >
      {secciones.map(([id, texto]) => (
        <a
          key={id}
          href={`#${id}`}
          className="shrink-0 whitespace-nowrap rounded-full border border-zinc-200 bg-white px-3 py-1 text-zinc-700 hover:border-sena hover:text-azul dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-50"
        >
          {texto}
        </a>
      ))}
    </nav>
  );
}
