"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";

// Piezas interactivas de la verificación de empresas (3 dic 2026): confirmar una empresa que
// registró un aprendiz y cargar la lista de empresas reguladas desde Excel.

export function ConfirmarEmpresa({ id }: { id: string }) {
  const router = useRouter();
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirmar() {
    setTrabajando(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/empresas/verificar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se pudo confirmar. Inténtalo de nuevo.");
      setTrabajando(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={confirmar}
        disabled={trabajando}
        className="rounded-md bg-sena px-3 py-1.5 text-sm font-medium text-white hover:bg-sena-oscuro disabled:opacity-50"
      >
        {trabajando ? "Confirmando…" : "Confirmar"}
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  );
}

type Resumen = {
  archivo: string;
  empresas: number;
  errores: { fila: number; motivo: string }[];
  totalErrores: number;
  repetidas: number;
  actuales: number;
  agregadas: number;
  quitadas: number;
};

const n = (x: number) => x.toLocaleString("es-CO");

export function CargaReguladas() {
  const router = useRouter();
  const entrada = useRef<HTMLInputElement>(null);
  const [archivo, setArchivo] = useState<File | null>(null);
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [trabajando, setTrabajando] = useState<"revisar" | "cargar" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<string | null>(null);

  async function enviar(confirmar: boolean) {
    if (!archivo) return;
    setTrabajando(confirmar ? "cargar" : "revisar");
    setError(null);
    setListo(null);
    const form = new FormData();
    form.append("archivo", archivo);
    if (confirmar) form.append("confirmar", "1");
    try {
      const res = await fetch("/api/admin/empresas/reguladas", { method: "POST", body: form });
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error);
      if (confirmar) {
        setListo(`Listo: la lista quedó con ${n(d.resumen.empresas)} empresas.`);
        setResumen(null);
        setArchivo(null);
        if (entrada.current) entrada.current.value = "";
        router.refresh();
      } else {
        setResumen(d.resumen);
      }
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se pudo leer el archivo. Inténtalo de nuevo.");
    } finally {
      setTrabajando(null);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={entrada}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => {
            setArchivo(e.target.files?.[0] ?? null);
            setResumen(null);
            setError(null);
            setListo(null);
          }}
          className="max-w-full text-sm text-zinc-700 file:mr-3 file:rounded-md file:border-0 file:bg-zinc-100 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-zinc-800 hover:file:bg-zinc-200 dark:text-zinc-300 dark:file:bg-zinc-800 dark:file:text-zinc-100"
        />
        <button
          type="button"
          onClick={() => enviar(false)}
          disabled={!archivo || trabajando !== null}
          className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          {trabajando === "revisar" ? "Revisando…" : "Revisar el archivo"}
        </button>
      </div>

      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      {listo && (
        <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          {listo}
        </p>
      )}

      {resumen && (
        <div className="flex flex-col gap-3 rounded-md border border-zinc-200 p-3 text-sm dark:border-zinc-800">
          <p className="text-zinc-800 dark:text-zinc-200">
            <strong>{resumen.archivo}</strong>: {n(resumen.empresas)} empresas listas para cargar.
            {resumen.actuales > 0
              ? ` Frente a la lista actual (${n(resumen.actuales)}), entran ${n(resumen.agregadas)} y salen ${n(resumen.quitadas)}.`
              : " Hoy no hay ninguna lista cargada."}
            {resumen.repetidas > 0 && ` ${n(resumen.repetidas)} NIT repetidos se tomaron una sola vez.`}
          </p>
          {resumen.totalErrores > 0 && (
            <div className="text-amber-800 dark:text-amber-300">
              <p>{n(resumen.totalErrores)} filas no se pueden leer y no se cargan:</p>
              <ul className="mt-1 list-disc pl-5 text-xs">
                {resumen.errores.map((e) => (
                  <li key={e.fila}>Fila {e.fila}: {e.motivo}</li>
                ))}
                {resumen.totalErrores > resumen.errores.length && <li>… y {n(resumen.totalErrores - resumen.errores.length)} más.</li>}
              </ul>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => enviar(true)}
              disabled={trabajando !== null}
              className="rounded-md bg-sena px-3 py-1.5 font-medium text-white hover:bg-sena-oscuro disabled:opacity-50"
            >
              {trabajando === "cargar" ? "Cargando…" : `Reemplazar la lista con estas ${n(resumen.empresas)}`}
            </button>
            <button type="button" onClick={() => setResumen(null)} disabled={trabajando !== null} className="text-zinc-600 underline dark:text-zinc-400">
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

type Regulada = { nit: string; razonSocial: string; regional: string | null; enSepa: boolean };

// Buscador de la lista de empresas reguladas (3 dic 2026): por NIT o por parte de la razón social.
export function BuscadorReguladas() {
  const [q, setQ] = useState("");
  const [resultado, setResultado] = useState<{ total: number; empresas: Regulada[] } | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    setBuscando(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/empresas/reguladas?q=${encodeURIComponent(q)}`);
      const d = await res.json().catch(() => null);
      if (!res.ok) throw new Error(d?.error);
      setResultado(d);
    } catch (err) {
      setResultado(null);
      setError(err instanceof Error && err.message ? err.message : "No se pudo buscar. Inténtalo de nuevo.");
    } finally {
      setBuscando(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 border-t border-zinc-100 pt-3 dark:border-zinc-800">
      <form onSubmit={buscar} className="flex flex-wrap items-center gap-2">
        <label htmlFor="buscar-regulada" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Buscar en la lista
        </label>
        <input
          id="buscar-regulada"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="NIT o razón social"
          className="min-w-0 flex-1 rounded-md border border-zinc-300 px-3 py-1.5 text-sm outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-950"
        />
        <button
          type="submit"
          disabled={buscando || q.trim().length < 3}
          className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          {buscando ? "Buscando…" : "Buscar"}
        </button>
      </form>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {resultado && (
        <div className="flex flex-col gap-2 text-sm">
          <p className="text-zinc-600 dark:text-zinc-400">
            {resultado.total === 0
              ? "Ninguna empresa de la lista coincide."
              : resultado.total > resultado.empresas.length
                ? `${n(resultado.total)} coinciden; se muestran las primeras ${resultado.empresas.length}. Escribe más para afinar.`
                : `${n(resultado.total)} ${resultado.total === 1 ? "coincide" : "coinciden"}.`}
          </p>
          {resultado.empresas.length > 0 && (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {resultado.empresas.map((e) => (
                <li key={e.nit} className="flex flex-wrap items-baseline justify-between gap-2 py-1.5">
                  <span className="min-w-0">
                    <span className="font-medium text-zinc-900 dark:text-zinc-100">{e.razonSocial}</span>
                    <span className="text-zinc-500 dark:text-zinc-400">
                      {" "}· NIT <span className="font-mono tabular-nums">{e.nit}</span>
                      {e.regional ? ` · ${e.regional}` : ""}
                    </span>
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ring-1 ring-inset ${
                      e.enSepa
                        ? "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:ring-emerald-800"
                        : "bg-zinc-50 text-zinc-600 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-700"
                    }`}
                  >
                    {e.enSepa ? "Ya está en SEPA" : "Solo en la lista"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
