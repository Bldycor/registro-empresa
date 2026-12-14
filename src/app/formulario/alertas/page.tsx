import Link from "next/link";
import { requireUser } from "@/lib/auth-guards";
import { construirAlertas, type FiltrosAlertas, type GrupoAlertas } from "@/lib/alertas";
import { enlaceResolver, type CausalAlerta, type RolAlertas } from "@/lib/alertas-reglas";
import { OPCIONES_COORDINACION } from "@/lib/reportes";
import { SelectorCoordinacion } from "@/components/selector-coordinacion";

export const dynamic = "force-dynamic";

// Alertas consolidadas por causal (13 dic 2026; punto 2 de la hoja de ruta). Una sola lista con las
// señales de riesgo que SEPA ya calcula, agrupadas por causal, con el enlace al expediente y a la
// pantalla donde se resuelve cada una. En el menú está en «Acompañamiento» (en «Consultas» para
// Coordinación de Formación). Solo consulta: no suma contadores ni envía correos. El
// instructor ve sus fichas; Coordinación de EP, el administrador y Coordinación de Formación, todo el
// centro. Reglas en src/lib/alertas-reglas.ts.

// Las que piden actuar ya van en rojo; las demás, en ámbar. Siempre con ícono y texto, no solo color.
const PIDE_ACCION = new Set<CausalAlerta>(["RIESGO_DESERCION", "LLAMADO_ATENCION", "EVIDENCIA_ATRASADA"]);

function Tono({ causal }: { causal: CausalAlerta }) {
  return PIDE_ACCION.has(causal) ? (
    <span className="whitespace-nowrap rounded-full bg-red-50 px-2 py-0.5 text-xs font-medium text-red-800 ring-1 ring-red-200 dark:bg-red-950/40 dark:text-red-200 dark:ring-red-800">
      ! Pide acción
    </span>
  ) : (
    <span className="whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900 ring-1 ring-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-800">
      ! Revisar
    </span>
  );
}

function leer(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : (v ?? "")).trim();
}

const control =
  "rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";
const th =
  "border-b border-zinc-200 px-2 py-2 text-left text-xs font-medium uppercase tracking-wide text-zinc-500 dark:border-zinc-800 dark:text-zinc-400";
const td = "border-b border-zinc-100 px-2 py-2 align-top text-sm text-zinc-800 dark:border-zinc-800 dark:text-zinc-200";

// Cada causal muestra sus primeros 100 aprendices; «Ver los N restantes» abre esa causal completa
// (`?ver=<causal>`). Con 4.000 aprendices en el centro, pintar todas las filas de todas las causales
// daba una página de 15 MB (13 dic 2026).
const FILAS_POR_CAUSAL = 100;

