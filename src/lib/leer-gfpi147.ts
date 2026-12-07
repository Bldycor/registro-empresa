import {
  limpiarConPatrones,
  paginasDelPdf,
  renglones,
  textoDePaginas,
  textoEnOrdenDeLectura,
  unirTextos,
  type TextoPosicionado,
} from "@/lib/leer-pdf";

// Lectura de la bitácora GFPI-F-147 que el aprendiz adjunta, para no hacerle escribir a mano lo
// que ya está en el documento (requisito del 29 sep 2026).
//
// Ojo con la forma del archivo: la bitácora es una hoja de cálculo, y al exportarla a PDF las
// etiquetas salen en bloque y los valores después, no intercalados como en el GFPI-F-023. Por eso
// aquí no se puede recorrer «etiqueta → valor»: se acota la zona de cada sección y se reconoce
// cada dato por su forma (una fecha parece una fecha, un correo parece un correo) o por lo que
// queda al quitar el texto fijo de la plantilla.
//
// REGLAS, las mismas del otro lector:
// - Lo que no aparezca queda `null`; nunca se deduce ni se inventa.
// - Lo leído es una propuesta: el aprendiz lo revisa y corrige antes de enviar.
// - Un PDF escaneado no tiene texto y no se puede leer.

export type DatosBitacora = {
  numero: string | null;
  periodoDesde: string | null;
  periodoHasta: string | null;
  correoInstitucional: string | null;
  modalidadEjecucion: string | null;
  arlAfiliado: boolean | null;
  arlNivelRiesgo: string | null;
  arlRiesgoCorresponde: boolean | null;
  arlTieneEPP: boolean | null;
  // La tabla «Descripción de las actividades realizadas».
  descripcion: string | null;
  competencias: string | null;
  fechaInicio: string | null;
  fechaFin: string | null;
  evidenciaCumplimiento: string | null;
  observaciones: string | null;
};

// Una fila de la tabla «Descripción de las actividades realizadas».
export type ActividadLeida = {
  descripcion: string;
  competencias: string | null;
  fechaInicio: string | null;
  fechaFin: string | null;
  evidenciaCumplimiento: string | null;
  observaciones: string | null;
};

export type LecturaBitacora = {
  datos: Partial<DatosBitacora>;
  leidos: number;
  sinTexto: boolean;
  // Solo cuando hay texto pero no actividades: qué títulos de la tabla se hallaron (para el registro).
  diagnostico?: ReturnType<typeof diagnosticoTabla>;
  // Todas las filas de la tabla de actividades, leídas por posición (9 nov 2026). Vacío si la
  // tabla no se reconoce entera.
  actividades?: ActividadLeida[];
};

// Texto fijo de la plantilla dentro de la zona de actividades: son títulos de columna y
// aclaraciones, no lo que escribió el aprendiz.
const RELLENO_ACTIVIDADES = [
  /Descripci[óo]n de las actividades realizad[ao]s?/gi,
  /Descripci[óo]n de la actividad\s*\(?\s*Ingrese cuantas filas sean necesarias\s*\)?/gi,
  /Observaciones, inasistencias, dificultades presentadas,? y\/o comentarios realizados por el aprendiz y\/o jefe inmediato/gi,
  /Competencias del programa de formaci[óo]n aplicadas en el desarrollo de la actividad/gi,
  /Evidencia de cumplimiento\s*\(?\s*Indique si corresponde a un documento, proceso, producto, entregable u otro\s*\)?/gi,
  /En anexo puede fortalecer la evidencia si es el caso\.?/gi,
  /Fecha de inicio\s*\(?dd\/mm\/aa\)?/gi,
  /Fecha de fin\s*\(?dd\/mm\/aa\)?/gi,
  /Datos del instructor de seguimiento/gi,
  /Nombre completo del instructor de seguimiento/gi,
  /Correo electr[óo]nico del instructor de seguimiento/gi,
  /Seleccione con una "?X"? la alternativa de etapa productiva que est[áa] realizando/gi,
  /Marque[n]? con una X/gi,
  /Contrato de aprendizaje|Contrato de v[íi]nculo formativo|V[íi]nculo laboral|Proyecto productivo|Monitoria/gi,
  /\bx\b/gi,
];

