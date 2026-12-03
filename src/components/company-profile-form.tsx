"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ProfileSchema, type ProfileInput } from "@/lib/validations";
import { SelectorMunicipio } from "@/components/selector-municipio";

export function CompanyProfileForm({
  mode,
  defaultValues,
}: {
  mode: "create" | "update";
  defaultValues?: ProfileInput;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [completedCreate, setCompletedCreate] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<ProfileInput>({
    resolver: zodResolver(ProfileSchema),
    defaultValues,
  });

  // La empresa se busca por el NIT, con o sin dígito de verificación (3 dic 2026): en el catálogo
  // de SEPA, en la lista de empresas reguladas y en el RUES. Si está en el catálogo se elige; si
  // está en la lista o en el RUES, el aprendiz solo escribe la dirección de su sede y la registra
  // («por verificar» para Coordinación); si no está en ninguna parte, al guardar se le avisa a
  // Coordinación para que la registre.
  type Coformador = { nombre: string; cargo: string; correo: string; celular: string; sucursalId: string | null };
  type Busqueda =
    | { estado: "vacio" }
    | { estado: "buscando" }
    | { estado: "invalido"; error: string }
    | { estado: "no-hallada"; nit: string; ruesNoResponde: boolean }
    | {
        estado: "oficial";
        nit: string;
        razonSocial: string;
        fuente: "REGULADAS" | "RUES";
        estadoMatricula: string | null;
      }
    | {
        estado: "encontrada";
        nit: string;
        nombre: string;
        direccion: string;
        departamento: string | null;
        municipio: string | null;
        sucursales: { id: string; nombre: string; direccion: string; departamento: string; municipio: string }[];
        coformadores: Coformador[];
      };
  const [busqueda, setBusqueda] = useState<Busqueda>({ estado: "vacio" });
  const departamentoSede = watch("departamentoSede") ?? "";
  const municipioSede = watch("municipioSede") ?? "";
  const correoCoformador = watch("correoCoformador") ?? "";

  function elegirCoformador(c: Coformador) {
    const opciones = { shouldValidate: true, shouldDirty: true };
    setValue("nombreCoformador", c.nombre, opciones);
    setValue("cargoCoformador", c.cargo, opciones);
    setValue("correoCoformador", c.correo, opciones);
    setValue("celularCoformador", c.celular, opciones);
  }
  const nitEscrito = watch("nitEmpresa") ?? "";
  // Sin guion, el NIT admite dos lecturas (con o sin el DV al final) y SEPA elige una: si la empresa
  // que aparece no es la suya, el aprendiz lo escribe con guion y ya no hay duda.
  const sinGuion = !nitEscrito.includes("-");
  const sedeElegida = watch("sucursalId") ?? "";

  useEffect(() => {
    const nit = nitEscrito.trim();
    if (!nit) {
      setBusqueda({ estado: "vacio" });
      return;
    }
    setBusqueda({ estado: "buscando" });
    // Se espera a que deje de escribir para no consultar letra por letra.
    const espera = setTimeout(() => {
      fetch(`/api/empresas/buscar?nit=${encodeURIComponent(nit)}`)
        .then((res) => res.json())
        .then((d) => {
          if (!d.valido) setBusqueda({ estado: "invalido", error: d.error });
          else if (!d.empresa && d.oficial) setBusqueda({ estado: "oficial", nit: d.nit, ...d.oficial });
          else if (!d.empresa) setBusqueda({ estado: "no-hallada", nit: d.nit, ruesNoResponde: Boolean(d.ruesNoResponde) });
          else {
            setBusqueda({ estado: "encontrada", ...d.empresa, nit: d.nit, coformadores: d.coformadores ?? [] });
            // Si la sede elegida no es de esta empresa (cambió el NIT), vuelve a la principal.
            const sedes: { id: string }[] = d.empresa.sucursales ?? [];
            const actual = (getValues("sucursalId") ?? "").trim();
            if (actual && !sedes.some((s) => s.id === actual)) setValue("sucursalId", "");
          }
        })
        .catch(() => setBusqueda({ estado: "invalido", error: "No se pudo consultar el NIT. Inténtalo de nuevo." }));
    }, 500);
    return () => clearTimeout(espera);
  }, [nitEscrito, setValue, getValues]);

  useEffect(() => {
    if (defaultValues) reset(defaultValues);
  }, [defaultValues, reset]);

  async function onSubmit(values: ProfileInput) {
    setSaved(false);
    setSubmitError(null);

    let res: Response;
    try {
      res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
    } catch {
      setSubmitError(
        "No se pudo conectar con el servidor. Verifica tu conexión e inténtalo de nuevo."
      );
      return;
    }

    if (!res.ok) {
      let message = "No se pudo guardar la información. Inténtalo de nuevo.";
      try {
        const data = await res.json();
        if (typeof data?.error === "string") {
          message = data.error;
        } else if (data?.error && typeof data.error === "object") {
          const firstField = Object.values(data.error).flat()[0];
          if (typeof firstField === "string") message = firstField;
        }
      } catch {
        // Respuesta sin cuerpo JSON; se usa el mensaje genérico.
      }
      setSubmitError(message);
      return;
    }

    if (mode === "create") {
      // OJO: no llamar router.refresh() aquí. FormularioPage (el server component de
      // /formulario) redirige a /formulario/actualizar en cuanto detecta que el perfil ya
      // existe — si refrescamos mientras seguimos en esta misma ruta, esa redirección se
      // dispara de inmediato y le salta al usuario la pantalla de confirmación sin que
      // alcance a verla ni a hacer clic en "Continuar". Al navegar con los botones de abajo
      // (router.push a otra ruta) el menú y las páginas siguientes ya leen datos frescos.
      setCompletedCreate(true);
      return;
    }

    setSaved(true);
    router.refresh();
  }

  if (completedCreate) {
    return (
      <div className="w-full max-w-2xl rounded-xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-green-100 text-xl font-bold text-green-700 dark:bg-green-900/40 dark:text-green-400">
          ✓
        </div>
        <h1 className="mb-1 text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          Información de la empresa guardada
        </h1>
        <p className="mb-6 text-sm text-zinc-500 dark:text-zinc-400">
          Ya registramos los datos de tu empresa y de tu coformador. El siguiente paso es
          agendar la <strong>concertación de funciones</strong>: tu primera evaluación de la
          Etapa Productiva.
        </p>

        <div className="flex flex-col gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => {
              // push cambia de ruta (ya no estamos en /formulario, así que no dispara su
              // redirect); refresh fuerza que el layout compartido (el menú) relea el
              // perfil recién creado en vez de reusar la versión en caché de antes de guardar.
              router.push("/formulario/etapa-productiva");
              router.refresh();
            }}
            className="rounded-md bg-sena px-4 py-2 text-sm font-medium text-white hover:bg-sena-oscuro dark:bg-sena dark:text-white dark:hover:bg-sena-oscuro"
          >
            Continuar a Concertación de funciones →
          </button>
          <button
            type="button"
            onClick={() => {
              router.push("/formulario/actualizar");
              router.refresh();
            }}
            className="rounded-md border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            Ver o editar mis datos
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-2xl rounded-xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <h1 className="mb-1 text-2xl font-semibold text-zinc-900 dark:text-zinc-50">
          {mode === "create"
            ? "Información del lugar donde va a laborar"
            : "Actualizar información de la empresa"}
        </h1>
        <p className="mb-6 text-sm text-zinc-500 dark:text-zinc-400">
          {mode === "create"
            ? "Completa los datos de la empresa patrocinadora y del coformador."
            : "Puedes actualizar los datos de la empresa patrocinadora y del coformador cuando lo necesites."}
        </p>

        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5">
          <fieldset className="flex flex-col gap-4">
            <legend className="mb-1 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
              Empresa patrocinadora
            </legend>

            <Field label="NIT de la empresa" error={errors.nitEmpresa?.message}>
              <input
                {...register("nitEmpresa")}
                className={inputClass}
                placeholder="Ejemplo: 811045607"
                inputMode="numeric"
                autoComplete="off"
              />
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Con o sin el dígito de verificación. SEPA busca tu empresa en su registro, en la lista
                de empresas del SENA y en el RUES, y toma de allí el nombre oficial.
              </p>
            </Field>

            {busqueda.estado === "buscando" && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Buscando la empresa en SEPA, en la lista de empresas y en el RUES…</p>
            )}
            {busqueda.estado === "invalido" && (
              <p className="text-sm text-red-600">{busqueda.error}</p>
            )}
            {busqueda.estado === "no-hallada" && (
              <div className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-900/20 dark:text-amber-300">
                {busqueda.ruesNoResponde ? (
                  <p>
                    No encontramos el NIT <strong>{busqueda.nit}</strong> en SEPA ni en la lista de empresas, y el
                    RUES no respondió. Espera unos minutos y vuelve a escribirlo.
                  </p>
                ) : (
                  <p>
                    No encontramos el NIT <strong>{busqueda.nit}</strong> en SEPA, en la lista de empresas ni en el
                    RUES. Revisa el número con tu empresa. Si está bien, completa los datos de tu coformador y
                    pulsa «Guardar»: le avisaremos a Coordinación para que registre la empresa, y cuando lo haga
                    vuelves a guardar.
                  </p>
                )}
              </div>
            )}
            {busqueda.estado === "oficial" && (
              <div className="flex flex-col gap-4 rounded-md border border-emerald-200 bg-emerald-50/60 p-3 dark:border-emerald-900 dark:bg-emerald-950/30">
                <div className="text-sm text-zinc-800 dark:text-zinc-200">
                  <p className="text-[11px] uppercase tracking-wide text-emerald-800 dark:text-emerald-300">
                    Encontrada en {busqueda.fuente === "REGULADAS" ? "la lista de empresas del SENA" : "el RUES"} · NIT {busqueda.nit}
                  </p>
                  <p className="mt-0.5 font-semibold">{busqueda.razonSocial}</p>
                  {busqueda.estadoMatricula && busqueda.estadoMatricula !== "ACTIVA" && (
                    <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">
                      En el RUES la matrícula figura como «{busqueda.estadoMatricula}». Confírmalo con tu empresa.
                    </p>
                  )}
                  <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                    Si es tu empresa, escribe la dirección de la sede donde haces la práctica. Al guardar, la
                    empresa queda registrada en SEPA y Coordinación la revisa.
                  </p>
                  {sinGuion && <OtraEmpresa />}
                </div>
                <Field label="Dirección de la sede" error={errors.direccionSede?.message}>
                  <input {...register("direccionSede")} className={inputClass} placeholder="Ejemplo: Calle 50 # 45-20" />
                </Field>
                <SelectorMunicipio
                  departamento={departamentoSede}
                  ciudad={municipioSede}
                  onChange={(v) => {
                    setValue("departamentoSede", v.departamento, { shouldDirty: true });
                    setValue("municipioSede", v.ciudad, { shouldDirty: true });
                  }}
                  errores={{ departamento: errors.departamentoSede?.message, ciudad: errors.municipioSede?.message }}
                  claseCampo={inputClass}
                />
              </div>
            )}
            {busqueda.estado === "encontrada" && (() => {
              // Un NIT puede tener varias sedes (9 oct 2026): la dirección es la de la sede elegida.
              const sede = busqueda.sucursales.find((s) => s.id === sedeElegida);
              const direccion = sede
                ? `${sede.direccion}, ${sede.municipio} (${sede.departamento})`
                : `${busqueda.direccion}${busqueda.municipio ? `, ${busqueda.municipio} (${busqueda.departamento})` : ""}`;
              return (
                <>
                  {busqueda.sucursales.length > 0 && (
                    <Field label="Sede donde haces la práctica" error={errors.sucursalId?.message}>
                      <select {...register("sucursalId")} className={`${inputClass} w-full min-w-0 max-w-full truncate`}>
                        <option value="">Sede principal — {busqueda.direccion}{busqueda.municipio ? `, ${busqueda.municipio}` : ""}</option>
                        {busqueda.sucursales.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.nombre} — {s.direccion}, {s.municipio}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                        Esta empresa tiene varias sedes con el mismo NIT. Si tu sede no aparece, pídele a
                        Coordinación que la registre.
                      </p>
                    </Field>
                  )}
                  {sinGuion && <OtraEmpresa />}
                  <dl className="grid grid-cols-1 gap-3 rounded-md border border-zinc-200 p-3 dark:border-zinc-800 sm:grid-cols-2">
                    <div>
                      <dt className="text-[11px] uppercase tracking-wide text-zinc-400 dark:text-zinc-500">Empresa</dt>
                      <dd className="text-sm text-zinc-800 dark:text-zinc-200">
                        {busqueda.nombre}
                        {sede ? <span className="block text-xs text-zinc-500 dark:text-zinc-400">{sede.nombre}</span> : null}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] uppercase tracking-wide text-zinc-400 dark:text-zinc-500">Dirección</dt>
                      <dd className="text-sm text-zinc-800 dark:text-zinc-200">{direccion}</dd>
                    </div>
                  </dl>
                </>
              );
            })()}
            {busqueda.estado === "vacio" && defaultValues?.empresaPatrocinadora && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Empresa que tenías registrada: <strong>{defaultValues.empresaPatrocinadora}</strong>.
                Escribe su NIT para enlazarla al registro oficial.
              </p>
            )}
          </fieldset>

          <fieldset className="flex flex-col gap-4">
            <legend className="mb-1 text-sm font-semibold text-zinc-800 dark:text-zinc-200">
              Coformador
            </legend>
            <p className="-mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              Estos datos los escribes y actualizas tú. Si tu coformador cambia durante la etapa
              productiva, cambia aquí sus datos y guarda; registra también la novedad «Cambio de
              coformador» en Novedades para que tu instructor quede enterado.
            </p>

            {busqueda.estado === "encontrada" && (() => {
              // Coformadores que ya registraron otros aprendices en esta misma sede (3 dic 2026).
              const deLaSede = busqueda.coformadores.filter((c) => (c.sucursalId ?? "") === sedeElegida);
              if (deLaSede.length === 0) return null;
              return (
                <div className="flex flex-col gap-2 rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
                  <p className="text-sm text-zinc-700 dark:text-zinc-300">
                    ¿Tu coformador es uno de estos? Ya lo registraron otros aprendices de esta sede. Elígelo y
                    revisa sus datos; si es otra persona, escríbela abajo.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {deLaSede.map((c) => {
                      const elegido = correoCoformador.trim().toLowerCase() === c.correo.toLowerCase();
                      return (
                        <button
                          key={`${c.correo}|${c.sucursalId ?? ""}`}
                          type="button"
                          onClick={() => elegirCoformador(c)}
                          aria-pressed={elegido}
                          className={`rounded-full border px-3 py-1 text-left text-sm ${
                            elegido
                              ? "border-sena bg-sena text-white"
                              : "border-zinc-300 text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                          }`}
                        >
                          {c.nombre}
                          {c.cargo ? <span className={elegido ? "text-white/80" : "text-zinc-500 dark:text-zinc-400"}> · {c.cargo}</span> : null}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            <Field label="Nombre del coformador" error={errors.nombreCoformador?.message}>
              <input {...register("nombreCoformador")} className={inputClass} />
            </Field>

            <Field label="Cargo del coformador" error={errors.cargoCoformador?.message}>
              <input {...register("cargoCoformador")} className={inputClass} />
            </Field>

            <Field label="Correo del coformador" error={errors.correoCoformador?.message}>
              <input type="email" {...register("correoCoformador")} className={inputClass} />
            </Field>

            <Field label="Celular del coformador" error={errors.celularCoformador?.message}>
              <input {...register("celularCoformador")} className={inputClass} />
            </Field>
          </fieldset>

          {saved && (
            <p className="text-sm text-green-600">Información actualizada correctamente.</p>
          )}

          {submitError && (
            <p className="text-sm text-red-600" role="alert">
              {submitError}
            </p>
          )}

          <button
            type="submit"
            disabled={isSubmitting || !["encontrada", "oficial", "no-hallada"].includes(busqueda.estado)}
            className="mt-2 rounded-md bg-sena px-4 py-2 text-sm font-medium text-white hover:bg-sena-oscuro disabled:opacity-50 dark:bg-sena dark:text-white dark:hover:bg-sena-oscuro"
          >
            {isSubmitting
              ? "Guardando..."
              : mode === "create"
                ? "Guardar información"
                : "Actualizar información"}
          </button>
        </form>
    </div>
  );
}

function OtraEmpresa() {
  return (
    <p className="text-xs text-zinc-500 dark:text-zinc-400">
      ¿No es tu empresa? Escribe el NIT con guion y dígito de verificación, por ejemplo 811045607-6.
    </p>
  );
}

const inputClass =
  "rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-950";

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300">{label}</label>
      {children}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
