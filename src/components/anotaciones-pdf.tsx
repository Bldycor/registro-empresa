"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import type { TipoEvidenciaPdf } from "@/lib/anotaciones-pdf-reglas";

const VisorAnotaciones = dynamic(() => import("@/components/anotaciones-pdf-visor").then((m) => m.VisorAnotaciones), {
  ssr: false,
});

// Anotaciones del revisor sobre el PDF de una evidencia (13 dic 2026). El revisor hace clic en un punto
// de la página y escribe la nota; el PDF original no se toca. El aprendiz y los demás las leen cuando
// la evidencia ya se decidió. Ver `src/lib/anotaciones-pdf-reglas.ts`.

export const botonClase =
  "inline-flex w-fit items-center gap-1 rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800";

export const consulta = (tipo: TipoEvidenciaPdf, id: string) => `tipo=${tipo}&id=${encodeURIComponent(id)}`;

// Botón que abre el visor. Con `soloSiHay`, primero pregunta cuántas anotaciones puede ver esta persona
// y no se muestra si no hay ninguna (lo usan el aprendiz y el expediente).
export function AnotacionesPdf({
  tipo,
  id,
  soloSiHay = false,
}: {
  tipo: TipoEvidenciaPdf;
  id: string;
  soloSiHay?: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const [cantidad, setCantidad] = useState<number | null>(null);

  useEffect(() => {
    if (!soloSiHay) return;
    let vigente = true;
    fetch(`/api/anotaciones?${consulta(tipo, id)}&conteo=1`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => vigente && setCantidad(typeof d?.cantidad === "number" ? d.cantidad : 0))
      .catch(() => vigente && setCantidad(0));
    return () => {
      vigente = false;
    };
  }, [soloSiHay, tipo, id]);

  if (soloSiHay && !cantidad) return null;

  return (
    <>
      <button type="button" onClick={() => setAbierto(true)} className={botonClase}>
        <span aria-hidden>📍</span>
        {soloSiHay ? `Ver anotaciones del revisor (${cantidad})` : "Anotaciones en el PDF"}
      </button>
      {abierto && (
        <VisorAnotaciones
          tipo={tipo}
          id={id}
          onCerrar={(n) => {
            setAbierto(false);
            if (soloSiHay && n !== null) setCantidad(n);
          }}
        />
      )}
    </>
  );
}
