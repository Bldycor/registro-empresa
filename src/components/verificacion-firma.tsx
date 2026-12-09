"use client";

import Link from "next/link";
import { useState } from "react";
import type { VerificacionPublica } from "@/lib/firma-aval-texto";

// Compara un PDF con lo firmado en SEPA (9 dic 2026). La huella SHA-256 se calcula aquí, en el
// navegador: el archivo nunca sale del equipo de quien verifica. Con `esperado` (la página de un
// código) compara contra esas dos huellas; sin él, busca en SEPA qué firma tiene esa huella.

type Estado =
  | { tipo: "inicial" }
  | { tipo: "calculando" }
  | { tipo: "original" | "sellado"; codigo?: string }
  | { tipo: "no-coincide" }
  | { tipo: "error"; mensaje: string };

async function huellaDe(archivo: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await archivo.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function VerificadorArchivo({
  esperado,
}: {
  esperado?: Pick<VerificacionPublica, "codigo" | "huellaOriginal" | "huellaSellada">;
}) {
  const [estado, setEstado] = useState<Estado>({ tipo: "inicial" });
  const [nombre, setNombre] = useState("");

  async function revisar(archivo: File | undefined) {
    if (!archivo) return;
    setNombre(archivo.name);
    setEstado({ tipo: "calculando" });
    try {
      const huella = await huellaDe(archivo);
      if (esperado) {
        if (huella === esperado.huellaOriginal) return setEstado({ tipo: "original" });
        if (huella === esperado.huellaSellada) return setEstado({ tipo: "sellado" });
        return setEstado({ tipo: "no-coincide" });
      }
      const res = await fetch(`/api/verificar?huella=${huella}`);
      if (res.status === 404) return setEstado({ tipo: "no-coincide" });
      const data = await res.json();
      if (!res.ok) return setEstado({ tipo: "error", mensaje: data.error ?? "No se pudo verificar." });
      const firma = data.firma as VerificacionPublica & { coincide: "original" | "sellado" };
      setEstado({ tipo: firma.coincide, codigo: firma.codigo });
    } catch {
      setEstado({ tipo: "error", mensaje: "No se pudo leer el archivo. Intenta con otro." });
    }
  }

  return (
    <div className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
      <p className="text-sm font-medium text-zinc-900 dark:text-zinc-50">
        {esperado ? "¿Es este el documento firmado?" : "Verificar con el archivo"}
      </p>
      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
        Elige el PDF. SEPA compara su huella con la del documento firmado; el archivo no se sube, se
        revisa en tu equipo.
      </p>
      <label className="mt-3 inline-flex cursor-pointer items-center gap-2 rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800">
        Elegir PDF
        <input
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          onChange={(e) => revisar(e.target.files?.[0])}
        />
      </label>
      {nombre && <span className="ml-2 text-xs text-zinc-500 dark:text-zinc-400">{nombre}</span>}

      <div aria-live="polite" className="mt-3 text-sm">
        {estado.tipo === "calculando" && <p className="text-zinc-500 dark:text-zinc-400">Revisando el archivo…</p>}
        {(estado.tipo === "original" || estado.tipo === "sellado") && (
          <p className="rounded-md bg-sena-claro px-3 py-2 text-azul dark:bg-emerald-900/20 dark:text-emerald-400">
            <span aria-hidden>✓ </span>
            {estado.tipo === "original"
              ? "Coincide exactamente con el formato original que se firmó."
              : "Coincide exactamente con la copia sellada de ese formato."}
            {estado.codigo && (
              <>
                {" "}
                <Link href={`/verificar/${estado.codigo}`} className="font-medium underline">
                  Ver la firma {estado.codigo}
                </Link>
              </>
            )}
          </p>
        )}
        {estado.tipo === "no-coincide" && (
          <p className="rounded-md bg-red-50 px-3 py-2 text-red-800 dark:bg-red-900/20 dark:text-red-300">
            <span aria-hidden>✕ </span>
            {esperado
              ? "No coincide: este archivo no es el que se firmó con este código, o fue modificado después."
              : "Este archivo no coincide con ningún documento firmado en SEPA, o fue modificado después de firmarse."}
          </p>
        )}
        {estado.tipo === "error" && <p className="text-red-700 dark:text-red-400">{estado.mensaje}</p>}
      </div>
      {esperado && !esperado.huellaOriginal && (
        <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
          Al firmar no se pudo leer el formato, así que solo se puede comparar con la copia sellada.
        </p>
      )}
    </div>
  );
}
