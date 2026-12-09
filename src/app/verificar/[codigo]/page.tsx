import type { Metadata } from "next";
import { FormularioCodigo, MarcoVerificacion, ResultadoFirma } from "@/components/marco-verificacion";
import { VerificadorArchivo } from "@/components/verificacion-firma";
import { verificacionPublica } from "@/lib/firma-aval";
import { normalizarCodigo } from "@/lib/firma-aval-texto";

export const metadata: Metadata = { title: "Verificar firma · SEPA", robots: { index: false } };

export default async function FirmaPage({ params }: { params: Promise<{ codigo: string }> }) {
  const escrito = decodeURIComponent((await params).codigo);
  const codigo = normalizarCodigo(escrito);
  const firma = codigo ? await verificacionPublica({ codigo }) : null;

  return (
    <MarcoVerificacion>
      {firma ? (
        <>
          <ResultadoFirma firma={firma} />
          <div className="mt-6">
            <VerificadorArchivo
              esperado={{ codigo: firma.codigo, huellaOriginal: firma.huellaOriginal, huellaSellada: firma.huellaSellada }}
            />
          </div>
        </>
      ) : (
        <>
          <p className="flex items-center gap-2 text-lg font-semibold text-red-800 dark:text-red-300">
            <span aria-hidden className="grid h-7 w-7 place-items-center rounded-full bg-red-600 text-sm text-white">✕</span>
            No existe una firma con ese código
          </p>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Revisa que lo hayas escrito igual que en el documento: 12 caracteres, por ejemplo 9944-C65D-E272.
          </p>
          <div className="mt-5">
            <FormularioCodigo codigo={escrito} />
          </div>
        </>
      )}
    </MarcoVerificacion>
  );
}
