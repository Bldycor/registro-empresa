import { textoConstancia, TEXTO_SIN_FIRMA, type ConstanciaFirma } from "@/lib/firma-aval-texto";

// Línea de la firma electrónica de aval de un Momento (8 dic 2026): quién firmó, cuándo y el
// código de verificación; o que se avaló antes de que existiera la firma. Sirve en la pantalla
// del instructor y en el expediente (también al imprimirlo).
export function ConstanciaFirmaLinea({ firma }: { firma: ConstanciaFirma | null }) {
  if (!firma) {
    return <p className="text-xs text-zinc-500 dark:text-zinc-400">{TEXTO_SIN_FIRMA}</p>;
  }
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-700 dark:text-zinc-300">
      <span aria-hidden className="text-sena">✓</span>
      <span>{textoConstancia(firma)}</span>
      {!firma.conHuella && (
        <span className="text-amber-700 dark:text-amber-400">(sin huella del formato: no había archivo o no se pudo leer)</span>
      )}
    </p>
  );
}
