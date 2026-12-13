"use client";

import { useEffect, useMemo, useState } from "react";
import type { EventoAgenda } from "@/lib/agenda-instructor";

// Agenda del instructor, con la forma de un calendario: semana por horas y mes por días. Muestra lo
// que SEPA sabe de su tiempo ocupado; el espacio en blanco es tiempo libre para agendar.

type Vista = "semana" | "mes";

const HORA_INICIO_MINIMA = 7;
const HORA_FIN_MAXIMA = 19;
const ALTO_HORA = 52; // px por hora en la vista semanal

const DIAS_CORTOS = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];

const estilos: Record<EventoAgenda["tipo"], { caja: string; punto: string; etiqueta: string }> = {
  CONCERTACION: {
    caja: "border-sky-300 bg-sky-100 text-sky-900 dark:border-sky-800 dark:bg-sky-900/40 dark:text-sky-100",
    punto: "bg-sky-500",
    etiqueta: "Concertación (Momento 1)",
  },
  MOMENTO: {
    caja: "border-teal-300 bg-teal-100 text-teal-900 dark:border-teal-800 dark:bg-teal-900/40 dark:text-teal-100",
    punto: "bg-teal-500",
    etiqueta: "Momento 2 o 3",
  },
  EXTRAORDINARIA: {
    caja: "border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-800 dark:bg-amber-900/40 dark:text-amber-100",
    punto: "bg-amber-500",
    etiqueta: "Reunión extraordinaria",
  },
  SESION_GRUPAL: {
    caja: "border-violet-300 bg-violet-100 text-violet-900 dark:border-violet-800 dark:bg-violet-900/40 dark:text-violet-100",
    punto: "bg-violet-500",
    etiqueta: "Sesión grupal",
  },
};

// ---- Fechas: todo en días de calendario («AAAA-MM-DD») calculados en UTC, sin husos horarios ----

