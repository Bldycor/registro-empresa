"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { StatBadge } from "@/components/stat-badge";
import type { EstadoSeguimiento } from "@/lib/seguimiento-evidencias";
import { causalLlamadoTexto, type CausalLlamado } from "@/lib/llamado-atencion";

type ChecklistItem = {
  clave: string;
  etiqueta: string;
  estado: EstadoSeguimiento;
  detalle: string;
  href: string | null;
};

type EstadoAprendiz =
  | "ACTIVO"
  | "PRACTICA_INTERRUMPIDA"
  | "APLAZADA"
  | "POR_CERTIFICAR"
  | "CERTIFICADO"
  | "DESERTADO";

// Estados que se muestran con su propia insignia en vez del conteo de atrasos: en todos ellos el
// reloj de plazos está detenido (ver src/lib/seguimiento-evidencias.ts), así que "0 atrasadas" se
// leería como que el aprendiz va al día cuando en realidad su proceso está parado o cerrado.
const insigniaEstado: Partial<Record<EstadoAprendiz, { clase: string; texto: string }>> = {
  PRACTICA_INTERRUMPIDA: { clase: "bg-amber-600", texto: "⏸ Práctica interrumpida" },
  APLAZADA: { clase: "bg-amber-600", texto: "⏸ Práctica aplazada" },
  DESERTADO: { clase: "bg-zinc-600", texto: "Desertó" },
};

type Aprendiz = {
  id: string;
  nombres: string;
  apellidos: string;
  cedula: string;
  ficha: string | null;
  programa: string | null;
  estadoAprendiz: EstadoAprendiz;
  fechaInicioEtapaProductiva: string | null;
  checklist: ChecklistItem[];
  atrasos: number;
  evidenciasCompletas: boolean;
  // Entregas que dependen del aprendiz (bitácoras y Momentos): vencidas o por vencer en 5 días.
  entregas: { etiqueta: string; estado: "proxima" | "vencida"; dias: number }[];
  llamadoCausal: CausalLlamado | null;
  llamadosPrevios: number;
  ultimoLlamado: string | null;
};

const MS_DIA = 24 * 60 * 60 * 1000;
// El servidor no acepta dos llamados en 24 horas: no se ofrece el botón en ese lapso.
const llamadoReciente = (a: { ultimoLlamado: string | null }) =>
  a.ultimoLlamado !== null && Date.now() - new Date(a.ultimoLlamado).getTime() < MS_DIA;

function textoEntrega(e: Aprendiz["entregas"][number]): string {
  if (e.estado === "vencida") return `${e.etiqueta} (vencida hace ${e.dias} d)`;
  return e.dias === 0 ? `${e.etiqueta} (vence hoy)` : `${e.etiqueta} (vence en ${e.dias} d)`;
}

const chipStyles: Record<EstadoSeguimiento, string> = {
  atrasada: "bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-900/60",
  proxima:
    "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-900/60",
  completa:
    "bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-900/60",
  pendiente:
    "bg-zinc-100 text-zinc-500 border-zinc-200 dark:bg-zinc-800/60 dark:text-zinc-400 dark:border-zinc-700",
};

const dotStyles: Record<EstadoSeguimiento, string> = {
  atrasada: "bg-red-600",
  proxima: "bg-amber-500",
  completa: "bg-emerald-600",
  pendiente: "bg-zinc-400 dark:bg-zinc-600",
};

function formatoFecha(iso: string): string {
  return new Date(iso).toLocaleDateString("es-CO", { timeZone: "UTC" });
}