// Zona de un documento entre dos marcas. Si no están, no se inventa nada.
function zona(texto: string, desde: RegExp, hasta: RegExp): string | null {
  const inicio = texto.search(desde);
  if (inicio === -1) return null;
  const resto = texto.slice(inicio);
  const fin = resto.slice(1).search(hasta);
  return fin === -1 ? resto : resto.slice(0, fin + 1);
}

function siNo(texto: string | null): boolean | null {
  if (!texto) return null;
  const t = texto.trim().toLowerCase();
  if (/^s[ií]\b/.test(t)) return true;
  if (/^no\b/.test(t)) return false;
  return null;
}

export async function leerBitacora(archivo: ArrayBuffer): Promise<LecturaBitacora> {
  const paginas = await paginasDelPdf(archivo);
  const texto = textoDePaginas(paginas);
  if (texto.replace(/\s/g, "").length < 200) {
    return { datos: {}, leidos: 0, sinTexto: true };
  }

  const datos = leerEnOrdenDelArchivo(texto);

  // Excel para Mac guarda los textos en otro orden (28 oct 2026): el período, la ARL y las
  // actividades no quedan junto a sus etiquetas. Ahí se lee la hoja por posición: lo que falte se
  // completa con eso, y la primera actividad, si se reconoce su tabla, sale columna por columna.
  const porPosicion = leerPorPosicion(paginas);
  for (const clave of Object.keys(porPosicion) as (keyof DatosBitacora)[]) {
    if (datos[clave] === null || datos[clave] === undefined) Object.assign(datos, { [clave]: porPosicion[clave] });
  }
  const actividades = actividadesDelDocumento(paginas);
  // La primera fila llena los campos sueltos de actividad, que el formulario usaba antes.
  if (actividades[0]) Object.assign(datos, actividades[0]);

  const leidos = Object.values(datos).filter((v) => v !== null && v !== undefined).length;
  return {
    datos,
    leidos,
    sinTexto: false,
    ...(actividades.length ? { actividades } : { diagnostico: diagnosticoTabla(paginas) }),
  };
}

function leerEnOrdenDelArchivo(texto: string): Partial<DatosBitacora> {
  const t = texto.replace(/\s+/g, " ");

  const datos: Partial<DatosBitacora> = {};

  // La hoja diligenciada empieza en «Bitácora N° X»; antes va el instructivo, que no interesa.
  const hoja = t.slice(Math.max(0, t.lastIndexOf("Bitácora N°")));

  const numero = hoja.match(/Bitácora N°\s*(\d{1,2})/)?.[1];
  if (numero) datos.numero = numero;

  // «Período a reportar Desde10/7/2026 hasta 25/7/2026» — el export pega el "Desde" al valor.
  // El export pega el "Desde" al valor y a veces se come un separador («Desde26/72026»), así que
  // cada extremo se busca por separado: si uno viene partido se deja vacío y el otro se aprovecha.
  const periodo = hoja.match(/Per[íi]odo a reportar\s*Desde(.{0,24}?)\s*hasta(.{0,24}?)(?:Datos|Nombre|$)/i);
  if (periodo) {
    const fecha = (trozo: string) => trozo.match(/\d{1,2}\/\d{1,2}\/\d{2,4}/)?.[0] ?? null;
    datos.periodoDesde = fecha(periodo[1]);
    datos.periodoHasta = fecha(periodo[2]);
  }

  const correo = hoja.match(/[A-Za-z0-9._%+-]+@(?:soy\.)?sena\.edu\.co/)?.[0];
  if (correo) datos.correoInstitucional = correo;

  const modalidad = hoja.match(
    /Modalidad de ejecuci[óo]n de la etapa productiva\s*\(?\s*presencial o virtual\s*\)?\s*([A-Za-zíé]+)/i,
  )?.[1];
  if (modalidad && /^(presencial|virtual)$/i.test(modalidad)) {
    datos.modalidadEjecucion = modalidad.toLowerCase() === "virtual" ? "VIRTUAL" : "PRESENCIAL";
  }

  // ARL: las respuestas van sueltas después de sus preguntas.
  const zonaArl = zona(hoja, /Informaci[óo]n afiliaci[óo]n a la ARL/i, /Firma del aprendiz|Anexo:/i);
  if (zonaArl) {
    const afiliado = zonaArl.match(/¿El aprendiz se encuentra afiliado a la ARL\?\s*(s[ií]|no)/i)?.[1];
    datos.arlAfiliado = siNo(afiliado ?? null);
    const nivel = zonaArl.match(/\bnivel\s*(?:de riesgo)?\s*(I{1,3}V?|IV|V|[1-5])\b/i)?.[1];
    if (nivel) {
      const romanos: Record<string, string> = { "1": "I", "2": "II", "3": "III", "4": "IV", "5": "V" };
      datos.arlNivelRiesgo = (romanos[nivel] ?? nivel.toUpperCase());
    }
    const corresponde = zonaArl.match(/corresponde a las actividades[^?]*\?\s*(s[ií]|no)/i)?.[1];
    datos.arlRiesgoCorresponde = siNo(corresponde ?? null);
    const epp = zonaArl.match(/elementos de protecci[óo]n personal[^?]*\?\s*(s[ií]|no)/i)?.[1];
    datos.arlTieneEPP = siNo(epp ?? null);
  }

  // Zona de actividades: de su título hasta la sección de ARL.
  const zonaActividades = zona(
    hoja,
    /Descripci[óo]n de las actividades realizad/i,
    /Informaci[óo]n afiliaci[óo]n a la ARL/i,
  );
  if (zonaActividades) {
    const fechas = zonaActividades.match(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g) ?? [];
    if (fechas[0]) datos.fechaInicio = fechas[0];
    if (fechas[1]) datos.fechaFin = fechas[1];

    // Lo que queda al quitar el texto fijo, las fechas y los datos del instructor es lo que
    // escribió el aprendiz. No se puede saber qué parte es de cada columna —la hoja de cálculo
    // no conserva ese orden al exportarse—, así que va completo a la descripción para que él lo
    // reparta. Es más honesto que repartirlo adivinando.
    let libre = limpiarConPatrones(zonaActividades, RELLENO_ACTIVIDADES)
      .replace(/\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, " ")
      .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    // El nombre del instructor queda suelto en esa zona; no es una actividad.
    libre = libre.replace(/\b[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+){2,}\b/g, " ").replace(/\s+/g, " ").trim();

    if (libre.length >= 3) datos.descripcion = libre;
  }

  return datos;
}

