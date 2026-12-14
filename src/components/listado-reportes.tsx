"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

// Listado de aprendices y lista «Necesitan atención» de Reportes (13 dic 2026). Antes el servidor
// pintaba todas las filas: con 4.000 aprendices la página pesaba 33 MB (la tabla iba dos veces, como
// HTML y como datos de React, por estar dentro del buscador) y tardaba 8,5 s. Ahora llegan solo los
// datos, ya formateados en el servidor, y se dibujan de a 100; el buscador y los filtros de situación
// siguen buscando entre todos. «Mostrar todos» deja la lista entera, para imprimirla.

export type FilaListado = {
  id: string;
  nombre: string;
  grupo: string;
  buscar: string;
  documento: string;
  ficha: string | null;
  empresa: string | null;
  sede: string | null;
  nit: string | null;
  instructor: string | null;
  estado: string;
  inicioEP: string;
  finEP: string;
  bitacorasAprobadas: number;
  totalBitacoras: number;
  novedades: number;
  novedadesFueraDePlazo: number;
  novedadesSinAnotar: number;
  planesMejoramiento: number;
  planesAbiertos: number;
  planesNoCumplidos: number;
  advertenciaPlazo: string | null;
  momento1: string;
  momento2: string;
  momento3: string;
  certificacion: string;
};

export type FilaEnRiesgo = {
  id: string;
  nombre: string;
  ficha: string | null;
  instructor: string | null;
  atrasadas: string[];
  causaDesercion: string | null;
};

export type Situacion = { valor: string; etiqueta: string; clase: string };

const POR_TANDA = 100;

const th =
  "border-b border-zinc-200 px-2 py-1.5 text-left text-xs font-medium uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:text-zinc-400";
const td = "border-b border-zinc-100 px-2 py-1.5 align-top text-sm text-zinc-800 dark:border-zinc-800 dark:text-zinc-200";

const sinTildes = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();

