"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

// Botón que prepara o restaura el caso de entrenamiento, con confirmación.
export function RestaurarEntrenamiento({ preparado }: { preparado: boolean }) {
  const router = useRouter();
  const [confirmando, setConfirmando] = useState(false);
  const [trabajando, setTrabajando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const accion = preparado ? "Restaurar el caso" : "Preparar el caso";

  async function restaurar() {
    setTrabajando(true);
    setError(null);
    setAviso(null);
    try {
      const res = await fetch("/api/coordinador/entrenamiento", { method: "POST" });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error);
      setAviso(
        preparado
          ? "Listo: el caso quedó como al principio. Las sesiones abiertas con las cuentas de entrenamiento siguen funcionando."
          : "Listo: el caso de entrenamiento está preparado. Ya pueden ingresar con las cuentas de abajo.",
      );
      router.refresh();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se pudo preparar el caso. Vuelve a intentarlo.");
    } finally {
      setTrabajando(false);
      setConfirmando(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {aviso && (
        <p role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          {aviso}
        </p>
      )}
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      {confirmando ? (
        <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
          {preparado
            ? "Se borra todo lo que hicieron quienes se entrenaron (entregas, avales, sesiones) y el caso vuelve a empezar. ¿Continuar?"
            : "Se crean las tres cuentas, la ficha 9999900 y sus evidencias. ¿Continuar?"}
          <button
            type="button"
            disabled={trabajando}
            onClick={restaurar}
            className="rounded-md bg-sena px-4 py-1.5 font-medium text-white hover:bg-sena-oscuro disabled:opacity-50"
          >
            {trabajando ? "Preparando…" : `Sí, ${accion.toLowerCase()}`}
          </button>
          <button type="button" disabled={trabajando} onClick={() => setConfirmando(false)} className="underline">
            No
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirmando(true)}
          className="self-start rounded-md bg-sena px-4 py-2 text-sm font-medium text-white hover:bg-sena-oscuro"
        >
          {accion}
        </button>
      )}
    </div>
  );
}
