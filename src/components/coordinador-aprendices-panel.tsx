"use client";

import { SelectorMunicipio } from "@/components/selector-municipio";
import { useState } from "react";
import { TOTAL_BITACORAS } from "@/lib/bitacora-fechas";
import Link from "next/link";
import { AprendizCreatePanel } from "@/components/aprendiz-create-panel";
import { DatePickerField } from "@/components/date-picker-field";
import {
  EstadoAprendizValues,
  estadoAprendizLabel,
  AlternativaEtapaProductivaValues,
  alternativaEtapaProductivaLabel,
  CoordinacionValues,
  coordinacionLabel,
  type EstadoAprendizValue,
  type AlternativaEtapaProductivaValue,
  type CoordinacionValue,
} from "@/lib/validations";

type Ficha = { id: string; codigo: string };

type Instructor = {
  id: string;
  nombres: string;
  apellidos: string;
  coordinacion: CoordinacionValue | null;
};

type FichaConInstructor = Ficha & {
  programa: string | null;
  instructor: Instructor | null;
};

const FILAS_POR_TANDA = 100;
const SIN_PROGRAMA = "Sin programa asignado";

type Aprendiz = {
  id: string;
  nombres: string;
  apellidos: string;
  cedula: string;
  email: string;
  celular: string;
  direccionResidencia: string;
  departamento: string | null;
  ciudad: string | null;
  estado: EstadoAprendizValue;
  alternativaEtapaProductiva: AlternativaEtapaProductivaValue | null;
  fichaId: string | null;
  fechaInicioEtapaProductiva: string | null;
  fechaFinEtapaProductiva: string | null;
  totalBitacoras: number;
  fechaNacimiento: string | null;
  rapsEtapaLectivaAprobados: boolean | null;
  autorizacionMinTrabajoUrl: string | null;
  fechaDesercion: string | null;
  motivoDesercion: string | null;
  // Lo calcula el endpoint al leer, no está guardado: es una señal para Coordinación, no un
  // estado del aprendiz. Ver src/lib/desercion.ts.
  riesgoDesercion?: { enRiesgo: boolean; causa: string | null };
  // Plazo de 24 meses del Acuerdo 007 de 2012 (solo advertencia).
  advertenciaPlazo?: string | null;
  ficha: FichaConInstructor | null;
};

type GestionForm = {
  nombres: string;
  apellidos: string;
  cedula: string;
  email: string;
  celular: string;
  direccionResidencia: string;
  departamento: string;
  ciudad: string;
  estado: EstadoAprendizValue;
  alternativaEtapaProductiva: string;
  fichaId: string;
  fechaInicioEtapaProductiva: string;
  fechaFinEtapaProductiva: string;
  totalBitacoras: number;
  fechaNacimiento: string;
  // "" = sin verificar, "true"/"false" = verificado. Se guarda como string porque viene de un
  // <select> de tres opciones, y `null` es un valor con significado propio en §9.1.1.
  rapsEtapaLectivaAprobados: string;
  autorizacionMinTrabajoUrl: string;
};

const inputClass =
  "rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-950";

function gestionVaciaDe(aprendiz: Aprendiz): GestionForm {
  return {
    nombres: aprendiz.nombres,
    apellidos: aprendiz.apellidos,
    cedula: aprendiz.cedula,
    email: aprendiz.email,
    celular: aprendiz.celular,
    direccionResidencia: aprendiz.direccionResidencia,
    departamento: aprendiz.departamento ?? "",
    ciudad: aprendiz.ciudad ?? "",
    estado: aprendiz.estado,
    alternativaEtapaProductiva: aprendiz.alternativaEtapaProductiva ?? "",
    fichaId: aprendiz.fichaId ?? "",
    fechaInicioEtapaProductiva: aprendiz.fechaInicioEtapaProductiva?.slice(0, 10) ?? "",
    fechaFinEtapaProductiva: aprendiz.fechaFinEtapaProductiva?.slice(0, 10) ?? "",
    totalBitacoras: aprendiz.totalBitacoras,
    fechaNacimiento: aprendiz.fechaNacimiento?.slice(0, 10) ?? "",
    rapsEtapaLectivaAprobados:
      aprendiz.rapsEtapaLectivaAprobados === null || aprendiz.rapsEtapaLectivaAprobados === undefined
        ? ""
        : String(aprendiz.rapsEtapaLectivaAprobados),
    autorizacionMinTrabajoUrl: aprendiz.autorizacionMinTrabajoUrl ?? "",
  };
}

