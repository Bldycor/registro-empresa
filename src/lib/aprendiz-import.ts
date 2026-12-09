import {
  AlternativaEtapaProductivaValues,
  type AlternativaEtapaProductivaValue,
} from "@/lib/validations";

// Importador de aprendices desde una hoja de cálculo (pegar texto separado por tabulaciones, con
// o sin fila de encabezado — mismo mecanismo que src/lib/ficha-import.ts e instructor-import.ts).
// Columnas de la hoja real: documento, nombres, apellidos, teléfono, correo, ficha, programa de
// formación, instructor, alternativa EP. "Programa" e "instructor" se ignoran a propósito: ya
// viven en la ficha (Ficha.programa / Ficha.instructorId), no se duplican por aprendiz.
// Sin encabezado, las columnas se reconocen por su contenido y no por su posición (9 dic 2026: una
// hoja con la ficha antes del correo dio «Correo no válido: "3496039"» en las 24 filas). La
// alternativa es opcional: si no viene, el aprendiz la declara después con el GFPI-F-165.

export type ParsedAprendizRow = {
  linea: number;
  cedula: string;
  nombres: string;
  apellidos: string;
  celular: string;
  email: string;
  fichaCodigo: string;
  alternativaEtapaProductiva: AlternativaEtapaProductivaValue | null;
};

export type AprendizImportError = { linea: number; motivo: string };

export type AprendizImportResult = {
  filas: ParsedAprendizRow[];
  errores: AprendizImportError[];
};

