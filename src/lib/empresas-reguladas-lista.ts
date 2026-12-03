import { validarNit } from "@/lib/nit";

// Lectura de la hoja de empresas reguladas (3 dic 2026). Sin base de datos, para poder probarla
// sola (tests/empresas-reguladas.test.mjs); la carga está en src/lib/empresas-reguladas.ts.

export type FilaRegulada = { nitBase: string; razonSocial: string; regional: string | null };

export type ListaLeida = {
  filas: FilaRegulada[];
  // Filas que no se pudieron leer, con su número en la hoja (las primeras 20).
  errores: { fila: number; motivo: string }[];
  totalErrores: number;
  repetidas: number;
};

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v)).replace(/\s+/g, " ").trim();

// Lee las filas de la hoja. Busca los encabezados (NIT, Razón social y, si está, Regional) en las
// primeras cinco filas; las columnas pueden estar en cualquier orden.
export function leerListaReguladas(hoja: unknown[][]): { ok: true; lista: ListaLeida } | { ok: false; error: string } {
  const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  let encabezado = -1;
  let colNit = -1;
  let colNombre = -1;
  let colRegional = -1;
  for (let i = 0; i < Math.min(5, hoja.length) && encabezado < 0; i++) {
    const celdas = (hoja[i] ?? []).map((c) => sinTildes(texto(c)));
    const nit = celdas.findIndex((c) => /^nit\b/.test(c));
    const nombre = celdas.findIndex((c) => /razon|nombre|empresa/.test(c));
    if (nit >= 0 && nombre >= 0) {
      encabezado = i;
      colNit = nit;
      colNombre = nombre;
      colRegional = celdas.findIndex((c) => /regional/.test(c));
    }
  }
  if (encabezado < 0) {
    return { ok: false, error: "No encontré los encabezados «NIT» y «Razón social» en las primeras filas de la hoja." };
  }

  const vistos = new Set<string>();
  const filas: FilaRegulada[] = [];
  const errores: ListaLeida["errores"] = [];
  let totalErrores = 0;
  let repetidas = 0;
  const error = (fila: number, motivo: string) => {
    totalErrores++;
    if (errores.length < 20) errores.push({ fila, motivo });
  };

  for (let i = encabezado + 1; i < hoja.length; i++) {
    const fila = hoja[i] ?? [];
    const nitCrudo = texto(fila[colNit]).replace(/[.\s]/g, "");
    const razonSocial = texto(fila[colNombre]);
    if (!nitCrudo && !razonSocial) continue; // fila vacía
    const numero = i + 1;
    let base = nitCrudo;
    if (nitCrudo.includes("-")) {
      const v = validarNit(nitCrudo);
      if (!v.ok) {
        error(numero, `NIT «${nitCrudo}»: ${v.error}`);
        continue;
      }
      base = v.base;
    }
    if (!/^\d{5,15}$/.test(base)) {
      error(numero, nitCrudo ? `NIT «${nitCrudo}» no es un número.` : "Falta el NIT.");
      continue;
    }
    if (razonSocial.length < 2) {
      error(numero, `Falta la razón social del NIT ${base}.`);
      continue;
    }
    if (vistos.has(base)) {
      repetidas++;
      continue;
    }
    vistos.add(base);
    filas.push({ nitBase: base, razonSocial, regional: colRegional >= 0 ? texto(fila[colRegional]) || null : null });
  }
  return { ok: true, lista: { filas, errores, totalErrores, repetidas } };
}

