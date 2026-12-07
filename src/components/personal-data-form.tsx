"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { PersonalUpdateBaseSchema, type PersonalUpdateInput } from "@/lib/validations";
import { SelectorMunicipio } from "@/components/selector-municipio";

type PersonalData = {
  nombres: string;
  apellidos: string;
  cedula: string;
  codigoFicha: string;
  email: string;
  celular: string;
  direccionResidencia: string;
  departamento: string | null;
  ciudad: string | null;
};

export function PersonalDataForm({
  initialData,
  codigoFichaLabel = "Código de ficha",
  correoCalendario: correoCalendarioInicial,
}: {
  initialData: PersonalData;
  codigoFichaLabel?: string;
  // Solo el perfil del instructor lo pasa (7 dic 2026): sin él, el campo no aparece.
  correoCalendario?: string;
}) {
  const router = useRouter();
  const { update } = useSession();
  const [saved, setSaved] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [ubicacion, setUbicacion] = useState({ departamento: initialData.departamento ?? "", ciudad: initialData.ciudad ?? "" });
  const [erroresUbicacion, setErroresUbicacion] = useState<{ departamento?: string; ciudad?: string }>({});
  const conCorreoCalendario = correoCalendarioInicial !== undefined;
  const [correoCalendario, setCorreoCalendario] = useState(correoCalendarioInicial ?? "");
  const [errorCorreoCalendario, setErrorCorreoCalendario] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PersonalUpdateInput>({
    resolver: zodResolver(PersonalUpdateBaseSchema),
    defaultValues: {
      email: initialData.email,
      celular: initialData.celular,
      direccionResidencia: initialData.direccionResidencia,
    },
  });

  useEffect(() => {
    reset({
      email: initialData.email,
      celular: initialData.celular,
      direccionResidencia: initialData.direccionResidencia,
    });
  }, [initialData, reset]);

  async function onSubmit(values: PersonalUpdateInput) {
    setSaved(false);
    setServerError(null);
    setErroresUbicacion({});
    setErrorCorreoCalendario(null);

    const res = await fetch("/api/account", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...values, ...ubicacion, ...(conCorreoCalendario ? { correoCalendario } : {}) }),
    });

    if (!res.ok) {
      const data = await res.json();
      if (data.error?.email) {
        setError("email", { message: data.error.email[0] });
      } else if (data.error?.correoCalendario) {
        setErrorCorreoCalendario(data.error.correoCalendario[0]);
      } else if (data.error?.departamento || data.error?.ciudad) {
        setErroresUbicacion({ departamento: data.error.departamento?.[0], ciudad: data.error.ciudad?.[0] });
      } else {
        setServerError("No se pudo actualizar la información.");
      }
      return;
    }

    await update({ email: values.email });
    setSaved(true);
    router.refresh();
  }

  return (
    <div className="w-full max-w-2xl rounded-xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="mb-1 text-xl font-semibold text-zinc-900 dark:text-zinc-50">
        Datos personales
      </h2>
      <p className="mb-6 text-sm text-zinc-500 dark:text-zinc-400">
        Los datos de identificación no se pueden modificar. Puedes actualizar tu correo,
        celular, dirección, departamento y municipio de residencia.
      </p>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <ReadOnlyField label="Nombres" value={initialData.nombres} />
        <ReadOnlyField label="Apellidos" value={initialData.apellidos} />
        <ReadOnlyField label="Cédula" value={initialData.cedula} />
        <ReadOnlyField label={codigoFichaLabel} value={initialData.codigoFicha} />
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
        <Field label="Correo electrónico" error={errors.email?.message}>
          <input type="email" {...register("email")} className={inputClass} />
        </Field>

        {conCorreoCalendario && (
          <Field label="Otro correo para el calendario (opcional)" error={errorCorreoCalendario ?? undefined}>
            <input
              type="email"
              value={correoCalendario}
              onChange={(e) => setCorreoCalendario(e.target.value)}
              placeholder="Ej.: tu correo de Outlook si el principal es de Gmail"
              className={inputClass}
            />
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Si usas Google y Microsoft (Outlook o Teams), escribe aquí el otro correo. Las citaciones, sus
              cambios y los recordatorios llegarán a los dos, para que la reunión aparezca en ambos
              calendarios con el mismo enlace de videollamada.
            </p>
          </Field>
        )}

        <Field label="Celular" error={errors.celular?.message}>
          <input {...register("celular")} className={inputClass} />
        </Field>

        <Field
          label="Dirección de residencia"
          error={errors.direccionResidencia?.message}
        >
          <input {...register("direccionResidencia")} className={inputClass} />
        </Field>

        <SelectorMunicipio
          departamento={ubicacion.departamento}
          ciudad={ubicacion.ciudad}
          onChange={setUbicacion}
          errores={erroresUbicacion}
          claseCampo={inputClass}
        />

        {serverError && <p className="text-sm text-red-600">{serverError}</p>}
        {saved && (
          <p className="text-sm text-green-600">Datos personales actualizados correctamente.</p>
        )}

        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-2 rounded-md bg-sena px-4 py-2 text-sm font-medium text-white hover:bg-sena-oscuro disabled:opacity-50 dark:bg-sena dark:text-white dark:hover:bg-sena-oscuro"
        >
          {isSubmitting ? "Guardando..." : "Actualizar datos personales"}
        </button>
      </form>
    </div>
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

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm font-medium text-zinc-700 dark:text-zinc-300">{label}</label>
      <input
        value={value}
        disabled
        readOnly
        className="rounded-md border border-zinc-200 bg-zinc-100 px-3 py-2 text-sm text-zinc-500 dark:border-zinc-800 dark:bg-zinc-800 dark:text-zinc-400"
      />
    </div>
  );
}
