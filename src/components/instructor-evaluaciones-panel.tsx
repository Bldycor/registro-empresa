"use client";

import { ConstanciaFirmaLinea } from "@/components/constancia-firma";
import { declaracionFirma, MENSAJE_FALTA_DECLARACION, type ConstanciaFirma } from "@/lib/firma-aval-texto";
import { useEffect, useState } from "react";
import { StatBadge } from "@/components/stat-badge";
import { AvisoAprendiz, type LineaEntrega } from "@/components/aviso-aprendiz";
import { fechaEnColombia } from "@/lib/plazos-institucionales";
import { ReprogramarReunion } from "@/components/reprogramar-reunion";
import {
  ValoracionVariableValues,
  valoracionVariableLabel,
  JuicioEtapaProductivaValues,
  juicioEtapaProductivaLabel,
  modalidadEjecucionEPLabel,
} from "@/lib/validations";
import {
  VARIABLES_TECNICAS,
  VARIABLES_ACTITUDINALES,
  TODAS_LAS_VARIABLES,
  variableLabel,
} from "@/lib/evaluacion-variables";
import { VARIABLES_PLANEACION, variablePlaneacionLabel } from "@/lib/concertacion-variables";
import { agruparCompetencias, type CompetenciaCatalogo } from "@/lib/competencia-catalogo";
import { AnotacionesPdf } from "@/components/anotaciones-pdf";

type Variable = {
  variable: string;
  categoria?: "TECNICO" | "ACTITUDINAL";
  valoracion: "SATISFACTORIO" | "POR_MEJORAR" | null;
  observaciones: string | null;
};

type Evaluacion = {
  id: string;
  tipo: "CONCERTACION" | "EVALUACION";
  numero: number;
  fecha: string | null;
  horaInicio: string | null;
  horaFin: string | null;
  modalidad: "PRESENCIAL" | "VIRTUAL" | null;
  videollamadaUrl: string | null;
  juicioFinal: "APROBADO" | "NO_APROBADO" | null;
  retroalimentacionCoformador: string | null;
  retroalimentacionInstructor: string | null;
  retroalimentacionAprendiz: string | null;
  estado: "PENDIENTE" | "APROBADA" | "RECHAZADA";
  // Momento devuelto: el motivo y cuándo (9 oct 2026).
  observaciones?: string | null;
  fechaAval?: string | null;
  variables: Variable[];
  // Solo para tipo CONCERTACION: el programa de la ficha (para consultar el catálogo de
  // competencias) y lo ya concertado, guardado como texto (una competencia/RA por línea).
  programa?: string | null;
  competenciasDesarrollar?: string | null;
  resultadosAprendizaje?: string | null;
  // Formato GFPI-F-023 del momento, firmado y subido por el aprendiz.
  archivoUrl?: string | null;
  numeroVisitas?: number | null;
  // Firma electrónica de aval (8 dic 2026); null en los avalados antes de la función.
  firma?: ConstanciaFirma | null;
  user: {
    id: string;
    nombres: string;
    apellidos: string;
    cedula: string;
    ficha: { codigo: string; programa: string | null } | null;
  };
};

const momentoLabel: Record<number, string> = {
  1: "Momento 1 · Concertación",
  2: "Momento 2 · Seguimiento",
  3: "Momento 3 · Cierre",
};

const inputClass =
  "rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-950";

function formatoFecha(iso: string): string {
  return new Date(iso).toLocaleDateString("es-CO", { timeZone: "UTC" });
}

