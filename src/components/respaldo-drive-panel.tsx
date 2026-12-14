"use client";

import { useEffect, useRef, useState } from "react";
import type { EstadoRespaldo, ResultadoTanda } from "@/lib/respaldo-drive";

// Las fechas llegan como texto en el JSON.
type Estado = { configurado: boolean; faltaCuenta: boolean; faltaCarpeta: boolean } & Partial<
  Omit<EstadoRespaldo, "ultimoRespaldo"> & { ultimoRespaldo: string | null }
>;
type ErrorArchivo = ResultadoTanda["errores"][number];
// Un error de configuración de Drive: uno solo para toda la copia, con qué hacer y, si lo hay, el enlace.
type ErrorConexion = { texto: string; accion?: string; enlace?: string; enlaceTexto?: string };

function fechaHora(iso: string): string {
  return new Date(iso).toLocaleString("es-CO", {
    timeZone: "America/Bogota",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function RespaldoDrivePanel() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [trabajando, setTrabajando] = useState(false);
  const [copiadosAhora, setCopiadosAhora] = useState(0);
  const [errores, setErrores] = useState<ErrorArchivo[]>([]);
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null);
  const [errorConexion, setErrorConexion] = useState<ErrorConexion | null>(null);
  const detener = useRef(false);

  useEffect(() => {
    let vigente = true;
    fetch("/api/admin/respaldo")
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => vigente && d && setEstado(d));
    return () => {
      vigente = false;
    };
  }, []);

  async function respaldar() {
    setTrabajando(true);
    setMensaje(null);
    setErrorConexion(null);
    setErrores([]);
    setCopiadosAhora(0);
    detener.current = false;
    let acumulados = 0;
    let sinAvance = 0;
    let ultimosErrores: ErrorArchivo[] = [];

    // Cada llamada es una tanda de unos 50 s: se repite hasta que no quede nada o deje de avanzar.
    for (;;) {
      const res = await fetch("/api/admin/respaldo", { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        const texto = typeof d.error === "string" ? d.error : "No se pudo copiar. Inténtalo de nuevo.";
        if (d.tipo) setErrorConexion({ texto, accion: d.accion, enlace: d.enlace, enlaceTexto: d.enlaceTexto });
        else setMensaje({ ok: false, texto });
        break;
      }
      acumulados += d.copiados;
      ultimosErrores = d.errores;
      setCopiadosAhora(acumulados);
      setEstado((prev) =>
        prev
          ? { ...prev, total: d.total, respaldados: d.respaldados, pendientes: d.pendientes, ultimoRespaldo: d.ultimoRespaldo }
          : prev,
      );
      if (d.pendientes === 0) {
        setMensaje({ ok: true, texto: `Listo: todas las evidencias están en Drive (${acumulados} copiadas ahora).` });
        break;
      }
      sinAvance = d.copiados === 0 ? sinAvance + 1 : 0;
      if (sinAvance >= 2 || detener.current) {
        setMensaje({
          ok: false,
          texto:
            detener.current
              ? "Copia detenida. Puedes continuar cuando quieras."
              : `Quedaron ${d.pendientes} archivos sin copiar. Revisa los errores de abajo e inténtalo de nuevo.`,
        });
        break;
      }
    }
    // Cada tanda ya devolvió el estado al día: no hace falta volver a pedirlo.
    setErrores(ultimosErrores);
    setTrabajando(false);
  }

  if (estado === null) return <p className="text-sm text-zinc-500 dark:text-zinc-400">Cargando…</p>;

  if (!estado.configurado) {
    return (
      <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-900/20 dark:text-amber-200">
        <p className="font-semibold">Falta conectar Google Drive</p>
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>
            Autoriza la cuenta de Google que guardará la copia:{" "}
            <a href="/api/google/auth?para=drive" className="font-semibold underline">
              Conectar Google Drive
            </a>
            . Google te mostrará un código; cópialo como <code>GOOGLE_DRIVE_REFRESH_TOKEN</code> en las variables de Vercel. (En Google
            Cloud, la API de Google Drive debe estar habilitada para el proyecto de SEPA.)
          </li>
          <li>
            Agrega también <code>GOOGLE_DRIVE_FOLDER_ID</code>: el identificador de la carpeta de Drive donde irá la copia (lo que
            sigue a <code>/folders/</code> en su dirección).
          </li>
          <li>Vuelve a desplegar y regresa a esta pantalla.</li>
        </ol>
        <p className="text-xs">
          {estado.faltaCuenta ? "Falta: la cuenta de Google. " : ""}
          {estado.faltaCarpeta ? "Falta: la carpeta de destino." : ""}
        </p>
      </div>
    );
  }

  const total = estado.total ?? 0;
  const respaldados = estado.respaldados ?? 0;
  const pendientes = estado.pendientes ?? 0;
  const avance = total === 0 ? 100 : Math.round((respaldados / total) * 100);

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm text-zinc-700 dark:text-zinc-300">
            <span className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">{respaldados}</span> de {total}{" "}
            archivos están en Drive
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {estado.ultimoRespaldo ? `Última copia: ${fechaHora(estado.ultimoRespaldo)}` : "Todavía no se ha copiado nada"}
          </p>
        </div>
        <div
          className="h-2.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
          role="progressbar"
          aria-valuenow={avance}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Avance de la copia"
        >
          <div className="h-full bg-sena transition-all" style={{ width: `${avance}%` }} />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={trabajando || pendientes === 0}
            onClick={respaldar}
            className="rounded-md bg-sena px-4 py-2 text-sm font-semibold text-white hover:bg-sena-oscuro disabled:opacity-60"
          >
            {trabajando ? "Copiando…" : pendientes === 0 ? "Todo está en Drive" : `Respaldar ahora (${pendientes} pendientes)`}
          </button>
          {trabajando && (
            <>
              <span className="text-sm text-zinc-600 dark:text-zinc-400">
                {copiadosAhora} copiados en esta vez. No cierres esta pantalla.
              </span>
              <button
                type="button"
                onClick={() => (detener.current = true)}
                className="text-sm underline text-zinc-600 dark:text-zinc-400"
              >
                Detener
              </button>
            </>
          )}
        </div>
        {mensaje && (
          <p className={`mt-3 text-sm ${mensaje.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-600"}`}>{mensaje.texto}</p>
        )}
      </div>

      {errorConexion && (
        <div
          role="alert"
          className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/50 dark:bg-red-900/20 dark:text-red-200"
        >
          <p className="font-semibold">{errorConexion.texto}</p>
          {errorConexion.accion && <p>{errorConexion.accion}</p>}
          {errorConexion.enlace && (
            <a
              href={errorConexion.enlace}
              target={errorConexion.enlace.startsWith("http") ? "_blank" : undefined}
              rel="noopener noreferrer"
              className="inline-block rounded-md bg-sena px-3 py-1.5 text-sm font-semibold text-white hover:bg-sena-oscuro"
            >
              {errorConexion.enlaceTexto ?? "Abrir"}
            </a>
          )}
        </div>
      )}

      {errores.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900/50 dark:bg-red-900/20 dark:text-red-200">
          <p className="mb-2 font-semibold">No se pudieron copiar {errores.length} archivos (se reintentan la próxima vez)</p>
          <ul className="list-disc space-y-1 pl-5 text-xs">
            {errores.slice(0, 20).map((e) => (
              <li key={`${e.archivo}-${e.motivo}`}>
                {e.archivo}: {e.motivo}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
