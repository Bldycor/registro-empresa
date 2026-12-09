import { prisma } from "@/lib/prisma";
import { USUARIO_REAL } from "@/lib/entrenamiento";
import { condicionesPendientes } from "@/lib/por-revisar";

// Contadores del menú lateral (4 oct 2026): cuánto espera una acción en cada bandeja, para que el
// instructor y Coordinación vean de un vistazo dónde tienen trabajo. Son las mismas condiciones
// que usan esas pantallas; las consultas van en paralelo (un solo viaje de ida y vuelta).
export type PendientesMenu = Record<string, number>;

export async function pendientesMenu(userId: string, role: string): Promise<PendientesMenu> {
  if (role === "INSTRUCTOR") {
    // Las condiciones salen de la bandeja «Por revisar» (src/lib/por-revisar.ts): menú y bandeja
    // cuentan lo mismo.
    const w = condicionesPendientes(userId, new Date());
    const [alternativas, formalizaciones, bitacoras, concertaciones, momentos, certificacion, extraordinarias, planes] =
      await Promise.all([
        prisma.seleccionAlternativaEP.count({ where: w.alternativa }),
        prisma.formalizacionEtapaProductiva.count({ where: w.formalizacion }),
        prisma.bitacora.count({ where: w.bitacora }),
        prisma.concertacionFuncion.count({ where: w.concertacion }),
        prisma.evaluacion.count({ where: w.momento }),
        prisma.certificacionEmpresario.count({ where: w.certificacion }),
        prisma.evaluacion.count({ where: w.extraordinaria }),
        // Planes que Coordinación le devolvió para corregir.
        prisma.planMejoramiento.count({ where: { user: { ficha: { instructorId: userId } }, estado: "DEVUELTO" } }),
      ]);
    return {
      "/formulario/instructor/por-revisar":
        alternativas + formalizaciones + bitacoras + concertaciones + momentos + certificacion + extraordinarias,
      "/formulario/instructor/alternativas": alternativas,
      "/formulario/instructor/formalizaciones": formalizaciones,
      "/formulario/instructor/bitacoras": bitacoras,
      "/formulario/instructor/evaluaciones": concertaciones + momentos,
      "/formulario/instructor/certificacion": certificacion,
      "/formulario/instructor/extraordinarias": extraordinarias,
      "/formulario/instructor/planes": planes,
    };
  }

  if (role === "COORDINADOR" || role === "ADMIN") {
    const [alternativas, interrupciones, aplazamientos, planes, empresasPorVerificar, solicitudes] = await Promise.all([
      prisma.seleccionAlternativaEP.count({ where: { estado: "PENDIENTE" } }),
      prisma.interrupcionEtapaProductiva.count({ where: { estado: "PENDIENTE" } }),
      prisma.aplazamientoEtapaProductiva.count({ where: { estado: "PENDIENTE" } }),
      prisma.planMejoramiento.count({ where: { estado: "POR_AUTORIZAR" } }),
      // Empresas: las que registró un aprendiz y los NIT que pidió y nadie ha registrado (3 dic 2026).
      prisma.empresa.count({ where: { verificada: false } }),
      prisma.solicitudEmpresa.findMany({ where: { aprendiz: USUARIO_REAL }, select: { nit: true }, distinct: ["nit"] }),
    ]);
    const nitsPedidos = solicitudes.map((s) => s.nit);
    const yaRegistrados = nitsPedidos.length
      ? await prisma.empresa.count({ where: { nit: { in: nitsPedidos } } })
      : 0;
    return {
      "/formulario/admin/empresas": empresasPorVerificar + nitsPedidos.length - yaRegistrados,
      "/formulario/coordinador/alternativas": alternativas,
      "/formulario/coordinador/interrupciones": interrupciones,
      "/formulario/coordinador/aplazamientos": aplazamientos,
      "/formulario/coordinador/planes": planes,
    };
  }

  return {};
}