export function CoordinadorAprendicesPanel({
  initialAprendices,
  fichas,
  instructores,
}: {
  initialAprendices: Aprendiz[];
  fichas: Ficha[];
  instructores: Instructor[];
}) {
  const [aprendices, setAprendices] = useState<Aprendiz[]>(initialAprendices);

  const [filtroTexto, setFiltroTexto] = useState("");
  const [soloSinFicha, setSoloSinFicha] = useState(false);
  const [filtroFichaId, setFiltroFichaId] = useState("");
  const [filtroEstado, setFiltroEstado] = useState<"" | EstadoAprendizValue>("");
  const [filtroInstructorId, setFiltroInstructorId] = useState("");
  const [filtroCoordinacion, setFiltroCoordinacion] = useState<"" | CoordinacionValue>("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [gestionForm, setGestionForm] = useState<GestionForm | null>(null);
  const [gestionLoading, setGestionLoading] = useState(false);
  const [gestionError, setGestionError] = useState<string | null>(null);

  // Declaración de deserción (guía GFPI-G-040 §9.1.1): es un acto administrativo, así que pasa
  // por su propio diálogo con causa obligatoria y por su propio endpoint — nunca por el selector
  // de estado con el que se corrige un correo.
  const [desercionId, setDesercionId] = useState<string | null>(null);
  const [desercionMotivo, setDesercionMotivo] = useState("");
  const [desercionLoading, setDesercionLoading] = useState(false);
  const [desercionError, setDesercionError] = useState<string | null>(null);

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkAssignFichaId, setBulkAssignFichaId] = useState("");
  const [bulkAssignLoading, setBulkAssignLoading] = useState(false);
  const [bulkAssignError, setBulkAssignError] = useState<string | null>(null);
  // Tope de aprendices por instructor (§9.1.3): la asignación se hace igual, solo se advierte.
  const [avisosTope, setAvisosTope] = useState<string[]>([]);
  // Se dibujan de a 100 (13 dic 2026): con 4.000 aprendices, dibujarlos todos daba una página de
  // 12 MB y casi 5 s en el servidor. Filtros, buscador y «seleccionar todos» siguen abarcando a todos.
  const [limiteFilas, setLimiteFilas] = useState(FILAS_POR_TANDA);

  const porCertificarCount = aprendices.filter((a) => a.estado === "POR_CERTIFICAR").length;

  const aprendicesFiltrados = aprendices.filter((a) => {
    if (soloSinFicha && a.fichaId) return false;
    if (!soloSinFicha && filtroFichaId && a.fichaId !== filtroFichaId) return false;
    if (filtroEstado && a.estado !== filtroEstado) return false;
    if (filtroInstructorId && a.ficha?.instructor?.id !== filtroInstructorId) return false;
    if (filtroCoordinacion && a.ficha?.instructor?.coordinacion !== filtroCoordinacion) return false;
    const texto = filtroTexto.trim().toLowerCase();
    if (texto) {
      const nombreCompleto = `${a.nombres} ${a.apellidos}`.toLowerCase();
      if (!nombreCompleto.includes(texto) && !a.cedula.includes(texto)) return false;
    }
    return true;
  });

  // Agrupados por programa de formación (el de la ficha) para que el coordinador vea de un
  // vistazo cuántos aprendices tiene cada programa, en vez de una sola lista plana — los sin
  // ficha (o con ficha sin programa cargado) caen en un grupo aparte al final.
  const gruposCompletos = (() => {
    const mapa = new Map<string, Aprendiz[]>();
    for (const a of aprendicesFiltrados) {
      const clave = a.ficha?.programa ?? SIN_PROGRAMA;
      const lista = mapa.get(clave) ?? [];
      lista.push(a);
      mapa.set(clave, lista);
    }
    return Array.from(mapa.entries()).sort(([progA], [progB]) => {
      if (progA === SIN_PROGRAMA) return 1;
      if (progB === SIN_PROGRAMA) return -1;
      return progA.localeCompare(progB);
    });
  })();

  // Cada grupo conserva su total en el encabezado, pero solo se dibujan las primeras filas.
  const gruposPorPrograma = (() => {
    let restantes = limiteFilas;
    const visibles: [string, Aprendiz[], number][] = [];
    for (const [programa, grupo] of gruposCompletos) {
      if (restantes <= 0) break;
      visibles.push([programa, grupo.slice(0, restantes), grupo.length]);
      restantes -= grupo.length;
    }
    return visibles;
  })();
  const filasDibujadas = Math.min(limiteFilas, aprendicesFiltrados.length);

  function startEdit(aprendiz: Aprendiz) {
    setEditingId(aprendiz.id);
    setGestionError(null);
    setGestionForm(gestionVaciaDe(aprendiz));
  }

  function cancelEdit() {
    setEditingId(null);
    setGestionForm(null);
    setGestionError(null);
  }

  function updateGestion<K extends keyof GestionForm>(key: K, value: GestionForm[K]) {
    setGestionForm((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  async function handleSaveGestion(aprendizId: string) {
    if (!gestionForm) return;
    setGestionLoading(true);
    setGestionError(null);

    const res = await fetch(`/api/coordinador/aprendices/${aprendizId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nombres: gestionForm.nombres,
        apellidos: gestionForm.apellidos,
        cedula: gestionForm.cedula,
        email: gestionForm.email,
        celular: gestionForm.celular,
        direccionResidencia: gestionForm.direccionResidencia,
        departamento: gestionForm.departamento || null,
        ciudad: gestionForm.ciudad || null,
        estado: gestionForm.estado,
        alternativaEtapaProductiva: gestionForm.alternativaEtapaProductiva || null,
        fichaId: gestionForm.fichaId || null,
        fechaInicioEtapaProductiva: gestionForm.fechaInicioEtapaProductiva || null,
        fechaFinEtapaProductiva: gestionForm.fechaFinEtapaProductiva || null,
        totalBitacoras: gestionForm.totalBitacoras,
        fechaNacimiento: gestionForm.fechaNacimiento || null,
        rapsEtapaLectivaAprobados:
          gestionForm.rapsEtapaLectivaAprobados === ""
            ? null
            : gestionForm.rapsEtapaLectivaAprobados === "true",
        autorizacionMinTrabajoUrl: gestionForm.autorizacionMinTrabajoUrl || null,
      }),
    });

    const data = await res.json();
    setGestionLoading(false);

    if (!res.ok) {
      const primerError =
        typeof data.error === "string"
          ? data.error
          : Object.values(data.error ?? {})
              .flat()
              .find((m): m is string => typeof m === "string");
      setGestionError(primerError ?? "No se pudieron guardar los cambios.");
      return;
    }

    setAprendices((prev) =>
      prev
        .map((a) => (a.id === aprendizId ? { ...a, ...data.aprendiz } : a))
        .sort((a, b) => a.nombres.localeCompare(b.nombres))
    );
    cancelEdit();
  }

  async function guardarDesercion(aprendizId: string, desertor: boolean, motivo?: string) {
    setDesercionLoading(true);
    setDesercionError(null);

    const res = await fetch(`/api/coordinador/aprendices/${aprendizId}/desercion`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ desertor, motivoDesercion: motivo ?? null }),
    });
    const data = await res.json();
    setDesercionLoading(false);

    if (!res.ok) {
      const primerError =
        typeof data.error === "string"
          ? data.error
          : Object.values(data.error ?? {})
              .flat()
              .find((m): m is string => typeof m === "string");
      setDesercionError(primerError ?? "No se pudo guardar.");
      return;
    }

    setAprendices((prev) =>
      prev.map((a) => (a.id === aprendizId ? { ...a, ...data.aprendiz, riesgoDesercion: a.riesgoDesercion } : a)),
    );
    setDesercionId(null);
    setDesercionMotivo("");
  }

  function revertirDesercion(aprendizId: string) {
    void guardarDesercion(aprendizId, false);
  }

  function askDelete(aprendizId: string) {
    setDeletingId(aprendizId);
    setDeleteError(null);
  }

  function cancelDelete() {
    setDeletingId(null);
    setDeleteError(null);
  }

  async function confirmDelete(aprendizId: string) {
    setDeleteLoading(true);
    setDeleteError(null);

    const res = await fetch(`/api/coordinador/aprendices/${aprendizId}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    setDeleteLoading(false);

    if (!res.ok) {
      setDeleteError(typeof data.error === "string" ? data.error : "No se pudo eliminar el aprendiz.");
      return;
    }

    setAprendices((prev) => prev.filter((a) => a.id !== aprendizId));
    setDeletingId(null);
  }

  async function refetchAprendices() {
    const res = await fetch("/api/coordinador/aprendices");
    if (res.ok) {
      const data = await res.json();
      setAprendices(data.aprendices ?? []);
    }
  }

  function toggleSelected(aprendizId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(aprendizId)) {
        next.delete(aprendizId);
      } else {
        next.add(aprendizId);
      }
      return next;
    });
  }

  function toggleSelectAllVisible() {
    const idsVisibles = aprendicesFiltrados.map((a) => a.id);
    const todosSeleccionados = idsVisibles.length > 0 && idsVisibles.every((id) => selectedIds.has(id));
    setSelectedIds(todosSeleccionados ? new Set() : new Set(idsVisibles));
  }

  async function handleBulkAssignFicha() {
    setBulkAssignLoading(true);
    setBulkAssignError(null);

    const res = await fetch("/api/coordinador/aprendices/asignar-ficha", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        aprendizIds: Array.from(selectedIds),
        fichaId: bulkAssignFichaId || null,
      }),
    });

    const data = await res.json();
    setBulkAssignLoading(false);

    if (!res.ok) {
      setBulkAssignError(data.error ?? "No se pudo asignar la ficha.");
      return;
    }

    setSelectedIds(new Set());
    setBulkAssignFichaId("");
    setAvisosTope(data.advertencias ?? []);
    await refetchAprendices();
  }

  return (
    <div className="w-full max-w-3xl space-y-8">
      <div>
        <h1 className="mb-1 text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          Aprendices
        </h1>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Todos los aprendices registrados, tengan o no ficha asignada. Edita sus datos, cambia
          su estado, o reasigna/desasigna su ficha.
        </p>
      </div>

      <AprendizCreatePanel
        fichas={fichas}
        createUrl="/api/coordinador/aprendices/create"
        importUrl="/api/coordinador/aprendices/import"
        sinFichasMensaje="No hay fichas registradas todavía — precárgalas primero en Fichas."
        restriccionFichaTexto="la ficha no existe"
        onCreated={refetchAprendices}
      />

      <div className="rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="space-y-3 border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-zinc-700 dark:text-zinc-300">
              {aprendicesFiltrados.length} de {aprendices.length} aprendiz(es)
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={filtroTexto}
                onChange={(e) => setFiltroTexto(e.target.value)}
                placeholder="Buscar por nombre o cédula"
                className={`${inputClass} w-52`}
              />
              <select
                value={filtroFichaId}
                onChange={(e) => {
                  setFiltroFichaId(e.target.value);
                  if (e.target.value) setSoloSinFicha(false);
                }}
                disabled={soloSinFicha}
                className={`${inputClass} text-xs disabled:opacity-50`}
              >
                <option value="">Todas las fichas</option>
                {fichas.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.codigo}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                <input
                  type="checkbox"
                  checked={soloSinFicha}
                  onChange={(e) => {
                    setSoloSinFicha(e.target.checked);
                    if (e.target.checked) setFiltroFichaId("");
                  }}
                />
                Sin ficha asignada
              </label>
              <select
                value={filtroEstado}
                onChange={(e) => setFiltroEstado(e.target.value as "" | EstadoAprendizValue)}
                className={`${inputClass} text-xs`}
              >
                <option value="">Todos los estados</option>
                {EstadoAprendizValues.map((v) => (
                  <option key={v} value={v}>
                    {estadoAprendizLabel[v]}
                  </option>
                ))}
              </select>
              <select
                value={filtroInstructorId}
                onChange={(e) => setFiltroInstructorId(e.target.value)}
                className={`${inputClass} text-xs`}
              >
                <option value="">Todos los instructores</option>
                {instructores.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.nombres} {i.apellidos}
                  </option>
                ))}
              </select>
              <select
                value={filtroCoordinacion}
                onChange={(e) => setFiltroCoordinacion(e.target.value as "" | CoordinacionValue)}
                className={`${inputClass} text-xs`}
              >
                <option value="">Todas las coordinaciones</option>
                {CoordinacionValues.map((v) => (
                  <option key={v} value={v}>
                    {coordinacionLabel[v]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {porCertificarCount > 0 && filtroEstado !== "POR_CERTIFICAR" && (
            <button
              type="button"
              onClick={() => setFiltroEstado("POR_CERTIFICAR")}
              className="flex w-fit items-center gap-1.5 rounded-full bg-blue-100 px-3 py-1 text-xs font-medium text-blue-700 hover:bg-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:hover:bg-blue-900/50"
            >
              ✓ {porCertificarCount} aprendiz{porCertificarCount === 1 ? "" : "es"} por certificar — ver
            </button>
          )}

          {aprendicesFiltrados.length > 0 &&
            (() => {
              const todosVisiblesSeleccionados = aprendicesFiltrados.every((a) => selectedIds.has(a.id));
              return (
                <label className="flex items-center gap-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                  <input
                    type="checkbox"
                    checked={todosVisiblesSeleccionados}
                    onChange={toggleSelectAllVisible}
                  />
                  {todosVisiblesSeleccionados
                    ? `Quitar la selección (${aprendicesFiltrados.length})`
                    : `Seleccionar los ${aprendicesFiltrados.length} que cumplen el filtro`}
                </label>
              );
            })()}

          {selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 rounded-md border border-zinc-200 bg-zinc-50 p-2 dark:border-zinc-700 dark:bg-zinc-950/40">
              <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                {selectedIds.size} aprendiz(es) seleccionado(s)
              </span>
              <select
                value={bulkAssignFichaId}
                onChange={(e) => setBulkAssignFichaId(e.target.value)}
                className={`${inputClass} text-xs`}
              >
                <option value="">Sin ficha asignada</option>
                {fichas.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.codigo}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleBulkAssignFicha}
                disabled={bulkAssignLoading}
                className="rounded-md bg-sena px-3 py-1.5 text-xs font-medium text-white hover:bg-sena-oscuro disabled:opacity-50 dark:bg-sena dark:text-white dark:hover:bg-sena-oscuro"
              >
                {bulkAssignLoading ? "Asignando..." : "Asignar a seleccionados"}
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds(new Set())}
                className="text-xs font-medium text-zinc-500 underline hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200"
              >
                Cancelar selección
              </button>
              {bulkAssignError && <p className="w-full text-xs text-red-600">{bulkAssignError}</p>}
              {avisosTope.length > 0 && (
                <div className="w-full rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                  {avisosTope.map((a) => (
                    <p key={a}>{a}</p>
                  ))}
                  <p className="mt-1 text-amber-700 dark:text-amber-400">La asignación quedó hecha; es solo una advertencia.</p>
                </div>
              )}
            </div>
          )}
        </div>

        {aprendices.length === 0 ? (
          <p className="px-6 py-6 text-sm text-zinc-500 dark:text-zinc-400">
            Todavía no hay aprendices registrados.
          </p>
        ) : aprendicesFiltrados.length === 0 ? (
          <p className="px-6 py-6 text-sm text-zinc-500 dark:text-zinc-400">
            Ningún aprendiz coincide con el filtro.
          </p>
        ) : (
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {gruposPorPrograma.map(([programa, grupo, totalGrupo]) => (
              <div key={programa}>
                <p className="bg-zinc-50 px-6 py-2 text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:bg-zinc-950/40 dark:text-zinc-400">
                  {programa} · {totalGrupo} aprendiz{totalGrupo === 1 ? "" : "es"}
                </p>
                <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {grupo.map((aprendiz) => {
              const isEditing = editingId === aprendiz.id;
              const isDeleting = deletingId === aprendiz.id;

              return (
                <li key={aprendiz.id}>
                  <div className="flex flex-col gap-2 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(aprendiz.id)}
                        onChange={() => toggleSelected(aprendiz.id)}
                        className="mt-1"
                        aria-label={`Seleccionar ${aprendiz.nombres} ${aprendiz.apellidos}`}
                      />
                      <div>
                        <p className="font-medium text-zinc-900 dark:text-zinc-50">
                          {aprendiz.nombres} {aprendiz.apellidos}{" "}
                          <Link
                            href={`/formulario/expediente/${aprendiz.id}`}
                            className="ml-1 text-xs font-medium text-zinc-500 underline hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                          >
                            Ver expediente
                          </Link>
                        </p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">
                          {aprendiz.email} · Cédula: {aprendiz.cedula}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col items-start gap-1 sm:items-end">
                      <div className="flex flex-wrap items-center gap-1">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                            aprendiz.estado === "CERTIFICADO"
                              ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400"
                              : aprendiz.estado === "POR_CERTIFICAR"
                                ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400"
                                : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                          }`}
                        >
                          {estadoAprendizLabel[aprendiz.estado]}
                        </span>
                        {aprendiz.ficha ? (
                          <>
                            <span className="rounded-full border border-zinc-200 px-2 py-0.5 text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-300">
                              Ficha: {aprendiz.ficha.codigo}
                            </span>
                            {aprendiz.ficha.instructor ? (
                              <span className="rounded-full border border-zinc-200 px-2 py-0.5 text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-300">
                                Instructor: {aprendiz.ficha.instructor.nombres}{" "}
                                {aprendiz.ficha.instructor.apellidos}
                              </span>
                            ) : (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/30 dark:text-amber-400">
                                Ficha sin instructor
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/30 dark:text-amber-400">
                            Sin ficha asignada
                          </span>
                        )}
                        {aprendiz.riesgoDesercion?.enRiesgo && (
                          <span
                            title={aprendiz.riesgoDesercion.causa ?? undefined}
                            className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-900/30 dark:text-red-400"
                          >
                            Riesgo de deserción
                          </span>
                        )}
                        {aprendiz.advertenciaPlazo && (
                          <span
                            title={aprendiz.advertenciaPlazo}
                            className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-900/30 dark:text-amber-400"
                          >
                            Plazo de 24 meses
                          </span>
                        )}
                        {aprendiz.alternativaEtapaProductiva && (
                          <span className="rounded-full border border-zinc-200 px-2 py-0.5 text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-300">
                            {alternativaEtapaProductivaLabel[aprendiz.alternativaEtapaProductiva]}
                          </span>
                        )}
                        {aprendiz.fechaInicioEtapaProductiva ? (
                          <span className="rounded-full border border-zinc-200 px-2 py-0.5 text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-300">
                            EP: {new Date(aprendiz.fechaInicioEtapaProductiva).toLocaleDateString("es-CO", { timeZone: "UTC" })}
                            {aprendiz.fechaFinEtapaProductiva &&
                              ` – ${new Date(aprendiz.fechaFinEtapaProductiva).toLocaleDateString("es-CO", { timeZone: "UTC" })}`}
                          </span>
                        ) : (
                          aprendiz.fichaId && (
                            <span className="rounded-full border border-dashed border-zinc-300 px-2 py-0.5 text-xs text-zinc-400 dark:border-zinc-700 dark:text-zinc-500">
                              EP: sin fecha
                            </span>
                          )
                        )}
                      </div>
                      <div className="mt-1 flex gap-3">
                        <button
                          type="button"
                          onClick={() => (isEditing ? cancelEdit() : startEdit(aprendiz))}
                          className="text-xs font-medium text-zinc-600 underline hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                        >
                          {isEditing ? "Cancelar" : "Editar datos"}
                        </button>
                        {aprendiz.estado === "DESERTADO" ? (
                          <button
                            type="button"
                            onClick={() => revertirDesercion(aprendiz.id)}
                            className="text-xs font-medium text-zinc-600 underline hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                          >
                            Revertir deserción
                          </button>
                        ) : (
                          aprendiz.estado !== "CERTIFICADO" && (
                            <button
                              type="button"
                              onClick={() => setDesercionId(aprendiz.id)}
                              className="text-xs font-medium text-amber-700 underline hover:text-amber-900 dark:text-amber-500"
                            >
                              Declarar deserción
                            </button>
                          )
                        )}
                        <button
                          type="button"
                          onClick={() => askDelete(aprendiz.id)}
                          className="text-xs font-medium text-red-600 underline hover:text-red-800 dark:text-red-500 dark:hover:text-red-400"
                        >
                          Eliminar
                        </button>
                      </div>
                    </div>
                  </div>

                  {isEditing && gestionForm && (
                    <div className="space-y-3 bg-zinc-50 px-6 pb-4 pt-2 dark:bg-zinc-950/40">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
                          Nombres
                          <input
                            value={gestionForm.nombres}
                            onChange={(e) => updateGestion("nombres", e.target.value)}
                            className={inputClass}
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
                          Apellidos
                          <input
                            value={gestionForm.apellidos}
                            onChange={(e) => updateGestion("apellidos", e.target.value)}
                            className={inputClass}
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
                          Cédula
                          <input
                            value={gestionForm.cedula}
                            onChange={(e) => updateGestion("cedula", e.target.value)}
                            className={inputClass}
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
                          Correo electrónico
                          <input
                            type="email"
                            value={gestionForm.email}
                            onChange={(e) => updateGestion("email", e.target.value)}
                            className={inputClass}
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
                          Celular
                          <input
                            value={gestionForm.celular}
                            onChange={(e) => updateGestion("celular", e.target.value)}
                            className={inputClass}
                          />
                        </label>
                        <label className="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
                          Dirección de residencia
                          <input
                            value={gestionForm.direccionResidencia}
                            onChange={(e) => updateGestion("direccionResidencia", e.target.value)}
                            className={inputClass}
                          />
                        </label>
                      </div>

                      <SelectorMunicipio
                        departamento={gestionForm.departamento}
                        ciudad={gestionForm.ciudad}
                        onChange={(v) => setGestionForm((g) => (g ? { ...g, ...v } : g))}
                        claseCampo={inputClass}
                        claseEtiqueta="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400"
                        requerido={false}
                      />

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <label className="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
                          Estado
                          <select
                            value={gestionForm.estado}
                            onChange={(e) => updateGestion("estado", e.target.value as EstadoAprendizValue)}
                            className={inputClass}
                          >
                            {EstadoAprendizValues.map((v) => (
                              <option key={v} value={v}>
                                {estadoAprendizLabel[v]}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
                          Ficha
                          <select
                            value={gestionForm.fichaId}
                            onChange={(e) => updateGestion("fichaId", e.target.value)}
                            className={inputClass}
                          >
                            <option value="">Sin ficha asignada</option>
                            {fichas.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.codigo}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
                          Alternativa de Etapa Productiva
                          <select
                            value={gestionForm.alternativaEtapaProductiva}
                            onChange={(e) => updateGestion("alternativaEtapaProductiva", e.target.value)}
                            className={inputClass}
                          >
                            <option value="">Sin definir</option>
                            {AlternativaEtapaProductivaValues.map((v) => (
                              <option key={v} value={v}>
                                {alternativaEtapaProductivaLabel[v]}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <DatePickerField
                          label="Fecha de inicio de Etapa Productiva"
                          labelClassName="text-xs text-zinc-600 dark:text-zinc-400"
                          value={gestionForm.fechaInicioEtapaProductiva}
                          onChange={(v) => updateGestion("fechaInicioEtapaProductiva", v)}
                        />
                        <DatePickerField
                          label="Fecha de fin de Etapa Productiva"
                          labelClassName="text-xs text-zinc-600 dark:text-zinc-400"
                          value={gestionForm.fechaFinEtapaProductiva}
                          onChange={(v) => updateGestion("fechaFinEtapaProductiva", v)}
                          min={gestionForm.fechaInicioEtapaProductiva || undefined}
                        />
                        <div className="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
                          Bitácoras
                          <p className="rounded-md border border-zinc-200 px-3 py-2 text-sm text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
                            {TOTAL_BITACORAS} bitácoras, una por mes
                          </p>
                        </div>
                      </div>

                      <div className="rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
                        <p className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                          Requisitos para avalar la Etapa Productiva
                        </p>
                        <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                          Guía GFPI-G-040 §9.1.1. Si falta alguno, la alternativa se puede avalar de
                          todas formas, pero hay que dejar escrito por qué.
                        </p>
                        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <label className="flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
                            Resultados de aprendizaje de la etapa lectiva
                            <select
                              value={gestionForm.rapsEtapaLectivaAprobados}
                              onChange={(e) =>
                                updateGestion("rapsEtapaLectivaAprobados", e.target.value)
                              }
                              className={inputClass}
                            >
                              <option value="">Sin verificar</option>
                              <option value="true">Aprobados al 100%</option>
                              <option value="false">Tiene pendientes</option>
                            </select>
                          </label>
                          <DatePickerField
                            label="Fecha de nacimiento"
                            labelClassName="text-xs text-zinc-600 dark:text-zinc-400"
                            value={gestionForm.fechaNacimiento}
                            onChange={(v) => updateGestion("fechaNacimiento", v)}
                          />
                        </div>
                        <label className="mt-3 flex flex-col gap-1 text-xs text-zinc-600 dark:text-zinc-400">
                          Autorización de MinTrabajo (GFPI-F-203) — solo si era menor al iniciar
                          <input
                            value={gestionForm.autorizacionMinTrabajoUrl}
                            onChange={(e) =>
                              updateGestion("autorizacionMinTrabajoUrl", e.target.value)
                            }
                            placeholder="Enlace al documento"
                            className={inputClass}
                          />
                        </label>
                      </div>

                      {gestionError && <p className="text-sm text-red-600">{gestionError}</p>}

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleSaveGestion(aprendiz.id)}
                          disabled={gestionLoading}
                          className="rounded-md bg-sena px-3 py-1.5 text-xs font-medium text-white hover:bg-sena-oscuro disabled:opacity-50 dark:bg-sena dark:text-white dark:hover:bg-sena-oscuro"
                        >
                          {gestionLoading ? "Guardando..." : "Guardar cambios"}
                        </button>
                        <button
                          type="button"
                          onClick={cancelEdit}
                          className="rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}

                  {desercionId === aprendiz.id && (
                    <div className="space-y-3 border-y border-amber-200 bg-amber-50 px-6 py-4 dark:border-amber-900 dark:bg-amber-950/30">
                      <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
                        Declarar en deserción a {aprendiz.nombres} {aprendiz.apellidos}
                      </p>
                      <p className="text-xs text-amber-800 dark:text-amber-400">
                        Su proceso queda cerrado y deja de acumular evidencias atrasadas. No se
                        borra nada: si fue un error, la deserción se revierte y vuelve donde estaba.
                      </p>
                      {aprendiz.riesgoDesercion?.causa && (
                        <p className="rounded-md bg-white px-3 py-2 text-xs text-amber-900 dark:bg-zinc-900 dark:text-amber-300">
                          Causa detectada por el sistema: {aprendiz.riesgoDesercion.causa}
                        </p>
                      )}
                      <textarea
                        value={desercionMotivo}
                        onChange={(e) => setDesercionMotivo(e.target.value)}
                        rows={2}
                        placeholder="Causa de la deserción (queda como constancia)"
                        className={inputClass}
                      />
                      {desercionError && (
                        <p className="text-sm text-red-700 dark:text-red-400">{desercionError}</p>
                      )}
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={desercionLoading}
                          onClick={() => guardarDesercion(aprendiz.id, true, desercionMotivo)}
                          className="rounded-md bg-amber-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800 disabled:opacity-50"
                        >
                          {desercionLoading ? "Guardando..." : "Declarar deserción"}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDesercionId(null);
                            setDesercionMotivo("");
                            setDesercionError(null);
                          }}
                          className="rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}

                  {isDeleting && (
                    <div className="space-y-3 border-y border-red-200 bg-red-50 px-6 py-4 dark:border-red-900 dark:bg-red-950/30">
                      <p className="text-sm font-medium text-red-800 dark:text-red-300">
                        ¿Eliminar la cuenta de {aprendiz.nombres} {aprendiz.apellidos}? Esta
                        acción no se puede deshacer.
                      </p>
                      <p className="text-xs text-red-700 dark:text-red-400">
                        Se borra su cuenta y <strong>todo lo asociado a su Etapa Productiva</strong>:
                        perfil de empresa, concertación, evaluaciones y bitácoras. A diferencia de
                        eliminar una ficha o un instructor, acá sí se pierde el historial completo
                        del aprendiz.
                      </p>
                      {deleteError && (
                        <p className="text-sm text-red-800 dark:text-red-300">{deleteError}</p>
                      )}
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => confirmDelete(aprendiz.id)}
                          disabled={deleteLoading}
                          className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                        >
                          {deleteLoading ? "Eliminando..." : "Sí, eliminar aprendiz"}
                        </button>
                        <button
                          type="button"
                          onClick={cancelDelete}
                          className="rounded-md border border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </li>
              );
                  })}
                </ul>
              </div>
            ))}
            {filasDibujadas < aprendicesFiltrados.length && (
              <div className="flex flex-wrap items-center gap-3 px-6 py-3 text-xs text-zinc-500 dark:text-zinc-400">
                <span>
                  Se muestran {filasDibujadas} de {aprendicesFiltrados.length}. Para encontrar a uno en particular, usa el
                  buscador o los filtros.
                </span>
                <button
                  type="button"
                  onClick={() => setLimiteFilas((n) => n + FILAS_POR_TANDA)}
                  className="font-medium text-zinc-700 underline hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100"
                >
                  Mostrar {Math.min(FILAS_POR_TANDA, aprendicesFiltrados.length - filasDibujadas)} más
                </button>
                <button
                  type="button"
                  onClick={() => setLimiteFilas(aprendicesFiltrados.length)}
                  className="font-medium text-zinc-700 underline hover:text-zinc-900 dark:text-zinc-300 dark:hover:text-zinc-100"
                >
                  Mostrar todos
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