function Seccion({
  g,
  rol,
  verInstructor,
  completa,
  hrefCompleta,
}: {
  g: GrupoAlertas;
  rol: RolAlertas;
  verInstructor: boolean;
  completa: boolean;
  hrefCompleta: string;
}) {
  const filas = completa ? g.aprendices : g.aprendices.slice(0, FILAS_POR_CAUSAL);
  const faltan = g.aprendices.length - filas.length;
  return (
    <section id={g.causal.toLowerCase()} className="scroll-mt-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-50">{g.etiqueta}</h2>
        <span className="text-sm tabular-nums text-zinc-500 dark:text-zinc-400">
          {g.aprendices.length} {g.aprendices.length === 1 ? "aprendiz" : "aprendices"}
        </span>
        <Tono causal={g.causal} />
      </div>
      <p className="mt-1 max-w-3xl text-xs text-zinc-500 dark:text-zinc-400">{g.regla}</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse">
          <thead>
            <tr>
              <th className={th}>Aprendiz</th>
              <th className={th}>Ficha</th>
              {verInstructor && <th className={th}>Instructor</th>}
              <th className={th}>Qué pasa</th>
              <th className={`${th} print:hidden`}>Ir a</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((a) => {
              const resolver = [
                ...new Map(
                  a.alertas
                    .map((x) => enlaceResolver(rol, x.donde, a.id))
                    .filter((x): x is { href: string; texto: string } => x !== null)
                    .map((x) => [x.href, x]),
                ).values(),
              ];
              return (
                <tr key={a.id}>
                  <td className={`${td} font-medium`}>{a.nombre}</td>
                  <td className={`${td} tabular-nums`}>{a.ficha ?? "Sin ficha"}</td>
                  {verInstructor && <td className={td}>{a.instructor ?? "Sin instructor"}</td>}
                  <td className={td}>
                    <ul className="flex flex-col gap-1">
                      {a.alertas.map((x, i) => (
                        <li key={i}>{x.detalle}</li>
                      ))}
                    </ul>
                  </td>
                  <td className={`${td} print:hidden`}>
                    <div className="flex flex-col gap-1 text-sm">
                      <Link href={`/formulario/expediente/${a.id}`} className="text-emerald-700 underline dark:text-emerald-500">
                        Expediente
                      </Link>
                      {resolver.map((r) => (
                        <Link key={r.href} href={r.href} className="text-emerald-700 underline dark:text-emerald-500">
                          {r.texto}
                        </Link>
                      ))}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {faltan > 0 && (
        <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400 print:hidden">
          Se muestran {filas.length} de {g.aprendices.length}.{" "}
          <Link href={hrefCompleta} className="font-medium text-emerald-700 underline dark:text-emerald-500">
            Ver los {faltan} restantes
          </Link>
          {" "}o usa los filtros de arriba para acotar la lista.
        </p>
      )}
    </section>
  );
}

export default async function AlertasPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser(["INSTRUCTOR", "COORDINADOR", "ADMIN", "COORDINADOR_FORMACION"]);
  const rol = user.role as RolAlertas;
  const esInstructor = rol === "INSTRUCTOR";
  const sp = await searchParams;
  const coordinacion = leer(sp.coordinacion);
  const filtros: FiltrosAlertas = {
    ficha: leer(sp.ficha),
    instructor: esInstructor ? "" : leer(sp.instructor),
    coordinacion: !esInstructor && OPCIONES_COORDINACION.some((o) => o.valor === coordinacion) ? coordinacion : "",
  };
  const r = await construirAlertas({ instructorId: esInstructor ? user.id : null }, filtros);
  const conAlertas = r.grupos.filter((g) => g.aprendices.length > 0);
  const hayFiltros = Boolean(filtros.ficha || filtros.instructor || filtros.coordinacion);
  const ver = leer(sp.ver);
  const hrefCompleta = (causal: string) => {
    const q = new URLSearchParams();
    if (filtros.ficha) q.set("ficha", filtros.ficha);
    if (filtros.instructor) q.set("instructor", filtros.instructor);
    if (filtros.coordinacion) q.set("coordinacion", filtros.coordinacion);
    q.set("ver", causal.toLowerCase());
    return `/formulario/alertas?${q}#${causal.toLowerCase()}`;
  };

  return (
    <div className="flex flex-1 flex-col px-4 py-8 sm:px-8 print:px-0 print:py-0">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 print:text-black">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-sena">{rol === "COORDINADOR_FORMACION" ? "Consultas" : "Acompañamiento"}</p>
          <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">Alertas por causal</h1>
          <p className="max-w-3xl text-sm text-zinc-500 dark:text-zinc-400">
            {esInstructor ? "Los aprendices de tus fichas" : "Los aprendices del centro"} que hoy tienen algo que atender,
            agrupados por causa. Usa las mismas reglas de Seguimiento, Novedades y Planes de mejoramiento; no envía
            correos ni cambia nada. Un aprendiz puede aparecer en varias causales. Los procesos cerrados (Certificado o
            Desertó) no se cuentan.
          </p>
        </div>

        <form method="get" className="flex flex-wrap items-end gap-2 print:hidden">
          <label className="flex flex-col gap-1 text-xs text-zinc-500 dark:text-zinc-400">
            Ficha
            <select name="ficha" defaultValue={filtros.ficha} className={control}>
              <option value="">Todas las fichas</option>
              {r.fichas.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </label>
          {!esInstructor && (
            <>
              <label className="flex flex-col gap-1 text-xs text-zinc-500 dark:text-zinc-400">
                Instructor
                <select name="instructor" defaultValue={filtros.instructor} className={control}>
                  <option value="">Todos los instructores</option>
                  {r.instructores.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.nombre}
                    </option>
                  ))}
                </select>
              </label>
              <SelectorCoordinacion valor={filtros.coordinacion} className={control} />
            </>
          )}
          <button type="submit" className="rounded-md bg-sena px-4 py-1.5 text-sm font-medium text-white hover:bg-sena-oscuro">
            Ver
          </button>
          {hayFiltros && (
            <Link href="/formulario/alertas" className="px-2 py-1.5 text-sm text-zinc-600 underline dark:text-zinc-400">
              Quitar filtros
            </Link>
          )}
        </form>

        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-sm text-zinc-700 dark:text-zinc-300">
            <span className="text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">{r.conAlertas}</span> de{" "}
            <span className="tabular-nums">{r.revisados}</span> aprendices con el proceso abierto tienen al menos una alerta.
          </p>
          <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {r.grupos.map((g) => (
              <li key={g.causal}>
                {g.aprendices.length > 0 ? (
                  <a
                    href={`#${g.causal.toLowerCase()}`}
                    className="flex h-full flex-col gap-1 rounded-lg border border-zinc-200 p-3 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/60"
                  >
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">{g.etiqueta}</span>
                    <span className="flex items-center gap-2">
                      <span className="text-xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50">{g.aprendices.length}</span>
                      <Tono causal={g.causal} />
                    </span>
                  </a>
                ) : (
                  <div className="flex h-full flex-col gap-1 rounded-lg border border-dashed border-zinc-200 p-3 dark:border-zinc-800">
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">{g.etiqueta}</span>
                    <span className="text-sm text-zinc-500 dark:text-zinc-400">✓ Ninguno</span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>

        {conAlertas.length === 0 ? (
          <p className="rounded-xl border border-zinc-200 bg-white p-6 text-sm text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
            {r.revisados === 0
              ? "No hay aprendices con el proceso abierto en esta consulta."
              : "Ningún aprendiz tiene alertas hoy."}
          </p>
        ) : (
          conAlertas.map((g) => (
            <Seccion
              key={g.causal}
              g={g}
              rol={rol}
              verInstructor={!esInstructor}
              completa={ver === g.causal.toLowerCase()}
              hrefCompleta={hrefCompleta(g.causal)}
            />
          ))
        )}
      </div>
    </div>
  );
}
