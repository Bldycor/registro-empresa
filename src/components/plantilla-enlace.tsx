// Plantillas oficiales descargables (requisitos §3.3). El aprendiz puede diligenciarlas fuera del
// sistema y subirlas como adjunto. Los archivos viven en public/documentos.
export const PLANTILLA_BITACORA = {
  href: "/documentos/GFPI-F-147_V05_Bitacora_Seguimiento_EP.xlsx",
  etiqueta: "formato GFPI-F-147 (bitácora, Excel)",
};

export const PLANTILLA_EVALUACION = {
  href: "/documentos/GFPI-F-023_V06_Planeacion_Seguimiento_Evaluacion_EP.docx",
  etiqueta: "formato GFPI-F-023 (planeación, seguimiento y evaluación, Word)",
};

// Página «Formatos» (8 dic 2026, victoria rápida del análisis comparativo): todos los documentos
// descargables en un solo lugar, para todos los roles. Es la única lista: si SENA publica una
// versión nueva, se reemplaza el archivo en public/documentos y se actualiza aquí.
export type Formato = {
  codigo: string;
  nombre: string;
  href: string;
  tipo: "Word" | "Excel" | "PDF";
  usoAprendiz: string;
  usoPersonal: string;
};

export const FORMATOS: Formato[] = [
  {
    codigo: "GFPI-F-023 v06",
    nombre: "Planeación, seguimiento y evaluación de la etapa productiva",
    href: PLANTILLA_EVALUACION.href,
    tipo: "Word",
    usoAprendiz:
      "Lo diligencias en cada Momento (1, 2 y 3), lo firmas y lo adjuntas en PDF en «Evaluaciones». SEPA lo lee y completa lo que falte.",
    usoPersonal: "Lo envía el aprendiz en cada Momento; el instructor valora la rúbrica en «Evaluaciones».",
  },
  {
    codigo: "GFPI-F-147 v05",
    nombre: "Bitácora de seguimiento de la etapa productiva",
    href: PLANTILLA_BITACORA.href,
    tipo: "Excel",
    usoAprendiz:
      "Una por cada mes de práctica (seis en total). La diligencias, la firmas, la exportas a PDF y la adjuntas en «Bitácoras».",
    usoPersonal: "El aprendiz adjunta una por mes; el instructor la revisa y la avala en «Bitácoras».",
  },
  {
    codigo: "Requisitos de certificación",
    nombre: "Documentos que pide el SENA para certificar",
    href: "/documentos/requisitos-certificacion.pdf",
    tipo: "PDF",
    usoAprendiz: "Lo que debes reunir para certificarte. También te llega por correo cuando quedas «Por certificar».",
    usoPersonal: "Lo recibe el aprendiz por correo cuando el instructor lo marca «Por certificar».",
  },
];

export function PlantillaEnlace({ plantilla }: { plantilla: { href: string; etiqueta: string } }) {
  return (
    <a
      href={plantilla.href}
      download
      className="inline-flex w-fit items-center gap-1 text-sm font-medium text-emerald-700 underline hover:text-emerald-800 dark:text-emerald-500 dark:hover:text-emerald-400"
    >
      Descargar el {plantilla.etiqueta}
    </a>
  );
}
