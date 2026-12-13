import { requireUser } from "@/lib/auth-guards";
import { RespaldoDrivePanel } from "@/components/respaldo-drive-panel";

export const dynamic = "force-dynamic";

// Copia de seguridad de las evidencias a Google Drive (13 dic 2026): exclusiva del administrador.
export default async function RespaldoPage() {
  await requireUser(["ADMIN"]);
  return (
    <div className="flex flex-1 flex-col px-4 py-10 sm:px-8">
      <div className="mx-auto w-full max-w-3xl">
        <h1 className="mb-1 text-2xl font-semibold text-zinc-900 dark:text-zinc-50">Copia de seguridad</h1>
        <p className="mb-6 text-sm text-zinc-500 dark:text-zinc-400">
          Copia a Google Drive las evidencias que subieron los aprendices, en carpetas por programa, ficha, instructor y
          aprendiz. Solo copia lo que todavía no está en Drive y nunca borra nada, ni en Drive ni en SEPA.
        </p>
        <RespaldoDrivePanel />
      </div>
    </div>
  );
}