function quitarAcentos(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function claveEncabezado(texto: string): string {
  return quitarAcentos(texto).toUpperCase().replace(/[^A-Z0-9]/g, "");
}

type CampoAprendiz =
  | "cedula"
  | "nombres"
  | "apellidos"
  | "celular"
  | "email"
  | "fichaCodigo"
  | "alternativa"
  | "ignorar";

const MAPA_ENCABEZADOS: Record<string, CampoAprendiz> = {
  DOCUMENTODELAPRENDIZ: "cedula",
  DOCUMENTO: "cedula",
  CEDULA: "cedula",
  NOMBRESDELAPRENDIZ: "nombres",
  NOMBRES: "nombres",
  NOMBRE: "nombres",
  APELLIDOSDELAPRENDIZ: "apellidos",
  APELLIDOS: "apellidos",
  APELLIDO: "apellidos",
  TELEFONODELAPRENDIZ: "celular",
  TELEFONO: "celular",
  CELULAR: "celular",
  CORREOELECTRONICO: "email",
  CORREO: "email",
  EMAIL: "email",
  FICHA: "fichaCodigo",
  PROGRAMASDEFORMACION: "ignorar",
  PROGRAMADEFORMACION: "ignorar",
  INSTRUCTOR: "ignorar",
  ALTERNATIVAEP: "alternativa",
  ALTERNATIVA: "alternativa",
  ALTERNATIVADEETAPAPRODUCTIVA: "alternativa",
};

const ORDEN_SIN_ENCABEZADO: CampoAprendiz[] = [
  "cedula",
  "nombres",
  "apellidos",
  "celular",
  "email",
  "fichaCodigo",
  "ignorar", // programa de formación
  "ignorar", // instructor
  "alternativa",
];

const ALTERNATIVA_MAP: Record<string, AlternativaEtapaProductivaValue> = Object.fromEntries(
  AlternativaEtapaProductivaValues.map((v) => [claveEncabezado(v), v]),
);
// Alias con nombre legible (el que se pega desde una hoja suele traer el label, no el enum).
const ALTERNATIVA_LABELS: Record<AlternativaEtapaProductivaValue, string> = {
  CONTRATO_APRENDIZAJE: "Contrato de aprendizaje",
  CONTRATO_VINCULO_FORMATIVO: "Contrato vínculo formativo",
  MONITORIA: "Monitoría",
  PROYECTO_PRODUCTIVO: "Proyecto productivo",
  VINCULO_LABORAL: "Vínculo laboral",
};
for (const [valor, label] of Object.entries(ALTERNATIVA_LABELS)) {
  ALTERNATIVA_MAP[claveEncabezado(label)] = valor as AlternativaEtapaProductivaValue;
}

function detectarDelimitador(lineas: string[]): string {
  if (lineas.some((l) => l.includes("\t"))) return "\t";
  if (lineas.some((l) => l.includes(";"))) return ";";
  return ",";
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type TipoCelda = "email" | "alternativa" | "numero" | "texto";

function tipoCelda(valor: string): TipoCelda | null {
  const v = valor.trim();
  if (!v) return null;
  if (EMAIL_REGEX.test(v)) return "email";
  if (ALTERNATIVA_MAP[claveEncabezado(v)]) return "alternativa";
  if (/^[\d.\s-]+$/.test(v) && v.replace(/\D/g, "").length >= 5) return "numero";
  return "texto";
}

function digitos(valor: string): string {
  return valor.replace(/\D/g, "");
}

// Un celular o teléfono colombiano tiene 10 dígitos y empieza por 3 (móvil) o 60 (fijo).
function pareceTelefono(valor: string): boolean {
  return /^(3|60)\d+$/.test(digitos(valor)) && digitos(valor).length === 10;
}

/**
 * Sin fila de encabezado, deduce qué es cada columna por lo que contiene: la de correos es el
 * correo; la primera numérica, el documento; de las demás numéricas, la de teléfonos (10 dígitos
 * que empiezan por 3 o 60) es el teléfono y la otra, la ficha; el primer texto son los nombres y el
 * segundo los apellidos (el programa y el instructor, que vienen después, se ignoran). Devuelve
 * null si no encuentra todas las columnas obligatorias, y entonces se usa el orden de siempre.
 */
function inferirColumnas(filas: string[][]): CampoAprendiz[] | null {
  const total = Math.max(...filas.map((f) => f.length));
  const tipos: (TipoCelda | null)[] = [];
  for (let c = 0; c < total; c++) {
    const conteo = new Map<TipoCelda, number>();
    let llenas = 0;
    for (const fila of filas) {
      const t = tipoCelda(fila[c] ?? "");
      if (!t) continue;
      llenas++;
      conteo.set(t, (conteo.get(t) ?? 0) + 1);
    }
    let dominante: TipoCelda | null = null;
    for (const [t, n] of conteo) if (n * 2 > llenas && (!dominante || n > (conteo.get(dominante) ?? 0))) dominante = t;
    tipos.push(dominante);
  }

  const columnas: CampoAprendiz[] = tipos.map(() => "ignorar");
  const asignar = (c: number | undefined, campo: CampoAprendiz) => {
    if (c !== undefined && c >= 0) columnas[c] = campo;
  };
  asignar(tipos.indexOf("email"), "email");
  asignar(tipos.indexOf("alternativa"), "alternativa");

  const numericas = tipos.flatMap((t, c) => (t === "numero" ? [c] : []));
  const [cedula, ...restoNumericas] = numericas;
  asignar(cedula, "cedula");
  const esTelefono = (c: number) => {
    const valores = filas.map((f) => f[c] ?? "").filter((v) => v.trim());
    return valores.filter(pareceTelefono).length * 2 > valores.length;
  };
  const telefono = restoNumericas.find(esTelefono);
  asignar(telefono, "celular");
  asignar(restoNumericas.find((c) => c !== telefono), "fichaCodigo");

  const textos = tipos.flatMap((t, c) => (t === "texto" ? [c] : []));
  asignar(textos[0], "nombres");
  asignar(textos[1], "apellidos");

  const obligatorios: CampoAprendiz[] = ["cedula", "nombres", "apellidos", "celular", "email", "fichaCodigo"];
  return obligatorios.every((campo) => columnas.includes(campo)) ? columnas : null;
}

export function parseAprendizImportText(texto: string): AprendizImportResult {
  const lineas = texto
    .split(/\r\n|\r|\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lineas.length === 0) return { filas: [], errores: [] };

  const delimitador = detectarDelimitador(lineas);

  let columnas: CampoAprendiz[] = ORDEN_SIN_ENCABEZADO;
  let inicio = 0;

  // Es encabezado si empieza por «Documento» o si al menos dos de sus celdas son nombres de columna.
  const celdasPrimera = lineas[0].split(delimitador).map((c) => c.trim());
  const reconocidas = celdasPrimera.filter((c) => MAPA_ENCABEZADOS[claveEncabezado(c)]).length;
  const esEncabezado =
    claveEncabezado(celdasPrimera[0] ?? "").startsWith("DOCUMENTO") || reconocidas >= 2;

  if (esEncabezado) {
    columnas = celdasPrimera.map((celda) => MAPA_ENCABEZADOS[claveEncabezado(celda)] ?? "ignorar");
    inicio = 1;
  } else {
    columnas = inferirColumnas(lineas.map((l) => l.split(delimitador).map((c) => c.trim()))) ?? ORDEN_SIN_ENCABEZADO;
  }

  const filas: ParsedAprendizRow[] = [];
  const errores: AprendizImportError[] = [];

  for (let i = inicio; i < lineas.length; i++) {
    const numeroLinea = i + 1;
    const celdas = lineas[i].split(delimitador).map((c) => c.trim());

    const valores: Partial<Record<CampoAprendiz, string>> = {};
    columnas.forEach((campo, idx) => {
      if (campo === "ignorar") return;
      if (!(campo in valores)) valores[campo] = celdas[idx] ?? "";
    });

    const cedula = (valores.cedula ?? "").trim();
    const nombres = (valores.nombres ?? "").trim();
    const apellidos = (valores.apellidos ?? "").trim();
    const celular = (valores.celular ?? "").trim();
    const email = (valores.email ?? "").trim();
    const fichaCodigo = (valores.fichaCodigo ?? "").trim();

    if (!cedula || !nombres || !apellidos || !celular || !email || !fichaCodigo) {
      errores.push({
        linea: numeroLinea,
        motivo: "Faltan datos obligatorios (documento, nombres, apellidos, teléfono, correo o ficha).",
      });
      continue;
    }

    if (!EMAIL_REGEX.test(email)) {
      errores.push({ linea: numeroLinea, motivo: `Correo no válido: "${email}".` });
      continue;
    }

    // Opcional: vacía queda sin alternativa; escrita, tiene que ser una de las de la guía.
    const alternativaTexto = (valores.alternativa ?? "").trim();
    const alternativa = alternativaTexto ? (ALTERNATIVA_MAP[claveEncabezado(alternativaTexto)] ?? null) : null;
    if (alternativaTexto && !alternativa) {
      errores.push({
        linea: numeroLinea,
        motivo: `Alternativa de Etapa Productiva no reconocida: "${alternativaTexto}".`,
      });
      continue;
    }

    filas.push({
      linea: numeroLinea,
      cedula,
      nombres,
      apellidos,
      celular,
      email,
      fichaCodigo,
      alternativaEtapaProductiva: alternativa,
    });
  }

  return { filas, errores };
}
