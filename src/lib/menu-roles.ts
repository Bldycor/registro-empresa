// Menú lateral de cada rol (instructor, Coordinación, administrador y Coordinación de Formación).
// Está aparte del componente (`panel-sidebar.tsx`) para que la guía de ayuda (`ayuda.ts`) se pueda
// comprobar contra él: tests/menu-roles.test.mjs exige que cada sección de la guía tenga el mismo
// título y las mismas opciones, en el mismo orden, que el grupo del menú.
//
// El menú va agrupado por tarea, no por entidad: cada bloque responde a «qué vengo a hacer», y lo
// del día a día va primero. Los grupos se llaman igual en todos los roles cuando cumplen el mismo
// papel, y ninguno se llama como una de sus opciones (13 dic 2026, decisión del usuario: el menú debe
// ser coherente y simple; antes había «Seguimiento» dentro de «Seguimiento», «Aprendices» dentro de
// «Aprendices» y un grupo «Novedades» de Coordinación que no tenía las novedades):
// - Acompañamiento: los aprendices que sigo y lo que hoy requiere atención.
// - Revisión y aval: lo que el rol revisa, avala, autoriza o decide.
// - Reuniones y novedades (solo el instructor): su agenda y lo que pasa durante la práctica.
// - Consultas: indicadores, reportes y trazabilidad, de solo lectura.
// - Estructura (Coordinación y administrador): fichas, instructores, empresas y catálogos.
// - Administración (solo el administrador): cuentas de coordinación, contraseñas y copia de seguridad.
// - Ayuda y cuenta: la guía, los formatos y el perfil.

export type ItemMenu = { href: string; label: string };
export type GrupoMenu = { titulo: string; icono: string; items: ItemMenu[] };

export const ETIQUETA_ROL: Record<string, string> = {
  INSTRUCTOR: "Instructor",
  COORDINADOR: "Coordinador de Etapa Productiva",
  ADMIN: "Administrador",
  COORDINADOR_FORMACION: "Coordinación de Formación",
};

// Lo que comparten Coordinación y el administrador; el administrador suma su grupo propio.
function gruposCoordinacion(extra: GrupoMenu[] = []): GrupoMenu[] {
  return [
    {
      titulo: "Acompañamiento",
      icono: "🚦",
      items: [
        { href: "/formulario/coordinador/aprendices", label: "Aprendices" },
        { href: "/formulario/alertas", label: "Alertas" },
      ],
    },
    {
      titulo: "Revisión y aval",
      icono: "🗂️",
      items: [
        { href: "/formulario/coordinador/alternativas", label: "Alternativas EP" },
        { href: "/formulario/coordinador/interrupciones", label: "Interrupciones EP" },
        { href: "/formulario/coordinador/aplazamientos", label: "Aplazamientos EP" },
        { href: "/formulario/coordinador/planes", label: "Planes de mejoramiento" },
        { href: "/formulario/coordinador/avisos-rechazo", label: "Avisos de rechazo" },
      ],
    },
    {
      titulo: "Consultas",
      icono: "📊",
      items: [
        { href: "/formulario/formacion", label: "Tablero de indicadores" },
        { href: "/formulario/reportes", label: "Reportes" },
        { href: "/formulario/reportes/instructores", label: "Gestión de instructores" },
        { href: "/formulario/reportes/funciones", label: "Funciones en la empresa" },
        { href: "/formulario/coordinador/auditoria", label: "Trazabilidad" },
      ],
    },
    {
      titulo: "Estructura",
      icono: "🗃️",
      items: [
        { href: "/formulario/admin/empresas", label: "Empresas" },
        { href: "/formulario/coordinador/fichas", label: "Fichas" },
        { href: "/formulario/coordinador/instructores", label: "Instructores" },
        { href: "/formulario/coordinador/competencias", label: "Competencias" },
        { href: "/formulario/coordinador/configuracion", label: "Datos del centro" },
      ],
    },
    ...extra,
    {
      titulo: "Ayuda y cuenta",
      icono: "❓",
      items: [
        { href: "/formulario/ayuda", label: "Guía de uso" },
        { href: "/formulario/formatos", label: "Formatos" },
        { href: "/formulario/coordinador/entrenamiento", label: "Entrenamiento" },
        { href: "/formulario/coordinador/perfil", label: "Mi perfil" },
      ],
    },
  ];
}