const FECHA = /^\d{1,2}\/\d{1,2}\/\d{2,4}$/;

// Número, período y ARL según dónde está cada texto en la hoja.
export function leerPorPosicion(paginas: TextoPosicionado[][]): Partial<DatosBitacora> {
  const datos: Partial<DatosBitacora> = {};
  const t = textoEnOrdenDeLectura(paginas).replace(/\s+/g, " ");
  const hoja = t.slice(Math.max(0, t.lastIndexOf("Bitácora N°")));

  // «Bitácora N° Período a reportar 1 Desde 06/04/2026 hasta 06/05/2026»: las etiquetas en un
  // renglón y los valores en el de abajo.
  const numero = hoja.match(/Bitácora N°\s*(?:Per[íi]odo a reportar\s*)?(\d{1,2})\b/)?.[1];
  if (numero) datos.numero = numero;
  const periodo = hoja.match(/Desde\s*(\d{1,2}\/\d{1,2}\/\d{2,4})\s*hasta\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
  if (periodo) {
    datos.periodoDesde = periodo[1];
    datos.periodoHasta = periodo[2];
  }

  // ARL: la respuesta de cada pregunta va en la celda de abajo o en la de la derecha. Se toma la
  // respuesta más cercana en esas dos direcciones.
  const items = paginas.flat();
  const respuesta = (pregunta: RegExp, forma: RegExp): string | null => {
    const p = items.find((i) => pregunta.test(i.s));
    if (!p) return null;
    const candidatas = items.filter((i) => {
      if (!forma.test(i.s.trim())) return false;
      const derecha = i.x >= p.x + p.w - 2 && Math.abs(i.y - p.y) <= 15;
      const debajo = i.y < p.y && p.y - i.y <= 30 && i.x >= p.x - 5 && i.x <= p.x + p.w + 5;
      return derecha || debajo;
    });
    const distancia = (i: TextoPosicionado) => Math.hypot(i.x - p.x, i.y - p.y);
    return candidatas.sort((a, b) => distancia(a) - distancia(b))[0]?.s.trim() ?? null;
  };
  const SI_NO = /^(s[ií]|no|n\/?a)$/i;
  // En celdas angostas Excel parte la pregunta en dos renglones («¿El aprendiz se encuentra» /
  // «afiliado a la ARL?», 7 dic 2026): basta con reconocer el primero.
  datos.arlAfiliado = siNo(respuesta(/se encuentra afiliado|^¿?\s*El aprendiz se encuentra$/i, SI_NO));
  datos.arlRiesgoCorresponde = siNo(respuesta(/riesgo de la ARL corresponde/i, SI_NO));
  datos.arlTieneEPP = siNo(respuesta(/cuenta con los elementos de|^¿?\s*El aprendiz cuenta con$/i, SI_NO));
  // El nivel se escribe «II», «2» o «NIVEL 2».
  const nivel = respuesta(/nivel de riesgo actual/i, /^(nivel\s*)?(I{1,3}|IV|V|[1-5])$/i)?.replace(/^nivel\s*/i, "");
  if (nivel) {
    const romanos: Record<string, string> = { "1": "I", "2": "II", "3": "III", "4": "IV", "5": "V" };
    datos.arlNivelRiesgo = romanos[nivel] ?? nivel.toUpperCase();
  }
  return datos;
}

// Las filas de la tabla de actividades, columna por columna. Las columnas salen de los títulos
// de la tabla (el límite entre dos es el punto medio de sus títulos) y cada fila, de su fecha de
// inicio: una fila va desde la mitad del camino a la fila de arriba hasta la mitad del camino a la
// de abajo. Si la tabla no se reconoce entera, no se devuelve nada.
//
// La tabla puede seguir en la página siguiente sin repetir los títulos (7 dic 2026, bitácora 1 de un
// aprendiz de la ficha 3209928: 2 actividades en la página 1 y 8 en la 2). Ahí se usan las columnas
// de la página anterior hasta encontrar la sección de la ARL, que cierra la tabla.
type Columna = { clave: keyof ActividadLeida; centro: number; y: number };

const TITULOS_TABLA: [keyof ActividadLeida, RegExp][] = [
  ["descripcion", /^Descripci[óo]n de la actividad/i],
  ["competencias", /^Competencias del programa de formaci[óo]n/i],
  ["fechaInicio", /^Fecha de inicio/i],
  ["fechaFin", /^Fecha de fin/i],
  // Basta el primer renglón del título: en columnas angostas Excel lo parte en «Evidencia de» y
  // «cumplimiento» (7 dic 2026), y sin esta columna la tabla no se reconocía.
  ["evidenciaCumplimiento", /^Evidencia de\b/i],
  ["observaciones", /^Observaciones, inasistencias/i],
];

const ARL_TITULO = /Informaci[óo]n afiliaci[óo]n a la ARL/i;

// Columnas de la tabla en una página que tiene sus títulos, y el renglón donde terminan.
function columnasDeLaPagina(pagina: TextoPosicionado[]): { cols: Columna[]; finTitulos: number } | null {
  const columnas = TITULOS_TABLA.map(([clave, patron]) => {
    const t = pagina.find((i) => patron.test(i.s.trim()));
    return t ? { clave, centro: t.x + t.w / 2, y: t.y } : null;
  });
  const fijas = columnas.filter((c) => c && c.clave !== "fechaInicio" && c.clave !== "fechaFin");
  if (fijas.length < 4) return null;
  // Las columnas de fecha se ubican por sus títulos, pero hay aprendices que escriben la fecha
  // encima del título «Fecha de inicio (dd/mm/aa)» (pasó el 17 nov 2026: la tabla no se
  // reconocía y no podían enviar). Si falta alguno, se ubica por las fechas escritas entre
  // «Competencias» y «Evidencia»: la columna más a la izquierda es el inicio, la otra el fin.
  if (!columnas[2] || !columnas[3]) {
    const competencias = columnas[1]!;
    const evidencia = columnas[4]!;
    const centros = pagina
      .filter((i) => FECHA.test(i.s.trim()))
      .map((i) => i.x + i.w / 2)
      .filter((c) => c > competencias.centro && c < evidencia.centro)
      .sort((a, b) => a - b);
    if (!centros.length) return null;
    const izquierda = centros[0];
    const derecha = centros[centros.length - 1];
    if (derecha - izquierda < 10) return null; // una sola columna con fechas: no se puede saber cuál es
    columnas[2] ??= { clave: "fechaInicio", centro: izquierda, y: competencias.y };
    columnas[3] ??= { clave: "fechaFin", centro: derecha, y: competencias.y };
  }
  const cols = (columnas as Columna[]).sort((a, b) => a.centro - b.centro);
  if (cols[0].clave !== "descripcion" || cols[2].clave !== "fechaInicio") return null;
  const techo = Math.min(...cols.map((c) => c.y));
  // Los títulos de la tabla ocupan varios renglones: se mira desde el último renglón que los
  // contiene hacia abajo, hasta la sección de la ARL.
  const finTitulos = Math.min(
    ...pagina
      .filter((i) => i.y <= techo + 12 && i.y >= techo - 25 && /\(?dd\/mm\/aa\)?|filas sean necesarias|es el caso|jefe inmediato|desarrollo de la actividad|^cumplimiento$|Indique si corresponde/i.test(i.s.trim()))
      .map((i) => i.y),
    techo,
  );
  return { cols, finTitulos };
}

export function actividadesDelDocumento(paginas: TextoPosicionado[][]): ActividadLeida[] {
  const filas: ActividadLeida[] = [];
  let anteriores: Columna[] | null = null; // columnas de la página anterior, si la tabla sigue
  for (const pagina of paginas) {
    const tabla = columnasDeLaPagina(pagina);
    if (!tabla && !anteriores) continue;
    const cols: Columna[] = tabla?.cols ?? anteriores!;
    const techoCuerpo = tabla ? tabla.finTitulos - 1 : Infinity; // en la continuación, desde arriba
    const arl = pagina.find((i) => ARL_TITULO.test(i.s));
    const piso = arl ? arl.y : -Infinity;
    const limites = cols.slice(1).map((c, k) => (cols[k].centro + c.centro) / 2);
    const columnaDe = (i: TextoPosicionado) => cols[limites.filter((l) => i.x + i.w / 2 > l).length].clave;

    const cuerpo = pagina.filter((i) => i.y < techoCuerpo && i.y > piso + 1);
    const inicios = cuerpo.filter((i) => columnaDe(i) === "fechaInicio" && FECHA.test(i.s.trim())).sort((a, b) => b.y - a.y);

    // Donde la fila no tiene vecina ni borde (arriba en la continuación, abajo al final de una
    // página sin la ARL) se toma el alto de la fila vecina, y al menos tres renglones: así el pie o
    // el encabezado de la página no se cuelan en la actividad.
    const media = (k: number) => {
      const vecina = inicios[k - 1] ?? inicios[k + 1];
      return Math.max(24, vecina ? Math.abs(vecina.y - inicios[k].y) / 2 : 0);
    };
    inicios.forEach((inicio, k) => {
      const arriba =
        k > 0 ? (inicios[k - 1].y + inicio.y) / 2 : techoCuerpo === Infinity ? inicio.y + media(k) : techoCuerpo;
      const abajo = inicios[k + 1] ? (inicio.y + inicios[k + 1].y) / 2 : piso === -Infinity ? inicio.y - media(k) : piso;
      const enFila = cuerpo.filter((i) => i.y > abajo && i.y <= arriba);
      const valor = (clave: keyof ActividadLeida) =>
        renglones(enFila.filter((i) => columnaDe(i) === clave)).map(unirTextos).join(" ").replace(/\s+/g, " ").trim() || null;
      const fecha = (clave: keyof ActividadLeida) => {
        const v = valor(clave);
        return v && FECHA.test(v) ? v : null;
      };
      const descripcion = valor("descripcion");
      if (!descripcion) return;
      filas.push({
        descripcion,
        competencias: valor("competencias"),
        fechaInicio: fecha("fechaInicio"),
        fechaFin: fecha("fechaFin"),
        evidenciaCumplimiento: valor("evidenciaCumplimiento"),
        observaciones: valor("observaciones"),
      });
    });
    if (arl) break; // la ARL cierra la tabla
    anteriores = cols;
  }
  return filas;
}

// Para el registro del servidor cuando un PDF con texto no da actividades (7 dic 2026): qué títulos
// de la tabla se encontraron en cada página y si está la sección de la ARL. Con eso se ve de una vez
// por qué no se reconoció la tabla, sin pedirle el archivo al aprendiz. Solo títulos de la
// plantilla: nada de lo que escribió.
export function diagnosticoTabla(paginas: TextoPosicionado[][]) {
  return paginas.map((pagina, n) => ({
    pagina: n + 1,
    titulos: TITULOS_TABLA.filter(([, patron]) => pagina.some((i) => patron.test(i.s.trim()))).map(([clave]) => clave),
    arl: pagina.some((i) => ARL_TITULO.test(i.s)),
  }));
}