function Chip({ item }: { item: ChecklistItem }) {
  const contenido = (
    <div
      className={`flex flex-col gap-0.5 rounded-lg border px-2.5 py-1.5 text-xs transition-transform ${chipStyles[item.estado]} ${item.href ? "hover:-translate-y-0.5 hover:shadow-sm" : ""}`}
      title={item.detalle}
    >
      <span className="flex items-center gap-1.5 font-medium">
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotStyles[item.estado]}`} aria-hidden />
        {item.etiqueta}
      </span>
      <span className="text-[11px] opacity-80">{item.detalle}</span>
    </div>
  );

  if (!item.href) return contenido;
  return (
    <Link href={item.href} className="block">
      {contenido}
    </Link>
  );
}

// Un aprendiz entra al grupo "Por certificar" del filtro/resumen tan pronto sus 6 evidencias
// quedan avaladas (todavía sin confirmar) o ya lo confirmó el instructor (estado persistido) —
// en ambos casos es donde debe aparecer la casilla de acción.
function elegiblePorCertificar(a: Aprendiz): boolean {
  return a.estadoAprendiz === "POR_CERTIFICAR" || (a.estadoAprendiz === "ACTIVO" && a.evidenciasCompletas);
}

export function InstructorSeguimientoPanel() {
  const [aprendices, setAprendices] = useState<Aprendiz[] | null>(null);
  const [filtro, setFiltro] = useState<"ATRASADOS" | "POR_CERTIFICAR" | "AL_DIA" | "TODOS">(
    "ATRASADOS",
  );
  const [filtroTexto, setFiltroTexto] = useState("");
  const [filtroPrograma, setFiltroPrograma] = useState("");
  const [pendiente, setPendiente] = useState<string | null>(null);
  const [errores, setErrores] = useState<Record<string, string>>({});
  // Advertencias que devuelve el servidor al marcar Por certificar: hoy, planes de mejoramiento
  // sin cerrar o no cumplidos (§9.4). No impiden nada, se muestran.
  const [advertencias, setAdvertencias] = useState<Record<string, string[]>>({});
  // Recordatorio masivo por correo (13 dic 2026): a quien elija el instructor, o a todo un grupo.
  const [filtroFicha, setFiltroFicha] = useState("");
  const [seleccion, setSeleccion] = useState<Set<string>>(new Set());
  const [confirmandoEnvio, setConfirmandoEnvio] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [resultadoEnvio, setResultadoEnvio] = useState<{ ok: boolean; texto: string } | null>(null);
  // Llamado de atención verbal: abre un cuadro de confirmación en la tarjeta del aprendiz.
  const [llamadoAbierto, setLlamadoAbierto] = useState<string | null>(null);
  const [observacionLlamado, setObservacionLlamado] = useState("");
  const [enviandoLlamado, setEnviandoLlamado] = useState(false);
  const [resultadoLlamado, setResultadoLlamado] = useState<Record<string, { ok: boolean; texto: string }>>({});

  useEffect(() => {
    fetch("/api/instructor/seguimiento")
      .then((res) => res.json())
      .then((data) => setAprendices(data.aprendices ?? []));
  }, []);

  async function marcarPorCertificar(aprendizId: string, valor: boolean) {
    setPendiente(aprendizId);
    setErrores((prev) => ({ ...prev, [aprendizId]: "" }));
    setAdvertencias((prev) => ({ ...prev, [aprendizId]: [] }));

    const res = await fetch(`/api/instructor/seguimiento/${aprendizId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ porCertificar: valor }),
    });
    const data = await res.json();

    setPendiente(null);

    if (!res.ok) {
      setErrores((prev) => ({
        ...prev,
        [aprendizId]: typeof data.error === "string" ? data.error : "No se pudo actualizar.",
      }));
      return;
    }

    if (Array.isArray(data.advertencias) && data.advertencias.length > 0) {
      setAdvertencias((prev) => ({ ...prev, [aprendizId]: data.advertencias }));
    }

    setAprendices((prev) =>
      prev
        ? prev.map((a) => (a.id === aprendizId ? { ...a, estadoAprendiz: data.aprendiz.estado } : a))
        : prev,
    );
  }

  async function enviarRecordatorios() {
    setEnviando(true);
    setResultadoEnvio(null);
    const res = await fetch("/api/instructor/recordatorios", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ aprendizIds: Array.from(seleccion) }),
    });
    const data = await res.json().catch(() => ({}));
    setEnviando(false);
    setConfirmandoEnvio(false);
    if (!res.ok) {
      setResultadoEnvio({
        ok: false,
        texto:
          typeof data.error === "string"
            ? data.error
            : data.error?.aprendizIds?.[0] ?? "No se pudo enviar. Inténtalo de nuevo.",
      });
      return;
    }
    const partes = [`Recordatorio enviado a ${data.enviados} aprendiz${data.enviados === 1 ? "" : "es"}.`];
    if (data.sinPendientes > 0) partes.push(`${data.sinPendientes} no tenían entregas pendientes y se omitieron.`);
    if (data.errores?.length > 0) {
      partes.push(`No se pudo enviar a: ${data.errores.map((e: { aprendiz: string }) => e.aprendiz).join(", ")}.`);
    }
    setResultadoEnvio({ ok: data.errores?.length === 0, texto: partes.join(" ") });
    setSeleccion(new Set());
  }

  async function enviarLlamado(aprendizId: string) {
    setEnviandoLlamado(true);
    const res = await fetch("/api/instructor/llamados", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ aprendizId, observacion: observacionLlamado.trim() || undefined }),
    });
    const data = await res.json().catch(() => ({}));
    setEnviandoLlamado(false);
    if (!res.ok) {
      setResultadoLlamado((prev) => ({
        ...prev,
        [aprendizId]: {
          ok: false,
          texto: typeof data.error === "string" ? data.error : data.error?.observacion?.[0] ?? "No se pudo enviar el llamado.",
        },
      }));
      return;
    }
    setResultadoLlamado((prev) => ({
      ...prev,
      [aprendizId]: { ok: true, texto: `Llamado de atención N° ${data.numeroLlamado} enviado, con copia a ti y a Coordinación.` },
    }));
    setAprendices((prev) =>
      prev ? prev.map((a) =>
          a.id === aprendizId ? { ...a, llamadosPrevios: data.numeroLlamado, ultimoLlamado: new Date().toISOString() } : a,
        ) : prev,
    );
    setLlamadoAbierto(null);
    setObservacionLlamado("");
  }

  function alternarSeleccion(id: string) {
    setConfirmandoEnvio(false);
    setResultadoEnvio(null);
    setSeleccion((prev) => {
      const nueva = new Set(prev);
      if (nueva.has(id)) nueva.delete(id);
      else nueva.add(id);
      return nueva;
    });
  }

  if (aprendices === null) {
    return <p className="text-sm text-zinc-500 dark:text-zinc-400">Cargando…</p>;
  }

  // Categorías mutuamente excluyentes, en orden de prioridad: con atrasos primero (lo más
  // urgente), luego paz y salvo por certificar (lo más accionable), y por último al día sin más
  // que hacer todavía — así "al día" no se mezcla con "ya terminó todo" ni con "ya certificado".
  const conAtrasos = aprendices.filter((a) => a.atrasos > 0).length;
  const porCertificar = aprendices.filter((a) => a.atrasos === 0 && elegiblePorCertificar(a)).length;
  const alDia = aprendices.filter(
    (a) => a.atrasos === 0 && !elegiblePorCertificar(a) && a.estadoAprendiz !== "CERTIFICADO",
  ).length;

  const programasDisponibles = Array.from(
    new Set(aprendices.map((a) => a.programa).filter((p): p is string => Boolean(p)))
  ).sort((a, b) => a.localeCompare(b));

  const visibles = aprendices.filter((a) => {
    if (filtro === "ATRASADOS" && !(a.atrasos > 0)) return false;
    if (filtro === "POR_CERTIFICAR" && !(a.atrasos === 0 && elegiblePorCertificar(a))) return false;
    if (
      filtro === "AL_DIA" &&
      !(a.atrasos === 0 && !elegiblePorCertificar(a) && a.estadoAprendiz !== "CERTIFICADO")
    )
      return false;
    if (filtroPrograma && a.programa !== filtroPrograma) return false;
    if (filtroFicha && a.ficha !== filtroFicha) return false;
    const texto = filtroTexto.trim().toLowerCase();
    if (texto) {
      const nombreCompleto = `${a.nombres} ${a.apellidos}`.toLowerCase();
      if (!nombreCompleto.includes(texto) && !a.cedula.includes(texto)) return false;
    }
    return true;
  });

  const fichasDisponibles = Array.from(
    new Set(aprendices.map((a) => a.ficha).filter((f): f is string => Boolean(f)))
  ).sort((a, b) => a.localeCompare(b));

  // Quiénes de los que se ven pueden recibir el recordatorio: los que tienen entregas por cumplir.
  const recordables = visibles.filter((a) => a.entregas.length > 0);
  const seleccionadosVisibles = recordables.filter((a) => seleccion.has(a.id));
  const todosSeleccionados = recordables.length > 0 && seleccionadosVisibles.length === recordables.length;

  const mensajeVacio: Record<typeof filtro, string> = {
    ATRASADOS: "Nadie tiene atrasos ahora mismo.",
    POR_CERTIFICAR: "Nadie está listo para certificar todavía.",
    AL_DIA: "No hay aprendices en este filtro.",
    TODOS: "No hay aprendices en este filtro.",
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <StatBadge tono="rojo" etiqueta="con atrasos" cantidad={conAtrasos} />
        <StatBadge tono="azul" etiqueta="por certificar" cantidad={porCertificar} />
        <StatBadge tono="verde" etiqueta="al día" cantidad={alDia} />
        <input
          type="text"
          value={filtroTexto}
          onChange={(e) => setFiltroTexto(e.target.value)}
          placeholder="Buscar por aprendiz o cédula"
          className="ml-auto rounded-md border border-zinc-300 px-3 py-1.5 text-sm w-48 dark:border-zinc-700 dark:bg-zinc-950"
        />
        <select
          value={filtroPrograma}
          onChange={(e) => setFiltroPrograma(e.target.value)}
          className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950"
        >
          <option value="">Todos los programas</option>
          {programasDisponibles.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        {fichasDisponibles.length > 1 && (
          <select
            value={filtroFicha}
            onChange={(e) => setFiltroFicha(e.target.value)}
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950"
          >
            <option value="">Todas las fichas</option>
            {fichasDisponibles.map((f) => (
              <option key={f} value={f}>
                Ficha {f}
              </option>
            ))}
          </select>
        )}
        <select
          value={filtro}
          onChange={(e) => setFiltro(e.target.value as typeof filtro)}
          className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950"
        >
          <option value="ATRASADOS">Con atrasos</option>
          <option value="POR_CERTIFICAR">Por certificar</option>
          <option value="AL_DIA">Al día</option>
          <option value="TODOS">Todos</option>
        </select>
      </div>

      {recordables.length > 0 && (
        <div className="rounded-xl border border-zinc-200 bg-white p-3 text-sm shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 font-medium text-zinc-800 dark:text-zinc-200">
              <input
                type="checkbox"
                checked={todosSeleccionados}
                onChange={() => {
                  setConfirmandoEnvio(false);
                  setResultadoEnvio(null);
                  setSeleccion(todosSeleccionados ? new Set() : new Set(recordables.map((a) => a.id)));
                }}
              />
              Recordar entregas por correo
            </label>
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              {filtroFicha ? `Ficha ${filtroFicha}: ` : ""}
              {recordables.length} aprendiz{recordables.length === 1 ? "" : "es"} con entregas por cumplir. Marca la casilla de arriba para elegirlos a todos, o solo los que quieras.
            </span>
            {seleccion.size > 0 && !confirmandoEnvio && (
              <button
                type="button"
                onClick={() => setConfirmandoEnvio(true)}
                className="ml-auto rounded-md bg-sena px-3 py-1.5 text-xs font-semibold text-white hover:bg-sena-oscuro"
              >
                Enviar recordatorio a {seleccion.size}
              </button>
            )}
          </div>
          {confirmandoEnvio && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
              <span className="flex-1">
                Cada aprendiz recibirá un correo con lo que le falta entregar, con copia a ti (y a su coformador si algo ya
                venció). {seleccion.size} aprendiz{seleccion.size === 1 ? "" : "es"}.
              </span>
              <button
                type="button"
                disabled={enviando}
                onClick={enviarRecordatorios}
                className="rounded-md bg-sena px-3 py-1.5 font-semibold text-white hover:bg-sena-oscuro disabled:opacity-60"
              >
                {enviando ? "Enviando…" : "Confirmar y enviar"}
              </button>
              <button
                type="button"
                disabled={enviando}
                onClick={() => setConfirmandoEnvio(false)}
                className="rounded-md border border-amber-300 px-3 py-1.5 font-medium dark:border-amber-700"
              >
                Cancelar
              </button>
            </div>
          )}
          {resultadoEnvio && (
            <p className={`mt-2 text-xs ${resultadoEnvio.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-600"}`}>
              {resultadoEnvio.texto}
            </p>
          )}
        </div>
      )}
      {recordables.length === 0 && resultadoEnvio && (
        <p className={`text-xs ${resultadoEnvio.ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-600"}`}>
          {resultadoEnvio.texto}
        </p>
      )}

      {visibles.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
          {mensajeVacio[filtro]}
        </p>
      ) : (
        <ul className="space-y-3">
          {visibles.map((a) => {
            const elegible = elegiblePorCertificar(a);
            return (
              <li
                key={a.id}
                className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
              >
                <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                  <div className="flex gap-2.5">
                    {a.entregas.length > 0 && (
                      <input
                        type="checkbox"
                        className="mt-1 h-4 w-4 shrink-0"
                        checked={seleccion.has(a.id)}
                        onChange={() => alternarSeleccion(a.id)}
                        aria-label={`Elegir a ${a.nombres} ${a.apellidos} para el recordatorio`}
                      />
                    )}
                    <div>
                    <p className="font-medium text-zinc-900 dark:text-zinc-50">
                      {a.nombres} {a.apellidos}{" "}
                      <span className="font-normal text-zinc-500 dark:text-zinc-400">
                        · CC {a.cedula} · Ficha {a.ficha ?? "sin asignar"}
                      </span>
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      {a.fechaInicioEtapaProductiva
                        ? `Etapa Productiva desde ${formatoFecha(a.fechaInicioEtapaProductiva)}`
                        : "Todavía no tiene fecha de inicio de Etapa Productiva"}
                    </p>
                    <Link
                      href={`/formulario/expediente/${a.id}`}
                      className="text-xs font-medium text-zinc-600 underline hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                    >
                      Ver expediente
                    </Link>
                    </div>
                  </div>
                  {insigniaEstado[a.estadoAprendiz] ? (
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold text-white ${insigniaEstado[a.estadoAprendiz]!.clase}`}
                    >
                      {insigniaEstado[a.estadoAprendiz]!.texto}
                    </span>
                  ) : a.atrasos > 0 ? (
                    <span className="shrink-0 rounded-full bg-red-600 px-2.5 py-1 text-xs font-semibold text-white">
                      {a.atrasos} atrasada{a.atrasos === 1 ? "" : "s"}
                    </span>
                  ) : a.estadoAprendiz === "CERTIFICADO" ? (
                    <span className="shrink-0 rounded-full bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white">
                      🎓 Certificado
                    </span>
                  ) : a.estadoAprendiz === "POR_CERTIFICAR" ? (
                    <span className="shrink-0 rounded-full bg-blue-600 px-2.5 py-1 text-xs font-semibold text-white">
                      ✓ Por certificar
                    </span>
                  ) : (
                    a.evidenciasCompletas && (
                      <span className="shrink-0 rounded-full border border-blue-300 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:border-blue-800 dark:text-blue-400">
                        Listo para certificar
                      </span>
                    )
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                  {a.checklist.map((item) => (
                    <Chip
                      key={item.clave}
                      // Cada chip abre su pantalla centrada en este aprendiz, con lo que le falta
                      // arriba: lo atrasado suele ser justo lo que no ha enviado, y la lista de
                      // entregas, sola, no lo muestra.
                      item={item.href ? { ...item, href: `${item.href}?aprendiz=${a.id}` } : item}
                    />
                  ))}
                </div>

                {a.entregas.length > 0 && (
                  <div className="mt-3 flex flex-col gap-2 border-t border-zinc-100 pt-3 text-xs dark:border-zinc-800">
                    <p className="text-zinc-600 dark:text-zinc-400">
                      <span className="font-medium text-zinc-800 dark:text-zinc-200">Por entregar:</span>{" "}
                      {a.entregas.map(textoEntrega).join(" · ")}
                    </p>
                    {a.llamadosPrevios > 0 && (
                      <p className="text-zinc-500 dark:text-zinc-400">
                        {a.llamadosPrevios} llamado{a.llamadosPrevios === 1 ? "" : "s"} de atención registrado
                        {a.llamadosPrevios === 1 ? "" : "s"}.
                      </p>
                    )}
                    {a.llamadoCausal && llamadoAbierto !== a.id && !llamadoReciente(a) && (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-red-100 px-2 py-0.5 font-medium text-red-800 dark:bg-red-900/30 dark:text-red-300">
                          {causalLlamadoTexto[a.llamadoCausal]}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setLlamadoAbierto(a.id);
                            setObservacionLlamado("");
                          }}
                          className="rounded-md border border-red-300 px-2.5 py-1 font-semibold text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-900/20"
                        >
                          Llamado de atención verbal
                        </button>
                      </div>
                    )}
                    {llamadoAbierto === a.id && a.llamadoCausal && (
                      <div className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50/60 p-3 dark:border-red-900/50 dark:bg-red-900/10">
                        <p className="text-zinc-700 dark:text-zinc-300">
                          Se enviará a {a.nombres} un correo redactado con el reglamento del aprendiz (Acuerdo 009), con copia a
                          ti y a Coordinación, y quedará registrado como llamado N° {a.llamadosPrevios + 1}.
                        </p>
                        <textarea
                          value={observacionLlamado}
                          onChange={(e) => setObservacionLlamado(e.target.value)}
                          maxLength={1000}
                          rows={2}
                          placeholder="Observación para el aprendiz (opcional)"
                          className="rounded-md border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                        />
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={enviandoLlamado}
                            onClick={() => enviarLlamado(a.id)}
                            className="rounded-md bg-red-700 px-3 py-1.5 font-semibold text-white hover:bg-red-800 disabled:opacity-60"
                          >
                            {enviandoLlamado ? "Enviando…" : "Enviar llamado de atención"}
                          </button>
                          <button
                            type="button"
                            disabled={enviandoLlamado}
                            onClick={() => setLlamadoAbierto(null)}
                            className="rounded-md border border-zinc-300 px-3 py-1.5 font-medium dark:border-zinc-700"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}
                    {resultadoLlamado[a.id] && (
                      <p className={resultadoLlamado[a.id].ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-600"}>
                        {resultadoLlamado[a.id].texto}
                      </p>
                    )}
                  </div>
                )}

                {elegible && (
                  <div className="mt-3 flex flex-col gap-1 border-t border-zinc-100 pt-3 dark:border-zinc-800">
                    <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
                      <input
                        type="checkbox"
                        checked={a.estadoAprendiz === "POR_CERTIFICAR"}
                        disabled={pendiente === a.id}
                        onChange={(e) => marcarPorCertificar(a.id, e.target.checked)}
                      />
                      {a.estadoAprendiz === "POR_CERTIFICAR"
                        ? "Marcado como Por certificar — se le envió el correo con los requisitos"
                        : "Marcar como Por certificar (le envía el correo con la ficha de requisitos)"}
                    </label>
                    {errores[a.id] && <p className="text-xs text-red-600">{errores[a.id]}</p>}
                    {advertencias[a.id]?.map((texto) => (
                      <p key={texto} className="text-xs text-amber-700 dark:text-amber-400">
                        {texto} Queda marcado igual; es solo una advertencia.
                      </p>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