function Tabla({ encabezados, children }: { encabezados: string[]; children: React.ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse tabular-nums">
        <thead>
          <tr>
            {encabezados.map((e) => (
              <th key={e} className={th}>
                {e}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

// Pie de una lista por tandas: cuántas se ven y los botones para ver más.
function MasFilas({
  visibles,
  total,
  onMas,
  onTodas,
}: {
  visibles: number;
  total: number;
  onMas: () => void;
  onTodas: () => void;
}) {
  if (visibles >= total) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400 print:hidden">
      <span>
        Se muestran {visibles} de {total}.
      </span>
      <button type="button" onClick={onMas} className="font-medium text-zinc-700 underline hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100">
        Mostrar {Math.min(POR_TANDA, total - visibles)} más
      </button>
      <button type="button" onClick={onTodas} className="font-medium text-zinc-700 underline hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100">
        Mostrar todos (para imprimir la lista completa)
      </button>
    </div>
  );
}

export function ListadoAprendices({ filas, situaciones }: { filas: FilaListado[]; situaciones: Situacion[] }) {
  const [texto, setTexto] = useState("");
  const [grupo, setGrupo] = useState("");
  const [limite, setLimite] = useState(POR_TANDA);

  const porValor = useMemo(() => new Map(situaciones.map((s) => [s.valor, s])), [situaciones]);
  const conteo = useMemo(() => {
    const c = new Map<string, number>();
    for (const f of filas) c.set(f.grupo, (c.get(f.grupo) ?? 0) + 1);
    return c;
  }, [filas]);
  const buscado = sinTildes(texto);
  const filtradas = useMemo(
    () => filas.filter((f) => (!buscado || f.buscar.includes(buscado)) && (!grupo || f.grupo === grupo)),
    [filas, buscado, grupo],
  );
  const filtrando = Boolean(buscado || grupo);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <input
          type="search"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setLimite(POR_TANDA);
          }}
          placeholder="Buscar por nombre, documento, ficha, empresa o instructor"
          aria-label="Buscar en el listado"
          className="w-full max-w-md rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950"
        />
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filtrar por situación">
          {[{ valor: "", etiqueta: "Todos", cantidad: -1 }, ...situaciones.map((s) => ({ ...s, cantidad: conteo.get(s.valor) ?? 0 })).filter((s) => s.cantidad > 0)].map(
            (g) => (
              <button
                key={g.valor}
                type="button"
                aria-pressed={grupo === g.valor}
                onClick={() => {
                  setGrupo(g.valor);
                  setLimite(POR_TANDA);
                }}
                className={`rounded-full border px-3 py-0.5 text-xs ${
                  grupo === g.valor
                    ? "border-azul bg-azul text-white"
                    : "border-zinc-300 bg-white text-zinc-700 hover:border-azul dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                }`}
              >
                {g.etiqueta}
                {g.cantidad >= 0 && ` · ${g.cantidad}`}
              </button>
            ),
          )}
        </div>
        {filtrando && (
          <span role="status" className="text-xs text-zinc-500 dark:text-zinc-400">
            {filtradas.length} {filtradas.length === 1 ? "aprendiz" : "aprendices"}
          </span>
        )}
      </div>
      {filtradas.length === 0 ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Ningún aprendiz coincide con la búsqueda.</p>
      ) : (
        <Tabla
          encabezados={[
            "Aprendiz",
            "Situación",
            "Documento",
            "Ficha",
            "Empresa",
            "NIT",
            "Instructor",
            "Estado",
            "Inicio EP",
            "Fin EP",
            "Bitácoras",
            "Novedades",
            "Planes de mejoramiento",
            "Alertas",
            "Momento 1",
            "Momento 2",
            "Momento 3",
            "Certificación",
          ]}
        >
          {filtradas.slice(0, limite).map((a) => {
            const s = porValor.get(a.grupo);
            return (
              <tr key={a.id}>
                <td className={td}>
                  <Link href={`/formulario/expediente/${a.id}`} className="underline print:no-underline">
                    {a.nombre}
                  </Link>
                </td>
                <td className={td}>
                  <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${s?.clase ?? ""}`}>
                    {s?.etiqueta ?? "—"}
                  </span>
                </td>
                <td className={td}>{a.documento}</td>
                <td className={td}>{a.ficha ?? "—"}</td>
                <td className={td}>
                  {a.empresa ?? "—"}
                  {a.sede && a.sede !== "Sede principal" && (
                    <span className="block text-xs text-zinc-500 dark:text-zinc-400">{a.sede}</span>
                  )}
                </td>
                <td className={`${td} whitespace-nowrap tabular-nums`}>{a.nit ?? "—"}</td>
                <td className={td}>{a.instructor ?? "—"}</td>
                <td className={td}>{a.estado}</td>
                <td className={td}>{a.inicioEP}</td>
                <td className={td}>{a.finEP}</td>
                <td className={td}>
                  {a.bitacorasAprobadas} de {a.totalBitacoras}
                </td>
                <td className={td}>
                  {a.novedades}
                  {a.novedadesFueraDePlazo > 0 && (
                    <span className="text-amber-700 dark:text-amber-400"> · {a.novedadesFueraDePlazo} fuera de plazo</span>
                  )}
                  {a.novedadesSinAnotar > 0 && (
                    <span className="text-zinc-500 dark:text-zinc-400"> · {a.novedadesSinAnotar} sin anotar</span>
                  )}
                </td>
                <td className={td}>
                  {a.planesMejoramiento === 0 ? (
                    "—"
                  ) : (
                    <>
                      {a.planesMejoramiento}
                      {a.planesAbiertos > 0 && (
                        <span className="text-amber-700 dark:text-amber-400"> · {a.planesAbiertos} sin cerrar</span>
                      )}
                      {a.planesNoCumplidos > 0 && (
                        <span className="text-red-700 dark:text-red-400"> · {a.planesNoCumplidos} no cumplidos</span>
                      )}
                    </>
                  )}
                </td>
                <td className={td}>
                  {a.advertenciaPlazo ? (
                    <span title={a.advertenciaPlazo} className="text-amber-700 dark:text-amber-400">
                      Plazo de 24 meses
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
                <td className={td}>{a.momento1}</td>
                <td className={td}>{a.momento2}</td>
                <td className={td}>{a.momento3}</td>
                <td className={td}>{a.certificacion}</td>
              </tr>
            );
          })}
        </Tabla>
      )}
      <MasFilas
        visibles={Math.min(limite, filtradas.length)}
        total={filtradas.length}
        onMas={() => setLimite((n) => n + POR_TANDA)}
        onTodas={() => setLimite(filtradas.length)}
      />
    </div>
  );
}

export function ListaEnRiesgo({ filas }: { filas: FilaEnRiesgo[] }) {
  const [limite, setLimite] = useState(POR_TANDA);
  return (
    <div className="flex flex-col gap-3">
      <Tabla encabezados={["Aprendiz", "Ficha", "Instructor", "Evidencias atrasadas", "Causal de deserción"]}>
        {filas.slice(0, limite).map((a) => (
          <tr key={a.id}>
            <td className={td}>
              <Link href={`/formulario/expediente/${a.id}`} className="underline print:no-underline">
                {a.nombre}
              </Link>
            </td>
            <td className={td}>{a.ficha ?? "—"}</td>
            <td className={td}>{a.instructor ?? "—"}</td>
            <td className={td}>{a.atrasadas.length ? a.atrasadas.join(" · ") : "—"}</td>
            <td className={td}>{a.causaDesercion ?? "—"}</td>
          </tr>
        ))}
      </Tabla>
      <MasFilas
        visibles={Math.min(limite, filas.length)}
        total={filas.length}
        onMas={() => setLimite((n) => n + POR_TANDA)}
        onTodas={() => setLimite(filas.length)}
      />
    </div>
  );
}
