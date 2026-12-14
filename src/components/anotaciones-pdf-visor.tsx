"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { MAXIMO_TEXTO_ANOTACION, ordenLectura, type TipoEvidenciaPdf } from "@/lib/anotaciones-pdf-reglas";
import { botonClase, consulta } from "@/components/anotaciones-pdf";

// Visor de las anotaciones: dibuja el PDF con pdfjs en el navegador. Va aparte y se carga con
// `next/dynamic` sin SSR, para que pdfjs no entre en el paquete del servidor (allí es un paquete
// externo, por los lectores de PDF) y solo se descargue cuando alguien abre el visor.

type Anotacion = {
  id: string;
  autorNombre: string;
  pagina: number;
  x: number;
  y: number;
  texto: string;
  publicadaEn: string | null;
  createdAt: string;
  delArchivoActual: boolean;
  propia: boolean;
};

type Datos = {
  etiqueta: string;
  tieneArchivo: boolean;
  revisor: boolean;
  anotar: boolean;
  anotaciones: Anotacion[];
};

function fechaCorta(iso: string): string {
  return new Date(iso).toLocaleDateString("es-CO", { timeZone: "America/Bogota", day: "numeric", month: "short", year: "numeric" });
}

export function VisorAnotaciones({
  tipo,
  id,
  onCerrar,
}: {
  tipo: TipoEvidenciaPdf;
  id: string;
  onCerrar: (cantidadVisible: number | null) => void;
}) {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [errorPdf, setErrorPdf] = useState<string | null>(null);
  const [pagina, setPagina] = useState(1);
  const [elegida, setElegida] = useState<string | null>(null);
  const [nueva, setNueva] = useState<{ x: number; y: number } | null>(null);
  const [texto, setTexto] = useState("");
  const [editando, setEditando] = useState<{ id: string; texto: string } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const lienzo = useRef<HTMLCanvasElement>(null);
  const marco = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(0);
  const dialogo = useRef<HTMLDivElement>(null);

  const actuales = (datos?.anotaciones ?? []).filter((a) => a.delArchivoActual);
  const anteriores = (datos?.anotaciones ?? []).filter((a) => !a.delArchivoActual);
  const numero = (a: Anotacion) => actuales.indexOf(a) + 1;

  const cerrar = useCallback(() => onCerrar(datos ? datos.anotaciones.length : null), [datos, onCerrar]);

  // Datos y PDF a la vez.
  useEffect(() => {
    let vigente = true;
    fetch(`/api/anotaciones?${consulta(tipo, id)}`)
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!vigente) return;
        if (!r.ok) setError(typeof d.error === "string" ? d.error : "No se pudieron cargar las anotaciones.");
        else setDatos(d);
      })
      .catch(() => vigente && setError("No se pudieron cargar las anotaciones."));

    (async () => {
      try {
        const r = await fetch(`/api/anotaciones/pdf?${consulta(tipo, id)}`);
        if (!r.ok) {
          const d = await r.json().catch(() => ({}));
          throw new Error(typeof d.error === "string" ? d.error : "No se pudo abrir el PDF.");
        }
        const bytes = new Uint8Array(await r.arrayBuffer());
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
        const doc = await pdfjs.getDocument({ data: bytes }).promise;
        if (vigente) setPdf(doc);
        else doc.destroy();
      } catch (e) {
        if (vigente) setErrorPdf(e instanceof Error ? e.message : "No se pudo abrir el PDF.");
      }
    })();
    return () => {
      vigente = false;
    };
  }, [tipo, id]);

  useEffect(() => () => void pdf?.destroy(), [pdf]);

  // Escape cierra; el foco entra al diálogo.
  useEffect(() => {
    dialogo.current?.focus();
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && cerrar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [cerrar]);

  // Ancho disponible para la página.
  useEffect(() => {
    const el = marco.current;
    if (!el) return;
    const obs = new ResizeObserver(([e]) => setAncho(Math.floor(e.contentRect.width)));
    obs.observe(el);
    return () => obs.disconnect();
  }, [pdf]);

  // Dibuja la página.
  useEffect(() => {
    if (!pdf || !ancho || !lienzo.current) return;
    let tarea: RenderTask | null = null;
    let vigente = true;
    pdf.getPage(pagina).then((p) => {
      if (!vigente || !lienzo.current) return;
      const base = p.getViewport({ scale: 1 });
      const vista = p.getViewport({ scale: ancho / base.width });
      const dpr = window.devicePixelRatio || 1;
      const c = lienzo.current;
      c.width = Math.floor(vista.width * dpr);
      c.height = Math.floor(vista.height * dpr);
      c.style.width = `${Math.floor(vista.width)}px`;
      c.style.height = `${Math.floor(vista.height)}px`;
      tarea = p.render({ canvasContext: c.getContext("2d")!, viewport: vista, transform: dpr === 1 ? undefined : [dpr, 0, 0, dpr, 0, 0] });
      tarea.promise.catch(() => undefined);
    });
    return () => {
      vigente = false;
      tarea?.cancel();
    };
  }, [pdf, pagina, ancho]);

  function marcar(e: React.MouseEvent<HTMLDivElement>) {
    if (!datos?.anotar || guardando) return;
    const r = e.currentTarget.getBoundingClientRect();
    setNueva({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height });
    setElegida(null);
    setAviso(null);
  }

  async function guardarNueva() {
    if (!nueva || !texto.trim()) return;
    setGuardando(true);
    setAviso(null);
    const r = await fetch("/api/anotaciones", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tipo, id, pagina, x: nueva.x, y: nueva.y, texto }),
    });
    const d = await r.json().catch(() => ({}));
    setGuardando(false);
    if (!r.ok) {
      setAviso(typeof d.error === "string" ? d.error : "No se pudo guardar la anotación.");
      return;
    }
    setDatos((prev) => (prev ? { ...prev, anotaciones: ordenLectura([...prev.anotaciones, d.anotacion]) } : prev));
    setNueva(null);
    setTexto("");
    setElegida(d.anotacion.id);
  }

  async function guardarEdicion() {
    if (!editando || !editando.texto.trim()) return;
    setGuardando(true);
    const r = await fetch(`/api/anotaciones/${editando.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texto: editando.texto }),
    });
    const d = await r.json().catch(() => ({}));
    setGuardando(false);
    if (!r.ok) {
      setAviso(typeof d.error === "string" ? d.error : "No se pudo guardar el cambio.");
      return;
    }
    setDatos((prev) =>
      prev ? { ...prev, anotaciones: prev.anotaciones.map((a) => (a.id === editando.id ? { ...a, texto: d.texto } : a)) } : prev,
    );
    setEditando(null);
  }

  async function quitar(a: Anotacion) {
    setGuardando(true);
    const r = await fetch(`/api/anotaciones/${a.id}`, { method: "DELETE" });
    setGuardando(false);
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      setAviso(typeof d.error === "string" ? d.error : "No se pudo quitar la anotación.");
      return;
    }
    setDatos((prev) => (prev ? { ...prev, anotaciones: prev.anotaciones.filter((x) => x.id !== a.id) } : prev));
  }

  const total = pdf?.numPages ?? 0;
  const enEstaPagina = actuales.filter((a) => a.pagina === pagina);

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/60 p-2 sm:p-4 print:hidden" onClick={cerrar}>
      <div
        ref={dialogo}
        role="dialog"
        aria-modal="true"
        aria-label={`Anotaciones sobre el PDF${datos ? ` · ${datos.etiqueta}` : ""}`}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-white shadow-xl outline-none dark:bg-zinc-900"
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
            Anotaciones sobre el PDF{datos ? ` · ${datos.etiqueta}` : ""}
          </h2>
          {total > 1 && (
            <div className="flex items-center gap-1 text-xs text-zinc-600 dark:text-zinc-300">
              <button type="button" className={botonClase} disabled={pagina <= 1} onClick={() => setPagina((p) => p - 1)} aria-label="Página anterior">
                ‹
              </button>
              <span className="tabular-nums">
                Página {pagina} de {total}
              </span>
              <button type="button" className={botonClase} disabled={pagina >= total} onClick={() => setPagina((p) => p + 1)} aria-label="Página siguiente">
                ›
              </button>
            </div>
          )}
          <button type="button" onClick={cerrar} className={`${botonClase} ml-auto`}>
            Cerrar
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-h-0 overflow-auto bg-zinc-100 p-3 dark:bg-zinc-950">
            {errorPdf ? (
              <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-900/20 dark:text-red-300">{errorPdf}</p>
            ) : !pdf ? (
              <p className="p-3 text-sm text-zinc-500">Abriendo el PDF…</p>
            ) : (
              <div ref={marco} className="mx-auto w-full max-w-3xl">
                <div
                  className={`relative w-fit bg-white shadow ${datos?.anotar ? "cursor-crosshair" : ""}`}
                  onClick={marcar}
                >
                  <canvas ref={lienzo} className="block" />
                  {enEstaPagina.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setElegida(a.id);
                        setNueva(null);
                      }}
                      aria-label={`Anotación ${numero(a)}: ${a.texto}`}
                      title={a.texto}
                      style={{ left: `${a.x * 100}%`, top: `${a.y * 100}%` }}
                      className={`absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white text-[11px] font-bold text-white shadow ${
                        elegida === a.id ? "bg-red-600 ring-2 ring-red-300" : a.publicadaEn ? "bg-azul" : "bg-amber-500"
                      }`}
                    >
                      {numero(a)}
                    </button>
                  ))}
                  {nueva && (
                    <span
                      aria-hidden
                      style={{ left: `${nueva.x * 100}%`, top: `${nueva.y * 100}%` }}
                      className="absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-full border-2 border-white bg-red-600 shadow"
                    />
                  )}
                </div>
              </div>
            )}
          </div>

          <aside className="flex min-h-0 flex-col gap-3 overflow-auto border-t border-zinc-200 p-4 text-sm md:border-l md:border-t-0 dark:border-zinc-800">
            {error && <p className="text-red-600">{error}</p>}
            {datos?.anotar && !nueva && (
              <p className="rounded-lg bg-sena-claro/40 p-3 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                Haz clic en el punto del documento que quieres señalar y escribe la nota. Son un borrador que solo ven
                los revisores: el aprendiz las verá cuando avales, rechaces o devuelvas esta evidencia, y desde ahí
                quedan fijas.
              </p>
            )}
            {datos && !datos.anotar && datos.revisor && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Esta evidencia ya se decidió: sus anotaciones quedaron fijas como constancia.
              </p>
            )}
            {nueva && (
              <div className="flex flex-col gap-2 rounded-lg border border-red-200 p-3 dark:border-red-900/60">
                <label htmlFor="anotacion-nueva" className="text-xs font-semibold text-zinc-800 dark:text-zinc-100">
                  Nueva anotación · página {pagina}
                </label>
                <textarea
                  id="anotacion-nueva"
                  autoFocus
                  rows={4}
                  maxLength={MAXIMO_TEXTO_ANOTACION}
                  value={texto}
                  onChange={(e) => setTexto(e.target.value)}
                  placeholder="Qué debe corregir el aprendiz en este punto"
                  className="rounded-md border border-zinc-300 px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={guardando || !texto.trim()}
                    onClick={guardarNueva}
                    className="rounded-md bg-sena px-3 py-1.5 text-xs font-semibold text-white hover:bg-sena-oscuro disabled:opacity-60"
                  >
                    {guardando ? "Guardando…" : "Guardar anotación"}
                  </button>
                  <button type="button" className={botonClase} onClick={() => setNueva(null)}>
                    Cancelar
                  </button>
                </div>
              </div>
            )}
            {aviso && <p className="text-xs text-red-600">{aviso}</p>}

            {datos && actuales.length === 0 && !nueva && (
              <p className="text-zinc-500 dark:text-zinc-400">
                {datos.anotar ? "Todavía no hay anotaciones." : "No hay anotaciones sobre este documento."}
              </p>
            )}
            {actuales.length > 0 && (
              <ol className="flex flex-col gap-2">
                {actuales.map((a) => (
                  <li
                    key={a.id}
                    className={`rounded-lg border p-2.5 ${elegida === a.id ? "border-red-300 bg-red-50/60 dark:border-red-900 dark:bg-red-900/10" : "border-zinc-200 dark:border-zinc-800"}`}
                  >
                    <button
                      type="button"
                      className="flex w-full items-start gap-2 text-left"
                      onClick={() => {
                        setPagina(a.pagina);
                        setElegida(a.id);
                        setNueva(null);
                      }}
                    >
                      <span className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white ${a.publicadaEn ? "bg-azul dark:bg-zinc-600" : "bg-amber-500"}`}>
                        {numero(a)}
                      </span>
                      <span className="flex-1">
                        <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                          Página {a.pagina} · {a.autorNombre}
                          {datos?.revisor && (a.publicadaEn ? " · publicada" : " · borrador")}
                        </span>
                        {editando?.id !== a.id && <span className="whitespace-pre-wrap text-zinc-800 dark:text-zinc-100">{a.texto}</span>}
                      </span>
                    </button>
                    {editando?.id === a.id ? (
                      <div className="mt-2 flex flex-col gap-2">
                        <textarea
                          rows={3}
                          maxLength={MAXIMO_TEXTO_ANOTACION}
                          value={editando.texto}
                          onChange={(e) => setEditando({ id: a.id, texto: e.target.value })}
                          aria-label={`Corregir la anotación ${numero(a)}`}
                          className="rounded-md border border-zinc-300 px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                        />
                        <div className="flex gap-2">
                          <button type="button" disabled={guardando} onClick={guardarEdicion} className="rounded-md bg-sena px-3 py-1 text-xs font-semibold text-white disabled:opacity-60">
                            Guardar
                          </button>
                          <button type="button" className={botonClase} onClick={() => setEditando(null)}>
                            Cancelar
                          </button>
                        </div>
                      </div>
                    ) : (
                      a.propia &&
                      !a.publicadaEn &&
                      datos?.anotar && (
                        <div className="mt-2 flex gap-2 pl-7">
                          <button type="button" className={botonClase} onClick={() => setEditando({ id: a.id, texto: a.texto })}>
                            Corregir
                          </button>
                          <button type="button" className={botonClase} disabled={guardando} onClick={() => quitar(a)}>
                            Quitar
                          </button>
                        </div>
                      )
                    )}
                  </li>
                ))}
              </ol>
            )}

            {anteriores.length > 0 && (
              <div className="flex flex-col gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
                <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">De envíos anteriores de esta evidencia</p>
                <ul className="flex flex-col gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                  {anteriores.map((a) => (
                    <li key={a.id}>
                      Página {a.pagina} · {a.autorNombre} · {fechaCorta(a.publicadaEn ?? a.createdAt)}:{" "}
                      <span className="whitespace-pre-wrap text-zinc-800 dark:text-zinc-200">{a.texto}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        </div>
      </div>
    </div>
  );
}

