import { prisma } from "@/lib/prisma";
import { diasHabilesEntre, fechaEnColombia, PLAZO_AVAL_ALTERNATIVA_HABILES } from "@/lib/plazos-institucionales";

// Bandeja «Por revisar» del instructor (8 dic 2026, victoria rápida del análisis comparativo):
// todo lo que espera su revisión, de todas sus fichas, en una sola pantalla y agrupado por ficha.
// Las condiciones de «pendiente» son las mismas de los contadores naranjas del menú
// (`pendientesMenu` las toma de aquí), así que la bandeja y el menú nunca dicen cifras distintas.

export const TIPOS_POR_REVISAR = [
  "alternativa",
  "formalizacion",
  "bitacora",
  "concertacion",
  "momento",
  "certificacion",
  "extraordinaria",
] as const;
export type TipoPorRevisar = (typeof TIPOS_POR_REVISAR)[number];

// Pantalla de revisión de cada tipo. Todas, salvo las extraordinarias, se centran en el aprendiz
// con `?aprendiz=<id>` (filtro en «Todas», solo sus registros).
export const PANTALLA_POR_TIPO: Record<TipoPorRevisar, string> = {
  alternativa: "/formulario/instructor/alternativas",
  formalizacion: "/formulario/instructor/formalizaciones",
  bitacora: "/formulario/instructor/bitacoras",
  concertacion: "/formulario/instructor/evaluaciones",
  momento: "/formulario/instructor/evaluaciones",
  certificacion: "/formulario/instructor/certificacion",
  extraordinaria: "/formulario/instructor/extraordinarias",
};

const CENTRA_EN_APRENDIZ: Record<TipoPorRevisar, boolean> = {
  alternativa: true,
  formalizacion: true,
  bitacora: true,
  concertacion: true,
  momento: true,
  certificacion: true,
  extraordinaria: false,
};

export function enlaceRevision(tipo: TipoPorRevisar, aprendizId: string): string {
  const base = PANTALLA_POR_TIPO[tipo];
  return CENTRA_EN_APRENDIZ[tipo] ? `${base}?aprendiz=${encodeURIComponent(aprendizId)}` : base;
}

// Condiciones de «espera la revisión del instructor», por tipo. Un Momento solo la espera cuando
// la reunión ya pasó y falta valorarlo.
export function condicionesPendientes(instructorId: string, ahora: Date) {
  const mias = { user: { ficha: { instructorId } } };
  return {
    alternativa: { ...mias, estado: "PENDIENTE" as const },
    formalizacion: { ...mias, estado: "PENDIENTE" as const },
    bitacora: { ...mias, estado: "PENDIENTE" as const },
    concertacion: { ...mias, estado: "PENDIENTE" as const, fecha: { lte: ahora } },
    momento: {
      ...mias,
      estado: "PENDIENTE" as const,
      esExtraordinario: false,
      numero: { in: [2, 3] },
      fecha: { lte: ahora },
    },
    certificacion: { ...mias, estado: "PENDIENTE" as const },
    extraordinaria: { ...mias, estado: "PENDIENTE" as const, esExtraordinario: true },
  };
}

export type ItemPorRevisar = {
  id: string;
  tipo: TipoPorRevisar;
  etiqueta: string;
  aprendiz: { id: string; nombre: string };
  // Desde cuándo espera: el último envío (o la reunión, en los Momentos).
  desde: string;
  diasHabiles: number;
  href: string;
};

export type FichaPorRevisar = {
  codigo: string;
  programa: string | null;
  items: ItemPorRevisar[];
  porTipo: Partial<Record<TipoPorRevisar, number>>;
  nuevos: number;
  demorados: number;
};

export type BandejaPorRevisar = {
  total: number;
  nuevos: number;
  demorados: number;
  fichas: FichaPorRevisar[];
};

// «Nuevo» = llegó hoy o el día hábil anterior. «Demorado» = espera más que el plazo de aval de la
// guía (8 días hábiles), la misma referencia de Gestión de instructores. Son ayudas para
// priorizar, no reglas: no bloquean nada.
export const DIAS_NUEVO = 1;
export const DIAS_DEMORADO = PLAZO_AVAL_ALTERNATIVA_HABILES;

export const ETIQUETA_TIPO: Record<TipoPorRevisar, string> = {
  alternativa: "Alternativa EP",
  formalizacion: "Formalización",
  bitacora: "Bitácora",
  concertacion: "Momento 1",
  momento: "Momentos 2 y 3",
  certificacion: "Certificación",
  extraordinaria: "Reunión extraordinaria",
};

type Fila = {
  id: string;
  desde: Date;
  etiqueta: string;
  user: { id: string; nombres: string; apellidos: string; ficha: { codigo: string; programa: string | null } | null };
};

const usuario = {
  select: { id: true, nombres: true, apellidos: true, ficha: { select: { codigo: true, programa: true } } },
};

// Días hábiles de espera contados con el día de Colombia: algo enviado a las 8 p. m. ya es del día
// siguiente en UTC, y con el reloj de Vercel (UTC) saldría «1 día» en vez de «hoy».
const diaColombia = (d: Date) => new Date(`${fechaEnColombia(d)}T00:00:00Z`);

