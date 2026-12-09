import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { FormularioCodigo, MarcoVerificacion } from "@/components/marco-verificacion";
import { VerificadorArchivo } from "@/components/verificacion-firma";
import { normalizarCodigo } from "@/lib/firma-aval-texto";

// Verificación pública de la firma electrónica de aval (9 dic 2026). Sin sesión: la usa quien
// tiene el documento en la mano. Ver `verificacionPublica` en src/lib/firma-aval.ts.
export const metadata: Metadata = { title: "Verificar firma · SEPA", robots: { index: false } };

export default async function VerificarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const texto = (await searchParams).codigo;
  const escrito = typeof texto === "string" ? texto : "";
  const codigo = escrito ? normalizarCodigo(escrito) : null;
  if (codigo) redirect(`/verificar/${codigo}`);

  return (
    <MarcoVerificacion>
      <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">Verificar un documento firmado</h1>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
        Los formatos GFPI-F-023 avalados en SEPA llevan un código de verificación en la constancia de la
        firma y al pie de cada página de la copia sellada.
      </p>
      <div className="mt-5">
        <FormularioCodigo codigo={escrito} />
        {escrito && !codigo && (
          <p className="mt-2 text-sm text-red-700 dark:text-red-400">
            El código tiene 12 caracteres (letras A-F y números), por ejemplo 9944-C65D-E272.
          </p>
        )}
      </div>
      <p className="my-5 text-center text-xs uppercase tracking-wide text-zinc-400">o</p>
      <VerificadorArchivo />
    </MarcoVerificacion>
  );
}
