// Anotaciones del revisor sobre el PDF de una evidencia (13 dic 2026): carga de la evidencia y
// publicación. Las reglas (quién ve, quién anota) están en `anotaciones-pdf-reglas.ts`.
import { prisma } from "@/lib/prisma";
import type { EvidenciaAnotable, TipoEvidenciaPdf } from "@/lib/anotaciones-pdf-reglas";

export type EvidenciaConArchivo = EvidenciaAnotable & { etiqueta: string };

const DUENO = { userId: true, user: { select: { ficha: { select: { instructorId: true } } } } } as const;

type Fila = {
  userId: string;
  user: { ficha: { instructorId: string | null } | null };
  estado: EvidenciaAnotable["estado"];
  archivoUrl: string | null;
};

function aEvidencia(f: Fila | null, etiqueta: string): EvidenciaConArchivo | null {
  if (!f) return null;
  return { userId: f.userId, instructorId: f.user.ficha?.instructorId ?? null, estado: f.estado, archivoUrl: f.archivoUrl, etiqueta };
}

// La evidencia, con su dueño, el instructor de su ficha, su estado y el archivo vigente.
export async function cargarEvidenciaPdf(tipo: TipoEvidenciaPdf, id: string): Promise<EvidenciaConArchivo | null> {
  const select = { ...DUENO, estado: true, archivoUrl: true } as const;
  switch (tipo) {
    case "ALTERNATIVA":
      return aEvidencia(await prisma.seleccionAlternativaEP.findUnique({ where: { id }, select }), "Alternativa de etapa productiva");
    case "FORMALIZACION":
      return aEvidencia(await prisma.formalizacionEtapaProductiva.findUnique({ where: { id }, select }), "Formalización");
    case "CONCERTACION":
      return aEvidencia(await prisma.concertacionFuncion.findUnique({ where: { id }, select }), "Momento 1 (Concertación)");
    case "CERTIFICACION":
      return aEvidencia(await prisma.certificacionEmpresario.findUnique({ where: { id }, select }), "Certificación del empresario");
    case "BITACORA": {
      const b = await prisma.bitacora.findUnique({ where: { id }, select: { ...select, numero: true } });
      return aEvidencia(b, `Bitácora ${b?.numero ?? ""}`.trim());
    }
    case "EVALUACION": {
      // Las reuniones extraordinarias no llevan formato: no se anotan.
      const ev = await prisma.evaluacion.findFirst({ where: { id, esExtraordinario: false }, select: { ...select, numero: true } });
      return aEvidencia(ev, `Momento ${ev?.numero ?? ""}`.trim());
    }
  }
}

// Al avalar, rechazar o devolver una evidencia, sus anotaciones en borrador se publican: el aprendiz
// las ve y quedan fijas. Devuelve cuántas se publicaron (el correo de rechazo lo dice). Nunca tumba
// la decisión: si falla, queda en el registro y las anotaciones siguen como borrador.
export async function publicarAnotaciones(tipo: TipoEvidenciaPdf, id: string): Promise<number> {
  try {
    const r = await prisma.anotacionPdf.updateMany({
      where: { evidenciaTipo: tipo, evidenciaId: id, publicadaEn: null },
      data: { publicadaEn: new Date() },
    });
    return r.count;
  } catch (error) {
    console.error(`[anotaciones] No se pudieron publicar las de ${tipo} ${id}:`, error);
    return 0;
  }
}