function aFecha(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}
function aIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function sumarDias(iso: string, n: number): string {
  const d = aFecha(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return aIso(d);
}
function lunesDe(iso: string): string {
  const d = aFecha(iso);
  return sumarDias(iso, -((d.getUTCDay() + 6) % 7));
}
function hoyColombia(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Bogota" });
}
function minutos(hora: string): number {
  const [h, m] = hora.split(":").map(Number);
  return h * 60 + m;
}
function etiquetaDia(iso: string): string {
  return aFecha(iso).toLocaleDateString("es-CO", { timeZone: "UTC", day: "numeric", month: "long" });
}
function horasOcupadas(eventos: EventoAgenda[]): string {
  // Une las franjas que se cruzan para no contar dos veces el mismo tiempo.
  const franjas = eventos.map((e) => [minutos(e.horaInicio), minutos(e.horaFin)]).sort((a, b) => a[0] - b[0]);
  let total = 0;
  let actual: number[] | null = null;
  for (const f of franjas) {
    if (actual && f[0] <= actual[1]) actual[1] = Math.max(actual[1], f[1]);
    else {
      if (actual) total += actual[1] - actual[0];
      actual = [...f];
    }
  }
  if (actual) total += actual[1] - actual[0];
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function AgendaInstructor() {
  const [vista, setVista] = useState<Vista>("semana");
  const [ancla, setAncla] = useState(hoyColombia());
  // Lo último que llegó, con el rango al que pertenece: si no es el que se está viendo, se está cargando.
  const [respuesta, setRespuesta] = useState<{ clave: string; eventos: EventoAgenda[] | null; error: string | null } | null>(null);
  const [elegido, setElegido] = useState<EventoAgenda | null>(null);
  const hoy = hoyColombia();

  const { desde, hasta, diasVisibles } = useMemo(() => {
    if (vista === "semana") {
      const lunes = lunesDe(ancla);
      return { desde: lunes, hasta: sumarDias(lunes, 6), diasVisibles: 7 };
    }
    const primero = `${ancla.slice(0, 7)}-01`;
    const inicio = lunesDe(primero);
    const ultimo = aIso(new Date(Date.UTC(Number(ancla.slice(0, 4)), Number(ancla.slice(5, 7)), 0)));
    const fin = sumarDias(lunesDe(ultimo), 6);
    return { desde: inicio, hasta: fin, diasVisibles: (aFecha(fin).getTime() - aFecha(inicio).getTime()) / 86400000 + 1 };
  }, [vista, ancla]);

  const clave = `${desde}|${hasta}`;
  useEffect(() => {
    let vigente = true;
    fetch(`/api/instructor/agenda?desde=${desde}&hasta=${hasta}`)
      .then((res) => res.json().then((d) => ({ ok: res.ok, d })))
      .then(({ ok, d }) => {
        if (!vigente) return;
        if (!ok) setRespuesta({ clave: `${desde}|${hasta}`, eventos: null, error: typeof d.error === "string" ? d.error : "No se pudo cargar la agenda." });
        else setRespuesta({ clave: `${desde}|${hasta}`, eventos: d.eventos, error: null });
      })
      .catch(() => vigente && setRespuesta({ clave: `${desde}|${hasta}`, eventos: null, error: "No se pudo cargar la agenda." }));
    return () => {
      vigente = false;
    };
  }, [desde, hasta]);
  const vigenteResp = respuesta && respuesta.clave === clave ? respuesta : null;
  const eventos = vigenteResp?.eventos ?? null;
  const error = vigenteResp?.error ?? null;

  const porDia = useMemo(() => {
    const mapa = new Map<string, EventoAgenda[]>();
    for (const e of eventos ?? []) mapa.set(e.fecha, [...(mapa.get(e.fecha) ?? []), e]);
    return mapa;
  }, [eventos]);

  function mover(sentido: -1 | 1) {
    setElegido(null);
    if (vista === "semana") setAncla(sumarDias(ancla, 7 * sentido));
    else {
      const d = aFecha(`${ancla.slice(0, 7)}-01`);
      d.setUTCMonth(d.getUTCMonth() + sentido);
      setAncla(aIso(d));
    }
  }

  const titulo =
    vista === "semana"
      ? `${etiquetaDia(desde)} – ${aFecha(hasta).toLocaleDateString("es-CO", { timeZone: "UTC", day: "numeric", month: "long", year: "numeric" })}`
      : aFecha(`${ancla.slice(0, 7)}-01`).toLocaleDateString("es-CO", { timeZone: "UTC", month: "long", year: "numeric" });

  // Rango de horas de la vista semanal: de 7 a 19, ampliado si hay algo fuera.
  const todos = eventos ?? [];
  const horaMin = Math.min(HORA_INICIO_MINIMA, ...todos.map((e) => Math.floor(minutos(e.horaInicio) / 60)));
  const horaMax = Math.max(HORA_FIN_MAXIMA, ...todos.map((e) => Math.ceil(minutos(e.horaFin) / 60)));
  const horas = Array.from({ length: horaMax - horaMin }, (_, i) => horaMin + i);

  const dias = Array.from({ length: diasVisibles }, (_, i) => sumarDias(desde, i));
  const cuentaDeLaSemana = todos.length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => mover(-1)}
            aria-label={vista === "semana" ? "Semana anterior" : "Mes anterior"}
            className="rounded-md border border-zinc-300 px-2.5 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => {
              setElegido(null);
              setAncla(hoy);
            }}
            className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            Hoy
          </button>
          <button
            type="button"
            onClick={() => mover(1)}
            aria-label={vista === "semana" ? "Semana siguiente" : "Mes siguiente"}
            className="rounded-md border border-zinc-300 px-2.5 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            ›
          </button>
        </div>
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">{titulo.charAt(0).toUpperCase() + titulo.slice(1)}</h2>
        <div className="ml-auto flex overflow-hidden rounded-md border border-zinc-300 text-sm dark:border-zinc-700">
          {(["semana", "mes"] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => {
                setElegido(null);
                setVista(v);
              }}
              className={`px-3 py-1.5 font-medium capitalize ${
                vista === v ? "bg-sena text-white" : "hover:bg-zinc-100 dark:hover:bg-zinc-800"
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
        {(Object.keys(estilos) as EventoAgenda["tipo"][]).map((t) => (
          <span key={t} className="flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${estilos[t].punto}`} aria-hidden />
            {estilos[t].etiqueta}
          </span>
        ))}
        <span className="ml-auto">
          {vigenteResp === null ? "Cargando…" : `${cuentaDeLaSemana} reunion${cuentaDeLaSemana === 1 ? "" : "es"} · lo que está en blanco está libre`}
        </span>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {vista === "semana" ? (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <div className="min-w-[640px]">
            <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] border-b border-zinc-200 dark:border-zinc-800">
              <div />
              {dias.map((d, i) => {
                const delDia = porDia.get(d) ?? [];
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => {
                      setAncla(d);
                      setElegido(null);
                    }}
                    className={`px-2 py-2 text-center text-xs ${d === hoy ? "bg-sena-claro font-semibold" : ""}`}
                  >
                    <span className="block uppercase tracking-wide text-zinc-500 dark:text-zinc-400">{DIAS_CORTOS[i]}</span>
                    <span className="block text-base text-zinc-900 dark:text-zinc-50">{Number(d.slice(8))}</span>
                    <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                      {delDia.length > 0 ? `${horasOcupadas(delDia)} ocupado` : "libre"}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="relative grid grid-cols-[3rem_repeat(7,minmax(0,1fr))]" style={{ height: horas.length * ALTO_HORA }}>
              <div>
                {horas.map((h) => (
                  <div key={h} style={{ height: ALTO_HORA }} className="pr-1 text-right text-[11px] text-zinc-400">
                    {String(h).padStart(2, "0")}:00
                  </div>
                ))}
              </div>
              {dias.map((d) => (
                <div
                  key={d}
                  className={`relative border-l border-zinc-100 dark:border-zinc-800 ${d === hoy ? "bg-sena-claro/40 dark:bg-zinc-800/40" : ""}`}
                >
                  {horas.map((h) => (
                    <div key={h} style={{ height: ALTO_HORA }} className="border-b border-zinc-100 dark:border-zinc-800" />
                  ))}
                  {(porDia.get(d) ?? []).map((e) => {
                    const top = ((minutos(e.horaInicio) - horaMin * 60) / 60) * ALTO_HORA;
                    const alto = Math.max(((minutos(e.horaFin) - minutos(e.horaInicio)) / 60) * ALTO_HORA, 26);
                    return (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => setElegido(e)}
                        style={{ top, height: alto }}
                        className={`absolute inset-x-0.5 overflow-hidden rounded-md border px-1.5 py-0.5 text-left text-[11px] leading-tight shadow-sm ${estilos[e.tipo].caja} ${
                          elegido?.id === e.id ? "ring-2 ring-sena" : ""
                        }`}
                      >
                        <span className="block font-semibold">
                          {e.horaInicio} {e.titulo}
                        </span>
                        <span className="block truncate opacity-80">
                          {e.aprendices.length === 1 ? e.aprendices[0] : `${e.aprendices.length} aprendices`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <div className="grid grid-cols-7 border-b border-zinc-200 text-center text-xs uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            {DIAS_CORTOS.map((d) => (
              <div key={d} className="py-2">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {dias.map((d) => {
              const delDia = porDia.get(d) ?? [];
              const delMes = d.slice(0, 7) === ancla.slice(0, 7);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => {
                    setAncla(d);
                    setVista("semana");
                    setElegido(null);
                  }}
                  className={`flex min-h-[5.5rem] flex-col gap-1 border-b border-r border-zinc-100 p-1.5 text-left hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50 ${
                    delMes ? "" : "opacity-40"
                  } ${d === hoy ? "bg-sena-claro" : ""}`}
                >
                  <span className={`text-xs ${d === hoy ? "font-bold text-zinc-900" : "text-zinc-600 dark:text-zinc-400"}`}>
                    {Number(d.slice(8))}
                  </span>
                  {delDia.slice(0, 3).map((e) => (
                    <span
                      key={e.id}
                      className={`truncate rounded border px-1 text-[10px] leading-4 ${estilos[e.tipo].caja}`}
                    >
                      {e.horaInicio} {e.titulo}
                    </span>
                  ))}
                  {delDia.length > 3 && (
                    <span className="text-[10px] text-zinc-500 dark:text-zinc-400">+{delDia.length - 3} más</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {elegido && (
        <div className={`rounded-xl border p-4 text-sm ${estilos[elegido.tipo].caja}`}>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="font-semibold">{elegido.titulo}</p>
              <p>
                {etiquetaDia(elegido.fecha)} · {elegido.horaInicio} a {elegido.horaFin}
                {elegido.modalidad ? ` · ${elegido.modalidad.toLowerCase()}` : ""}
                {elegido.lugar ? ` · ${elegido.lugar}` : ""}
              </p>
              {elegido.porResponder && <p className="mt-1 font-medium">Está pendiente de tu respuesta en «Reuniones extraordinarias».</p>}
            </div>
            <button type="button" onClick={() => setElegido(null)} className="text-xs underline">
              Cerrar
            </button>
          </div>
          <ul className="mt-2 list-disc pl-5">
            {elegido.aprendices.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