// Qué pasa con cada Momento del aprendiz, para el aviso con el que se llega desde Seguimiento.
// Lo atrasado puede ser un Momento que no ha agendado (no aparece en la lista) o uno que ya se
// hizo y espera la valoración del instructor.
function entregasMomentos(registros: Evaluacion[]): LineaEntrega[] {
  const hoy = fechaEnColombia(new Date());
  return [1, 2, 3].map((n): LineaEntrega => {
    const ev = registros.find((e) => e.numero === n);
    const nombre = momentoLabel[n];
    if (!ev) {
      // Orden de los momentos: el 2 se agenda con el 1 avalado y el 3 con el 2 evaluado.
      const anterior = n > 1 ? registros.find((e) => e.numero === n - 1) : null;
      if (n > 1 && anterior?.estado !== "APROBADA")
        return { texto: `${nombre}: se agenda cuando el Momento ${n - 1} quede evaluado.`, tono: "neutro" };
      return { texto: `${nombre}: todavía no lo ha agendado.`, tono: "ambar" };
    }
    if (ev.estado === "APROBADA") return { texto: `${nombre}: evaluado.`, tono: "verde" };
    if (ev.estado === "RECHAZADA")
      return { texto: `${nombre}: lo devolviste; debe agendarlo de nuevo o reenviar su formato.`, tono: "rojo" };
    const dia = ev.fecha ? ev.fecha.slice(0, 10) : null;
    if (dia && dia > hoy) return { texto: `${nombre}: agendado para el ${formatoFecha(ev.fecha!)}.`, tono: "neutro" };
    return {
      texto: `${nombre}: ${dia ? `la reunión fue el ${formatoFecha(ev.fecha!)}` : "registrado"}; espera tu valoración (abajo).`,
      tono: "ambar",
    };
  });
}