export const MENU_ROL: Record<string, GrupoMenu[]> = {
  INSTRUCTOR: [
    {
      titulo: "Acompañamiento",
      icono: "🚦",
      items: [
        { href: "/formulario/instructor/seguimiento", label: "Seguimiento" },
        { href: "/formulario/alertas", label: "Alertas" },
        { href: "/formulario/instructor/aprendices", label: "Aprendices" },
        { href: "/formulario/instructor/planes", label: "Planes de mejoramiento" },
      ],
    },
    {
      titulo: "Revisión y aval",
      icono: "🗂️",
      items: [
        { href: "/formulario/instructor/por-revisar", label: "Por revisar" },
        { href: "/formulario/instructor/alternativas", label: "Alternativas EP" },
        { href: "/formulario/instructor/formalizaciones", label: "Formalizaciones" },
        { href: "/formulario/instructor/bitacoras", label: "Bitácoras" },
        { href: "/formulario/instructor/evaluaciones", label: "Evaluaciones" },
        { href: "/formulario/instructor/certificacion", label: "Certificación" },
      ],
    },
    {
      titulo: "Reuniones y novedades",
      icono: "📅",
      items: [
        { href: "/formulario/instructor/agenda", label: "Mi agenda" },
        { href: "/formulario/instructor/sesiones-grupales", label: "Sesiones grupales" },
        { href: "/formulario/instructor/extraordinarias", label: "Reuniones extraordinarias" },
        { href: "/formulario/instructor/novedades", label: "Novedades" },
      ],
    },
    { titulo: "Consultas", icono: "📊", items: [{ href: "/formulario/reportes", label: "Reportes" }] },
    {
      titulo: "Ayuda y cuenta",
      icono: "❓",
      items: [
        { href: "/formulario/ayuda", label: "Guía de uso" },
        { href: "/formulario/formatos", label: "Formatos" },
        { href: "/formulario/instructor/perfil", label: "Mi perfil" },
      ],
    },
  ],
  COORDINADOR: gruposCoordinacion(),
  ADMIN: gruposCoordinacion([
    {
      titulo: "Administración",
      icono: "🔐",
      items: [
        { href: "/formulario/admin/coordinadores", label: "Coordinadores" },
        { href: "/formulario/admin/coordinacion-formacion", label: "Coordinación de Formación" },
        { href: "/formulario/admin/claves", label: "Contraseñas" },
        { href: "/formulario/admin/respaldo", label: "Copia de seguridad" },
      ],
    },
  ]),
  // Coordinación de Formación solo consulta (decisión del 26 oct 2026): su tablero de indicadores,
  // los reportes que ya existen y la ayuda. Nada que avalar ni modificar.
  COORDINADOR_FORMACION: [
    {
      titulo: "Consultas",
      icono: "📊",
      items: [
        { href: "/formulario/formacion", label: "Tablero de indicadores" },
        { href: "/formulario/alertas", label: "Alertas" },
        { href: "/formulario/reportes", label: "Reportes" },
        { href: "/formulario/reportes/instructores", label: "Gestión de instructores" },
        { href: "/formulario/reportes/funciones", label: "Funciones en la empresa" },
      ],
    },
    {
      titulo: "Ayuda y cuenta",
      icono: "❓",
      items: [
        { href: "/formulario/ayuda", label: "Guía de uso" },
        { href: "/formulario/formatos", label: "Formatos" },
        { href: "/formulario/coordinador/perfil", label: "Mi perfil" },
      ],
    },
  ],
};
