// Tipo de documento del aprendiz (enum `TipoDocumento` de la base). Sin dependencias: lo usan el
// lector del GFPI-F-023, el armado del formato y la vista previa del aprendiz.

export const TIPOS_DOCUMENTO = [
  { valor: "CC", etiqueta: "Cédula de ciudadanía" },
  { valor: "TI", etiqueta: "Tarjeta de identidad" },
  { valor: "CE", etiqueta: "Cédula de extranjería" },
  { valor: "NUIP", etiqueta: "NUIP" },
  { valor: "PEP", etiqueta: "PEP" },
  { valor: "OTRO", etiqueta: "Otro" },
] as const;

export type TipoDocumentoValor = (typeof TIPOS_DOCUMENTO)[number]["valor"];

export const VALORES_TIPO_DOCUMENTO = TIPOS_DOCUMENTO.map((t) => t.valor) as [
  TipoDocumentoValor,
  ...TipoDocumentoValor[],
];

export function etiquetaTipoDocumento(valor: string | null | undefined): string | null {
  return TIPOS_DOCUMENTO.find((t) => t.valor === valor)?.etiqueta ?? null;
}

const sinTildes = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Lo que el aprendiz escribió en «Tipo de documento:» del PDF. En los formatos reales casi siempre
// va la sigla —«CC», «C.C.», «TI»— y no el nombre completo (9 dic 2026: un aprendiz escribió «CC» y
// SEPA lo dejaba en blanco). Se aceptan las dos formas; lo que no se reconoce queda vacío.
export function tipoDocumentoDeTexto(texto: string | null | undefined): TipoDocumentoValor | null {
  const t = sinTildes(texto ?? "").trim();
  if (!t) return null;
  // Nombres completos, del más específico al más general.
  if (t.includes("cedula de extranjeria")) return "CE";
  if (t.includes("tarjeta de identidad")) return "TI";
  if (t.includes("cedula de ciudadania") || /^cedula\b/.test(t)) return "CC";
  if (/\bnuip\b/.test(t)) return "NUIP";
  if (/\bpep\b/.test(t)) return "PEP";
  // Siglas al comienzo del valor: «CC», «C.C.», «C. C», «TI», «CE».
  const sigla = t.match(/^([a-z])\.?\s?([a-z])\.?(?=$|[^a-z])/);
  if (sigla) {
    const s = sigla[1] + sigla[2];
    if (s === "cc") return "CC";
    if (s === "ti") return "TI";
    if (s === "ce") return "CE";
  }
  return null;
}
