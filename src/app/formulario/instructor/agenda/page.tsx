import { requireUser } from "@/lib/auth-guards";
import { AgendaInstructor } from "@/components/agenda-instructor";

export const dynamic = "force-dynamic";

// Agenda del instructor (13 dic 2026): sus reuniones en un calendario por semana o por mes, para ver
// de un vistazo qué tiene ocupado y qué libre antes de agendar o aceptar una reunión.
export default async function AgendaPage() {
  await requireUser(["INSTRUCTOR"]);
  return (
    <div className="flex flex-1 flex-col px-4 py-10 sm:px-8">
      <div className="mx-auto w-full max-w-6xl">
        <h1 className="mb-1 text-2xl font-semibold text-zinc-900 dark:text-zinc-50">Mi agenda</h1>
        <p className="mb-6 text-sm text-zinc-500 dark:text-zinc-400">
          Tus reuniones de la Etapa Productiva en un calendario: Concertaciones, Momentos 2 y 3, reuniones extraordinarias y
          sesiones grupales. Lo que está en blanco está libre. Muestra lo agendado en SEPA, no tu calendario de Google.
        </p>
        <AgendaInstructor />
      </div>
    </div>
  );
}