// `aprendizId` llega de los chips de Concertación y Evaluaciones en Seguimiento: la pantalla se
// centra en ese aprendiz y dice arriba qué pasa con cada Momento.
export function InstructorEvaluacionesPanel({ aprendizId = null }: { aprendizId?: string | null }) {
  const [items, setItems] = useState<Evaluacion[] | null>(null);
  const [filtro, setFiltro] = useState<"PENDIENTES" | "EVALUADAS" | "TODAS">(
    aprendizId ? "TODAS" : "PENDIENTES"
  );
  const [filtroTexto, setFiltroTexto] = useState("");
  const [filtroPrograma, setFiltroPrograma] = useState("");
  const [expandidoId, setExpandidoId] = useState<string | null>(null);

  function load() {
    fetch("/api/instructor/evaluaciones")
      .then((res) => res.json())
      .then((data) => setItems(data.evaluaciones ?? []));
  }

  useEffect(load, []);

  if (items === null) {
    return <p className="text-sm text-zinc-500 dark:text-zinc-400">Cargando…</p>;
  }

  const base = aprendizId ? items.filter((e) => e.user.id === aprendizId) : items;
  const pendientes = base.filter((e) => e.estado === "PENDIENTE").length;
  const evaluadas = base.filter((e) => e.estado === "APROBADA").length;

  const programasDisponibles = Array.from(
    new Set(items.map((e) => e.user.ficha?.programa).filter((p): p is string => Boolean(p)))
  ).sort((a, b) => a.localeCompare(b));

  const visibles = base.filter((e) => {
    if (filtro === "PENDIENTES" && e.estado !== "PENDIENTE") return false;
    if (filtro === "EVALUADAS" && e.estado !== "APROBADA") return false;
    if (filtroPrograma && e.user.ficha?.programa !== filtroPrograma) return false;
    const texto = filtroTexto.trim().toLowerCase();
    if (texto) {
      const nombreCompleto = `${e.user.nombres} ${e.user.apellidos}`.toLowerCase();
      if (!nombreCompleto.includes(texto) && !e.user.cedula.includes(texto)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-4">
      {aprendizId && (
        <AvisoAprendiz
          aprendizId={aprendizId}
          claves={["concertacion", "evaluaciones"]}
          entregas={entregasMomentos(base)}
          verTodos="/formulario/instructor/evaluaciones"
        />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <StatBadge tono="ambar" etiqueta="pendientes" cantidad={pendientes} />
        <StatBadge tono="verde" etiqueta="evaluadas" cantidad={evaluadas} />
        <input
          type="text"
          value={filtroTexto}
          onChange={(e) => setFiltroTexto(e.target.value)}
          placeholder="Buscar por aprendiz o cédula"
          className={`${inputClass} ml-auto w-48`}
        />
        <select
          value={filtroPrograma}
          onChange={(e) => setFiltroPrograma(e.target.value)}
          className={inputClass}
        >
          <option value="">Todos los programas</option>
          {programasDisponibles.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select
          value={filtro}
          onChange={(e) => setFiltro(e.target.value as typeof filtro)}
          className={inputClass}
        >
          <option value="PENDIENTES">Pendientes</option>
          <option value="EVALUADAS">Evaluadas</option>
          <option value="TODAS">Todas</option>
        </select>
      </div>

      {visibles.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
          No hay reuniones en este filtro.
        </p>
      ) : (
        <ul className="space-y-3">
          {visibles.map((ev) => (
            <li
              key={ev.id}
              className="rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
            >
              <button
                type="button"
                onClick={() => setExpandidoId(expandidoId === ev.id ? null : ev.id)}
                className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
              >
                <div>
                  <p className="font-medium text-zinc-900 dark:text-zinc-50">
                    {ev.user.nombres} {ev.user.apellidos}{" "}
                    <span className="font-normal text-zinc-500 dark:text-zinc-400">
                      · CC {ev.user.cedula} · Ficha {ev.user.ficha?.codigo ?? "sin asignar"}
                    </span>
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {momentoLabel[ev.numero] ?? `Momento ${ev.numero}`} ·{" "}
                    {ev.fecha ? formatoFecha(ev.fecha) : "sin fecha"}
                    {ev.horaInicio && ` · ${ev.horaInicio}-${ev.horaFin}`}
                    {ev.modalidad && ` · ${modalidadEjecucionEPLabel[ev.modalidad]}`}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    ev.estado === "APROBADA"
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-400"
                      : ev.estado === "RECHAZADA"
                        ? "bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300"
                        : "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-400"
                  }`}
                >
                  {ev.estado === "APROBADA" ? "Evaluada" : ev.estado === "RECHAZADA" ? "Devuelto" : "Pendiente"}
                </span>
              </button>

              {expandidoId === ev.id && (
                <div className="flex flex-col gap-4 border-t border-zinc-100 p-4 dark:border-zinc-800">
                  {ev.estado === "RECHAZADA" ? (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm dark:border-red-900 dark:bg-red-950/30">
                      <p className="font-medium text-red-800 dark:text-red-200">
                        Devolviste este momento{ev.fechaAval ? ` el ${new Date(ev.fechaAval).toLocaleDateString("es-CO", { timeZone: "America/Bogota" })}` : ""}.
                      </p>
                      {ev.observaciones && <p className="mt-1 text-red-900 dark:text-red-100">Motivo: {ev.observaciones}</p>}
                      <p className="mt-1 text-xs text-red-800/80 dark:text-red-200/80">
                        El aprendiz recibió el aviso. Vuelve a quedar pendiente cuando lo agende de nuevo o reenvíe su formato.
                      </p>
                    </div>
                  ) : (
                    <>
                      {ev.estado !== "APROBADA" && (
                        <ReprogramarReunion tipo={ev.tipo} id={ev.id} onDone={load} />
                      )}
                      <RubricaForm evaluacion={ev} onSaved={load} />
                      {ev.tipo === "EVALUACION" && ev.estado === "PENDIENTE" && (
                        <DevolverMomento evaluacion={ev} onDone={load} />
                      )}
                    </>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Devolver un Momento 2 o 3 completo (9 oct 2026): no corresponde al momento que tocaba —por
// ejemplo, el aprendiz hizo el Momento 3 sin tener evaluado el 2— o no se puede evaluar. El
// aprendiz recibe el motivo por correo y lo ve en su panel.
function DevolverMomento({ evaluacion, onDone }: { evaluacion: Evaluacion; onDone: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function devolver() {
    setEnviando(true);
    setError(null);
    const res = await fetch(`/api/instructor/evaluaciones/${evaluacion.id}/devolver`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motivo }),
    });
    const d = await res.json().catch(() => ({}));
    setEnviando(false);
    if (!res.ok) {
      setError(typeof d.error === "string" ? d.error : (Object.values(d.error ?? {}).flat()[0] as string) ?? "No se pudo devolver.");
      return;
    }
    onDone();
  }

  if (!abierto) {
    return (
      <div className="flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-4 dark:border-zinc-800">
        <button
          type="button"
          onClick={() => setAbierto(true)}
          className="rounded-md border border-red-300 px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950/40"
        >
          Devolver este momento
        </button>
        <span className="text-xs text-zinc-500 dark:text-zinc-400">
          Si no corresponde al momento que toca (por ejemplo, hizo el Momento 3 sin tener el 2 evaluado) o no se puede evaluar.
        </span>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-red-200 bg-red-50/60 p-3 dark:border-red-900 dark:bg-red-950/20">
      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-50">
        Devolver el Momento {evaluacion.numero} de {evaluacion.user.nombres} {evaluacion.user.apellidos}
      </p>
      <p className="text-xs text-zinc-600 dark:text-zinc-300">
        No queda evaluado, se borra la rúbrica que hayas marcado y se libera tu franja. El aprendiz recibe el motivo por correo
        (con copia a ti) y lo ve en su panel.
      </p>
      <textarea
        value={motivo}
        onChange={(e) => setMotivo(e.target.value)}
        rows={3}
        placeholder="Motivo. Ejemplo: Realizaste el Momento 3, pero primero debe hacerse y evaluarse el Momento 2 (Seguimiento)."
        className={`${inputClass} w-full`}
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={devolver}
          disabled={enviando || motivo.trim().length < 10}
          className="rounded-md bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50"
        >
          {enviando ? "Devolviendo…" : "Confirmar devolución"}
        </button>
        <button
          type="button"
          onClick={() => setAbierto(false)}
          className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          Cancelar
        </button>
      </div>
    </div>
  );
}

function RubricaForm({ evaluacion, onSaved }: { evaluacion: Evaluacion; onSaved: () => void }) {
  // Se siembra desde la lista completa de variables esperadas (no desde `evaluacion.variables`)
  // porque, a diferencia de `EvaluacionVariable`, las filas de `ConcertacionVariable` no se
  // precrean al agendar la cita — una concertación recién agendada llega con `variables: []`, y
  // sembrar solo desde ahí dejaría el payload sin las variables que el servidor exige.
  const [valores, setValores] = useState<Record<string, { valoracion: string; observaciones: string }>>(
    () => {
      const llaves = evaluacion.tipo === "CONCERTACION" ? VARIABLES_PLANEACION : TODAS_LAS_VARIABLES;
      const existentes = new Map(evaluacion.variables.map((v) => [v.variable, v]));
      return Object.fromEntries(
        llaves.map((variable) => {
          const v = existentes.get(variable);
          return [variable, { valoracion: v?.valoracion ?? "", observaciones: v?.observaciones ?? "" }];
        })
      );
    }
  );
  const [retroInstructor, setRetroInstructor] = useState(evaluacion.retroalimentacionInstructor ?? "");
  const [retroCoformador, setRetroCoformador] = useState(evaluacion.retroalimentacionCoformador ?? "");
  const [juicioFinal, setJuicioFinal] = useState(evaluacion.juicioFinal ?? "");
  // Solo el Momento 3 lo pide (formato GFPI-F-023).
  const [numeroVisitas, setNumeroVisitas] = useState(
    evaluacion.numeroVisitas != null ? String(evaluacion.numeroVisitas) : "",
  );
  const [loading, setLoading] = useState<"borrador" | "finalizar" | null>(null);
  const [firmaDeclarada, setFirmaDeclarada] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const esConcertacion = evaluacion.tipo === "CONCERTACION";

  const [catalogo, setCatalogo] = useState<CompetenciaCatalogo[] | null>(null);
  const [seleccionadas, setSeleccionadas] = useState<Set<string>>(
    () => new Set((evaluacion.resultadosAprendizaje ?? "").split("\n").filter(Boolean))
  );

  useEffect(() => {
    if (!esConcertacion || !evaluacion.programa) return;
    fetch(`/api/instructor/competencias?programa=${encodeURIComponent(evaluacion.programa)}`)
      .then((res) => res.json())
      .then((data) => setCatalogo(data.competencias ?? []))
      .catch(() => setCatalogo([]));
  }, [esConcertacion, evaluacion.programa]);

  const bloqueado = evaluacion.estado === "APROBADA";

  function actualizar(variable: string, campo: "valoracion" | "observaciones", valor: string) {
    setValores((prev) => ({ ...prev, [variable]: { ...prev[variable], [campo]: valor } }));
  }

  // Un clic valora todos los criterios como «Satisfactorio» (pedido de Coordinación, 4 oct 2026);
  // después se puede cambiar cualquiera uno por uno. Las observaciones no se tocan.
  const criterios = Object.values(valores);
  const satisfactorios = criterios.filter((v) => v.valoracion === "SATISFACTORIO").length;
  const porMejorar = criterios.filter((v) => v.valoracion === "POR_MEJORAR").length;
  function marcarTodoSatisfactorio() {
    setValores((prev) =>
      Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, { ...v, valoracion: "SATISFACTORIO" }])),
    );
  }

  function alternarCompetencia(c: CompetenciaCatalogo) {
    setSeleccionadas((prev) => {
      const next = new Set(prev);
      if (next.has(c.resultadoAprendizaje)) {
        next.delete(c.resultadoAprendizaje);
      } else {
        next.add(c.resultadoAprendizaje);
      }
      return next;
    });
  }

  async function guardar(finalizar: boolean) {
    setLoading(finalizar ? "finalizar" : "borrador");
    setError(null);

    const endpoint = esConcertacion
      ? `/api/instructor/concertacion/${evaluacion.id}`
      : `/api/instructor/evaluaciones/${evaluacion.id}`;

    const competenciasElegidas = (catalogo ?? []).filter((c) => seleccionadas.has(c.resultadoAprendizaje));

    const res = await fetch(endpoint, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        variables: Object.entries(valores).map(([variable, v]) => ({
          variable,
          valoracion: v.valoracion || null,
          observaciones: v.observaciones || null,
        })),
        ...(esConcertacion
          ? {
              competenciasDesarrollar:
                Array.from(new Set(competenciasElegidas.map((c) => c.nombreCompetencia))).join("\n") ||
                null,
              resultadosAprendizaje:
                competenciasElegidas.map((c) => c.resultadoAprendizaje).join("\n") || null,
            }
          : {
              retroalimentacionInstructor: retroInstructor || null,
              retroalimentacionCoformador: retroCoformador || null,
              juicioFinal: juicioFinal || null,
              numeroVisitas: numeroVisitas.trim() === "" ? null : Number(numeroVisitas),
            }),
        finalizar,
        firmaDeclarada: finalizar && firmaDeclarada,
      }),
    });

    setLoading(null);

    if (!res.ok) {
      const data = await res.json();
      setError(
        data.error?._root?.[0] ?? data.error?.juicioFinal?.[0] ?? "No se pudo guardar la valoración."
      );
      return;
    }

    onSaved();
  }

  return (
    <div className="flex flex-col gap-5">
      {evaluacion.videollamadaUrl && (
        <a
          href={evaluacion.videollamadaUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-fit text-sm text-emerald-700 underline dark:text-emerald-500"
        >
          Ver enlace de la videollamada
        </a>
      )}

      {evaluacion.archivoUrl && (
        <a
          href={evaluacion.archivoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-fit text-sm text-emerald-700 underline dark:text-emerald-500"
        >
          Ver el formato GFPI-F-023 que envió el aprendiz
        </a>
      )}
      {evaluacion.archivoUrl && (
        <AnotacionesPdf tipo={evaluacion.tipo === "CONCERTACION" ? "CONCERTACION" : "EVALUACION"} id={evaluacion.id} />
      )}

      {!bloqueado && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950">
          <button
            type="button"
            onClick={marcarTodoSatisfactorio}
            disabled={satisfactorios === criterios.length}
            className="rounded-md bg-sena px-3 py-1.5 text-sm font-medium text-white hover:bg-sena-oscuro disabled:opacity-50"
          >
            ✓ Marcar todos como Satisfactorio
          </button>
          <span className="text-xs text-zinc-600 dark:text-zinc-400">
            {satisfactorios} de {criterios.length} en Satisfactorio
            {porMejorar > 0 && ` · el botón cambia también ${porMejorar} en «Por mejorar»`}. Luego puedes
            ajustar cualquiera.
          </span>
        </div>
      )}

      {esConcertacion ? (
        <>
          <CompetenciasSelector
            catalogo={catalogo}
            seleccionadas={seleccionadas}
            onToggle={alternarCompetencia}
            disabled={bloqueado}
          />
          <RubricaGrupo
            titulo="Planeación acordada"
            variables={VARIABLES_PLANEACION}
            labels={variablePlaneacionLabel}
            valores={valores}
            onChange={actualizar}
            disabled={bloqueado}
          />
        </>
      ) : (
        <>
          <RubricaGrupo
            titulo="Técnicas"
            variables={VARIABLES_TECNICAS}
            labels={variableLabel}
            valores={valores}
            onChange={actualizar}
            disabled={bloqueado}
            obligarObservacion
          />
          <RubricaGrupo
            titulo="Actitudinales"
            variables={VARIABLES_ACTITUDINALES}
            labels={variableLabel}
            valores={valores}
            onChange={actualizar}
            disabled={bloqueado}
            obligarObservacion
          />

          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              Retroalimentación al aprendiz
            </label>
            <textarea
              value={retroInstructor}
              onChange={(e) => setRetroInstructor(e.target.value)}
              disabled={bloqueado}
              rows={2}
              className={inputClass}
            />
          </div>
        </>
      )}

      {!esConcertacion && evaluacion.numero === 3 && (
        <>
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              Retroalimentación del coformador
            </label>
            <textarea
              value={retroCoformador}
              onChange={(e) => setRetroCoformador(e.target.value)}
              disabled={bloqueado}
              rows={2}
              className={inputClass}
              placeholder="Lo que el coformador comentó en la reunión"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              Juicio final
            </label>
            <select
              value={juicioFinal}
              onChange={(e) => setJuicioFinal(e.target.value as typeof juicioFinal)}
              disabled={bloqueado}
              className={inputClass}
            >
              <option value="">Sin definir</option>
              {JuicioEtapaProductivaValues.map((j) => (
                <option key={j} value={j}>
                  {juicioEtapaProductivaLabel[j]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
              Visitas realizadas en toda la etapa productiva
            </label>
            <input
              type="number"
              min={0}
              max={99}
              value={numeroVisitas}
              onChange={(e) => setNumeroVisitas(e.target.value)}
              disabled={bloqueado}
              className={`${inputClass} w-28`}
            />
          </div>
          {evaluacion.retroalimentacionAprendiz && (
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                Comentario del aprendiz
              </p>
              <p className="text-sm text-zinc-800 dark:text-zinc-200">
                {evaluacion.retroalimentacionAprendiz}
              </p>
            </div>
          )}
        </>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      {!bloqueado ? (
        <div className="flex flex-col gap-3 border-t border-zinc-100 pt-4 dark:border-zinc-800">
        <label className="flex items-start gap-2 text-sm text-zinc-700 dark:text-zinc-300">
          <input
            type="checkbox"
            checked={firmaDeclarada}
            onChange={(e) => setFirmaDeclarada(e.target.checked)}
            className="mt-0.5 accent-sena"
          />
          <span>
            {declaracionFirma(evaluacion.numero, `${evaluacion.user.nombres} ${evaluacion.user.apellidos}`.trim())}{" "}
            <span className="text-zinc-500 dark:text-zinc-400">
              Al avalar ya no se podrá editar. SEPA guarda la fecha, la hora y la huella del formato adjunto.
            </span>
          </span>
        </label>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => guardar(true)}
            disabled={loading !== null || !firmaDeclarada}
            title={firmaDeclarada ? undefined : MENSAJE_FALTA_DECLARACION}
            className="rounded-md bg-sena px-4 py-2 text-sm font-medium text-white hover:bg-sena-oscuro disabled:opacity-50 dark:bg-sena dark:text-white"
          >
            {loading === "finalizar" ? "Firmando..." : "Avalar y firmar"}
          </button>
          <button
            type="button"
            onClick={() => guardar(false)}
            disabled={loading !== null}
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300"
          >
            {loading === "borrador" ? "Guardando..." : "Guardar borrador"}
          </button>
        </div>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <p className="text-sm text-emerald-700 dark:text-emerald-500">
            {esConcertacion ? "Valoración finalizada" : "Evaluación finalizada"} — ya no se puede
            editar.
          </p>
          <ConstanciaFirmaLinea firma={evaluacion.firma ?? null} />
        </div>
      )}
    </div>
  );
}

function RubricaGrupo({
  titulo,
  variables,
  labels,
  valores,
  onChange,
  disabled,
  obligarObservacion = false,
}: {
  titulo: string;
  variables: readonly string[];
  labels: Record<string, string>;
  valores: Record<string, { valoracion: string; observaciones: string }>;
  onChange: (variable: string, campo: "valoracion" | "observaciones", valor: string) => void;
  disabled: boolean;
  obligarObservacion?: boolean;
}) {
  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        {titulo}
      </p>
      <div className="flex flex-col gap-3">
        {variables.map((variable) => (
          <div key={variable} className="rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-zinc-800 dark:text-zinc-200">{labels[variable]}</span>
              <select
                value={valores[variable]?.valoracion ?? ""}
                onChange={(e) => onChange(variable, "valoracion", e.target.value)}
                disabled={disabled}
                className={`${inputClass} w-48`}
              >
                <option value="">Sin valorar</option>
                {ValoracionVariableValues.map((v) => (
                  <option key={v} value={v}>
                    {valoracionVariableLabel[v]}
                  </option>
                ))}
              </select>
            </div>
            {(() => {
              // «Por mejorar» exige observación en los Momentos 2 y 3 (9 oct 2026).
              const exigida = obligarObservacion && valores[variable]?.valoracion === "POR_MEJORAR";
              const falta = exigida && !valores[variable]?.observaciones?.trim();
              return (
                <>
                  <input
                    value={valores[variable]?.observaciones ?? ""}
                    onChange={(e) => onChange(variable, "observaciones", e.target.value)}
                    disabled={disabled}
                    placeholder={exigida ? "Qué debe mejorar (obligatorio)" : "Observación (opcional)"}
                    aria-invalid={falta || undefined}
                    className={`${inputClass} mt-2 w-full ${falta ? "border-amber-500 dark:border-amber-600" : ""}`}
                  />
                  {falta && (
                    <p className="mt-1 text-xs font-medium text-amber-800 dark:text-amber-300">
                      ! En «Por mejorar» escribe qué debe mejorar el aprendiz.
                    </p>
                  )}
                </>
              );
            })()}
          </div>
        ))}
      </div>
    </div>
  );
}

function CompetenciasSelector({
  catalogo,
  seleccionadas,
  onToggle,
  disabled,
}: {
  catalogo: CompetenciaCatalogo[] | null;
  seleccionadas: Set<string>;
  onToggle: (c: CompetenciaCatalogo) => void;
  disabled: boolean;
}) {
  return (
    <div>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
        Competencias y resultados de aprendizaje concertados
      </p>
      {catalogo === null && (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">Cargando catálogo…</p>
      )}
      {catalogo !== null && catalogo.length === 0 && (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          El programa de esta ficha todavía no tiene catálogo de competencias importado.
        </p>
      )}
      {catalogo !== null && catalogo.length > 0 && (
        <div className="flex flex-col gap-3 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
          {agruparCompetencias(catalogo).map(([nombreCompetencia, items]) => (
            <div key={nombreCompetencia}>
              <p className="mb-1 text-sm font-medium text-zinc-800 dark:text-zinc-200">
                {nombreCompetencia}
              </p>
              <div className="flex flex-col gap-1 pl-1">
                {items.map((c) => (
                  <label
                    key={c.id}
                    className="flex items-start gap-2 text-sm text-zinc-600 dark:text-zinc-400"
                  >
                    <input
                      type="checkbox"
                      checked={seleccionadas.has(c.resultadoAprendizaje)}
                      onChange={() => onToggle(c)}
                      disabled={disabled}
                      className="mt-0.5"
                    />
                    {c.resultadoAprendizaje}
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
