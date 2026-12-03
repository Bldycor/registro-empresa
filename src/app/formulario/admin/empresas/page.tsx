import { requireUser } from "@/lib/auth-guards";
import { prisma } from "@/lib/prisma";
import { EmpresasAdminPanel } from "@/components/empresas-admin-panel";
import { BuscadorReguladas, CargaReguladas, ConfirmarEmpresa } from "@/components/empresas-verificacion";
import { estadoListaReguladas } from "@/lib/empresas-reguladas";
import { USUARIO_REAL } from "@/lib/entrenamiento";

export const dynamic = "force-dynamic";

const fecha = (d: Date) =>
  d.toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Bogota" });
const tarjeta = "flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900";

// Catálogo de empresas co-formadoras y sus sedes: lo administran el administrador y Coordinación.
// Desde el 3 dic 2026 el aprendiz también registra la suya cuando el NIT está en la lista de
// empresas reguladas o en el RUES; aquí arriba quedan las que esperan revisión.
export default async function EmpresasPage() {
  // El catálogo lo administran el administrador y Coordinación (decisión del 9 oct 2026).
  await requireUser(["ADMIN", "COORDINADOR"]);

  const [porVerificar, solicitudes, lista] = await Promise.all([
    prisma.empresa.findMany({
      where: { verificada: false },
      select: {
        id: true,
        nit: true,
        nombre: true,
        direccion: true,
        departamento: true,
        municipio: true,
        fuenteNombre: true,
        createdAt: true,
        creadoPor: { select: { nombres: true, apellidos: true } },
        _count: { select: { perfiles: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.solicitudEmpresa.findMany({
      where: { aprendiz: USUARIO_REAL },
      select: {
        nit: true,
        createdAt: true,
        aprendiz: { select: { nombres: true, apellidos: true, ficha: { select: { codigo: true } } } },
      },
      orderBy: { createdAt: "asc" },
    }),
    estadoListaReguladas(),
  ]);

  // Una solicitud deja de estar pendiente en cuanto existe una empresa con ese NIT.
  const registradas = new Set(
    (await prisma.empresa.findMany({ where: { nit: { in: solicitudes.map((s) => s.nit) } }, select: { nit: true } })).map(
      (e) => e.nit,
    ),
  );
  const pendientes = new Map<string, { nit: string; desde: Date; aprendices: string[] }>();
  for (const s of solicitudes) {
    if (registradas.has(s.nit)) continue;
    const quien = `${s.aprendiz.nombres} ${s.aprendiz.apellidos}${s.aprendiz.ficha ? ` (ficha ${s.aprendiz.ficha.codigo})` : ""}`;
    const p = pendientes.get(s.nit);
    if (p) p.aprendices.push(quien);
    else pendientes.set(s.nit, { nit: s.nit, desde: s.createdAt, aprendices: [quien] });
  }

  return (
    <div className="flex flex-1 flex-col px-4 py-10 sm:px-8">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
        <div>
          <h1 className="mb-1 text-2xl font-semibold text-zinc-900 dark:text-zinc-50">Empresas</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            El registro oficial de las empresas donde los aprendices hacen la práctica. Cada empresa se identifica
            por su NIT, con su razón social oficial y su ubicación según el DANE. El aprendiz escribe el NIT y SEPA la
            busca aquí, en la lista de empresas reguladas y en el RUES: si la encuentra en la lista o en el RUES, el
            aprendiz la registra con la dirección de su sede y queda abajo, «por verificar». Si la empresa tiene
            varias sedes con el mismo NIT, agrégalas en «Sedes»: cada aprendiz elige la suya.
          </p>
        </div>

        <section className={tarjeta}>
          <div>
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
              Por verificar <span className="font-normal text-zinc-500 dark:text-zinc-400">· {porVerificar.length}</span>
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              Empresas que registró un aprendiz con la razón social de la lista o del RUES y la dirección que él
              escribió. Si todo está bien, pulsa «Confirmar». Para corregir algo, búscala abajo en el catálogo y pulsa
              «Editar»: al guardar, también queda verificada.
            </p>
          </div>
          {porVerificar.length === 0 ? (
            <p className="text-sm text-zinc-500 dark:text-zinc-400">No hay empresas por verificar.</p>
          ) : (
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {porVerificar.map((e) => (
                <li key={e.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div className="min-w-0 text-sm">
                    <p className="font-medium text-zinc-900 dark:text-zinc-100">{e.nombre}</p>
                    <p className="text-zinc-600 dark:text-zinc-400">
                      NIT <span className="font-mono tabular-nums">{e.nit}</span> · nombre tomado de{" "}
                      {e.fuenteNombre === "RUES" ? "el RUES" : "la lista de empresas reguladas"}
                    </p>
                    <p className="text-zinc-700 dark:text-zinc-300">
                      {e.direccion}
                      {e.municipio ? `, ${e.municipio} (${e.departamento})` : ""}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      La registró {e.creadoPor ? `${e.creadoPor.nombres} ${e.creadoPor.apellidos}` : "un aprendiz"} el{" "}
                      {fecha(e.createdAt)} · {e._count.perfiles} {e._count.perfiles === 1 ? "aprendiz" : "aprendices"}
                    </p>
                  </div>
                  <ConfirmarEmpresa id={e.id} />
                </li>
              ))}
            </ul>
          )}
        </section>

        {pendientes.size > 0 && (
          <section className={tarjeta}>
            <div>
              <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
                NIT sin registrar <span className="font-normal text-zinc-500 dark:text-zinc-400">· {pendientes.size}</span>
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                Los aprendices escribieron estos NIT y no aparecen en SEPA, en la lista de reguladas ni en el RUES (por
                ejemplo, una entidad pública). Confirma el NIT con el aprendiz y regístrala abajo en «Registrar
                empresa». En cuanto exista, sale de esta lista y el aprendiz ya puede guardar.
              </p>
            </div>
            <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
              {[...pendientes.values()].map((p) => (
                <li key={p.nit} className="py-2">
                  <span className="font-mono tabular-nums font-medium text-zinc-900 dark:text-zinc-100">{p.nit}</span>
                  <span className="text-zinc-600 dark:text-zinc-400"> · desde el {fecha(p.desde)} · {p.aprendices.join(", ")}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className={tarjeta}>
          <div>
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">Lista de empresas reguladas</h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {lista.total > 0
                ? `${lista.total.toLocaleString("es-CO")} empresas, cargadas el ${fecha(lista.cargadaEn!)}. `
                : "Todavía no hay ninguna lista cargada. "}
              Sirve para que el aprendiz encuentre su empresa por el NIT con su razón social oficial. Cuando el SENA
              entregue una lista nueva, súbela aquí: reemplaza la anterior completa. El Excel (.xlsx) necesita las
              columnas «NIT» y «Razón social», y si la tiene, «Regional»; el NIT puede ir con o sin dígito de
              verificación. Primero se revisa y después se confirma.
            </p>
          </div>
          <CargaReguladas />
          {lista.total > 0 && <BuscadorReguladas />}
        </section>

        <EmpresasAdminPanel />
      </div>
    </div>
  );
}