// Pura: arma la bandeja con las filas ya consultadas. Separada para poder probarla sin base.
export function armarBandeja(filas: { tipo: TipoPorRevisar; fila: Fila }[], ahora: Date): BandejaPorRevisar {
  const porFicha = new Map<string, FichaPorRevisar>();
  for (const { tipo, fila } of filas) {
    const codigo = fila.user.ficha?.codigo ?? "Sin ficha";
    let ficha = porFicha.get(codigo);
    if (!ficha) {
      ficha = { codigo, programa: fila.user.ficha?.programa ?? null, items: [], porTipo: {}, nuevos: 0, demorados: 0 };
      porFicha.set(codigo, ficha);
    }
    const diasHabiles = diasHabilesEntre(diaColombia(fila.desde), diaColombia(ahora));
    ficha.items.push({
      id: fila.id,
      tipo,
      etiqueta: fila.etiqueta,
      aprendiz: { id: fila.user.id, nombre: `${fila.user.nombres} ${fila.user.apellidos}`.trim() },
      desde: fila.desde.toISOString(),
      diasHabiles,
      href: enlaceRevision(tipo, fila.user.id),
    });
    ficha.porTipo[tipo] = (ficha.porTipo[tipo] ?? 0) + 1;
    if (diasHabiles <= DIAS_NUEVO) ficha.nuevos++;
    if (diasHabiles > DIAS_DEMORADO) ficha.demorados++;
  }
  const fichas = [...porFicha.values()];
  // Dentro de cada ficha, primero lo que más espera; las fichas, primero la que tiene más demoras.
  for (const f of fichas) f.items.sort((a, b) => b.diasHabiles - a.diasHabiles || a.aprendiz.nombre.localeCompare(b.aprendiz.nombre));
  fichas.sort((a, b) => b.demorados - a.demorados || b.items.length - a.items.length || a.codigo.localeCompare(b.codigo));
  return {
    total: fichas.reduce((s, f) => s + f.items.length, 0),
    nuevos: fichas.reduce((s, f) => s + f.nuevos, 0),
    demorados: fichas.reduce((s, f) => s + f.demorados, 0),
    fichas,
  };
}

export async function bandejaPorRevisar(instructorId: string, ahora = new Date()): Promise<BandejaPorRevisar> {
  const w = condicionesPendientes(instructorId, ahora);
  const [alternativas, formalizaciones, bitacoras, concertaciones, momentos, certificaciones, extraordinarias] =
    await Promise.all([
      prisma.seleccionAlternativaEP.findMany({ where: w.alternativa, select: { id: true, updatedAt: true, user: usuario } }),
      prisma.formalizacionEtapaProductiva.findMany({ where: w.formalizacion, select: { id: true, updatedAt: true, user: usuario } }),
      prisma.bitacora.findMany({
        where: w.bitacora,
        select: { id: true, numero: true, fechaEntrega: true, updatedAt: true, user: usuario },
      }),
      prisma.concertacionFuncion.findMany({ where: w.concertacion, select: { id: true, fecha: true, updatedAt: true, user: usuario } }),
      prisma.evaluacion.findMany({ where: w.momento, select: { id: true, numero: true, fecha: true, updatedAt: true, user: usuario } }),
      prisma.certificacionEmpresario.findMany({ where: w.certificacion, select: { id: true, updatedAt: true, user: usuario } }),
      prisma.evaluacion.findMany({ where: w.extraordinaria, select: { id: true, createdAt: true, user: usuario } }),
    ]);

  const filas: { tipo: TipoPorRevisar; fila: Fila }[] = [
    ...alternativas.map((r) => ({ tipo: "alternativa" as const, fila: { id: r.id, desde: r.updatedAt, etiqueta: "Alternativa EP", user: r.user } })),
    ...formalizaciones.map((r) => ({ tipo: "formalizacion" as const, fila: { id: r.id, desde: r.updatedAt, etiqueta: "Formalización", user: r.user } })),
    ...bitacoras.map((r) => ({
      tipo: "bitacora" as const,
      fila: { id: r.id, desde: r.fechaEntrega ?? r.updatedAt, etiqueta: `Bitácora ${r.numero}`, user: r.user },
    })),
    ...concertaciones.map((r) => ({ tipo: "concertacion" as const, fila: { id: r.id, desde: r.fecha ?? r.updatedAt, etiqueta: "Momento 1 (concertación)", user: r.user } })),
    ...momentos.map((r) => ({ tipo: "momento" as const, fila: { id: r.id, desde: r.fecha ?? r.updatedAt, etiqueta: `Momento ${r.numero}`, user: r.user } })),
    ...certificaciones.map((r) => ({ tipo: "certificacion" as const, fila: { id: r.id, desde: r.updatedAt, etiqueta: "Certificación del empresario", user: r.user } })),
    ...extraordinarias.map((r) => ({ tipo: "extraordinaria" as const, fila: { id: r.id, desde: r.createdAt, etiqueta: "Reunión extraordinaria por aprobar", user: r.user } })),
  ];
  return armarBandeja(filas, ahora);
}
