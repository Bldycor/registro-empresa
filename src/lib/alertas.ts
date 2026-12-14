import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { FICHA_REAL, USUARIO_REAL } from "@/lib/entrenamiento";
import { filtroCoordinacion } from "@/lib/reportes";
import {
  CAUSALES_ALERTA,
  CAUSAL_ALERTA_INFO,
  alertasDelAprendiz,
  type CausalAlerta,
  type DondeResolver,
} from "@/lib/alertas-reglas";

// Alertas consolidadas por causal: la consulta. Las reglas están en `alertas-reglas.ts`.
// - El instructor ve los aprendices de SUS fichas (también la del caso de entrenamiento, para poder
//   practicar).
// - Coordinación de EP, el administrador y Coordinación de Formación ven todo el centro, sin el caso
//   de entrenamiento, igual que Reportes.

export type FiltrosAlertas = { ficha: string; instructor: string; coordinacion: string };

export type AprendizConAlertas = {
  id: string;
  nombre: string;
  cedula: string;
  ficha: string | null;
  instructor: string | null;
  alertas: { detalle: string; donde: DondeResolver }[];
};

export type GrupoAlertas = {
  causal: CausalAlerta;
  etiqueta: string;
  regla: string;
  aprendices: AprendizConAlertas[];
};

const SELECT = {
  id: true,
  nombres: true,
  apellidos: true,
  cedula: true,
  estado: true,
  fechaInicioEtapaProductiva: true,
  fechaFinEtapaProductiva: true,
  totalBitacoras: true,
  bitacoraInicioTramo: true,
  ficha: {
    select: {
      codigo: true,
      fechaLimiteIniciarEP: true,
      fechaFinFormacion: true,
      reglamento: true,
      fechaInicioProductiva: true,
      instructor: { select: { nombres: true, apellidos: true } },
    },
  },
  seleccionesAlternativa: { select: { estado: true, fechaAval: true }, orderBy: { createdAt: "desc" }, take: 1 },
  formalizacionEtapaProductiva: { select: { estado: true, fechaAval: true } },
  concertacionFuncion: { select: { estado: true, fecha: true } },
  bitacoras: { select: { numero: true, estado: true, fechaAval: true } },
  evaluaciones: {
    where: { numero: { in: [2, 3] }, esExtraordinario: false },
    select: { numero: true, estado: true, fechaAval: true },
  },
  certificacionEmpresario: { select: { estado: true, fechaAval: true } },
  novedadesEP: { select: { fechaHecho: true, createdAt: true, fechaAnotacionBitacora: true } },
  interrupcionesEP: { select: { fechaInterrupcion: true, createdAt: true } },
  aplazamientosEP: { select: { fechaSuspension: true, createdAt: true } },
  planesMejoramiento: { select: { estado: true, fechaLimite: true, momento: true } },
  llamadosAtencion: { select: { createdAt: true }, orderBy: { createdAt: "desc" }, take: 1 },
} satisfies Prisma.UserSelect;

export async function construirAlertas(alcance: { instructorId: string | null }, f: FiltrosAlertas) {
  const propias = alcance.instructorId !== null;
  const ficha: Prisma.FichaWhereInput = {
    ...(propias ? { instructorId: alcance.instructorId } : f.instructor ? { instructorId: f.instructor } : {}),
    ...(f.ficha ? { codigo: f.ficha } : {}),
  };
  const where: Prisma.UserWhereInput = {
    role: "APRENDIZ",
    // Un proceso cerrado no tiene alertas (`alertasDelAprendiz`): ni se consulta.
    estado: { notIn: ["CERTIFICADO", "DESERTADO"] },
    ...(propias ? {} : USUARIO_REAL),
    ...(Object.keys(ficha).length ? { ficha } : {}),
    ...(propias ? {} : filtroCoordinacion(f.coordinacion)),
  };

  const [aprendices, fichas, instructores] = await Promise.all([
    prisma.user.findMany({ where, select: SELECT, orderBy: [{ nombres: "asc" }, { apellidos: "asc" }] }),
    prisma.ficha.findMany({
      where: propias ? { instructorId: alcance.instructorId, aprendices: { some: {} } } : { aprendices: { some: {} }, ...FICHA_REAL },
      select: { codigo: true },
      orderBy: { codigo: "asc" },
    }),
    propias
      ? Promise.resolve([])
      : prisma.user.findMany({
          where: { role: "INSTRUCTOR", ...USUARIO_REAL },
          select: { id: true, nombres: true, apellidos: true },
          orderBy: [{ nombres: "asc" }, { apellidos: "asc" }],
        }),
  ]);

  const hoy = new Date();
  const grupos = new Map<CausalAlerta, GrupoAlertas>(
    CAUSALES_ALERTA.map((c) => [c, { causal: c, ...CAUSAL_ALERTA_INFO[c], aprendices: [] }]),
  );
  const conAlguna = new Set<string>();

  for (const a of aprendices) {
    const alertas = alertasDelAprendiz(
      {
        estado: a.estado,
        fechaInicioEtapaProductiva: a.fechaInicioEtapaProductiva,
        fechaFinEtapaProductiva: a.fechaFinEtapaProductiva,
        totalBitacoras: a.totalBitacoras,
        bitacoraInicioTramo: a.bitacoraInicioTramo,
        ficha: a.ficha,
        alternativa: a.seleccionesAlternativa[0] ?? null,
        formalizacion: a.formalizacionEtapaProductiva,
        concertacion: a.concertacionFuncion,
        bitacoras: a.bitacoras,
        momentos: a.evaluaciones,
        certificacion: a.certificacionEmpresario,
        novedades: a.novedadesEP,
        interrupciones: a.interrupcionesEP,
        aplazamientos: a.aplazamientosEP,
        planes: a.planesMejoramiento,
        ultimoLlamado: a.llamadosAtencion[0]?.createdAt ?? null,
      },
      hoy,
    );
    if (alertas.length === 0) continue;
    conAlguna.add(a.id);
    const base = {
      id: a.id,
      nombre: `${a.nombres} ${a.apellidos}`,
      cedula: a.cedula,
      ficha: a.ficha?.codigo ?? null,
      instructor: a.ficha?.instructor ? `${a.ficha.instructor.nombres} ${a.ficha.instructor.apellidos}` : null,
    };
    for (const causal of CAUSALES_ALERTA) {
      const propiasDeCausal = alertas.filter((x) => x.causal === causal);
      if (propiasDeCausal.length === 0) continue;
      grupos.get(causal)!.aprendices.push({ ...base, alertas: propiasDeCausal.map(({ detalle, donde }) => ({ detalle, donde })) });
    }
  }

  return {
    grupos: [...grupos.values()],
    revisados: aprendices.length,
    conAlertas: conAlguna.size,
    fichas: fichas.map((x) => x.codigo),
    instructores: instructores.map((i) => ({ id: i.id, nombre: `${i.nombres} ${i.apellidos}` })),
  };
}
