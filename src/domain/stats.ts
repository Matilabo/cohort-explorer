import type {
  BiomarkerDefinition,
  CasoPipeline,
  ConteoIcd10,
  Nivel,
  ResumenBiomarcador,
} from "./types";

/**
 * Estadística descriptiva pura sobre la salida del pipeline.
 * Sin dependencias: se comparte entre el servidor GraphQL, MSW y los tests.
 */

export function media(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

/**
 * Cuantil con interpolación lineal (método R-7, el mismo que numpy por
 * defecto), para que los números coincidan con lo que un investigador
 * obtendría en pandas.
 */
export function cuantil(xs: readonly number[], q: number): number | null {
  if (xs.length === 0) return null;
  if (q < 0 || q > 1) throw new RangeError("q debe estar en [0, 1]");
  const ordenados = [...xs].sort((a, b) => a - b);
  const pos = (ordenados.length - 1) * q;
  const base = Math.floor(pos);
  const resto = pos - base;
  const inferior = ordenados[base];
  const superior = ordenados[base + 1];
  if (inferior === undefined) return null;
  if (superior === undefined || resto === 0) return inferior;
  return inferior + resto * (superior - inferior);
}

export function mediana(xs: readonly number[]): number | null {
  return cuantil(xs, 0.5);
}

/** Desvío estándar muestral (n − 1). Con n < 2 no está definido. */
export function desvioMuestral(xs: readonly number[]): number | null {
  if (xs.length < 2) return null;
  const m = media(xs);
  if (m === null) return null;
  const suma = xs.reduce((acc, x) => acc + (x - m) ** 2, 0);
  return Math.sqrt(suma / (xs.length - 1));
}

/**
 * Clasifica un valor según el rango de referencia del catálogo. Replica la
 * regla que el formulario del pipeline aplica en el cliente (rules_json).
 */
export function clasificarNivel(
  valor: number,
  rango: { min: number; max: number },
): Nivel {
  if (valor < rango.min) return "bajo";
  if (valor > rango.max) return "alto";
  return "normal";
}

function porcentaje(parte: number, total: number): number {
  return total === 0 ? 0 : (parte / total) * 100;
}

export function resumirBiomarcador(
  casos: readonly CasoPipeline[],
  def: BiomarkerDefinition,
): ResumenBiomarcador {
  const valores: number[] = [];
  let bajo = 0;
  let normal = 0;
  let alto = 0;

  for (const caso of casos) {
    const lectura = caso.biomarcadores.find(
      (b) => b.nombre_biomarcador === def.nombre_biomarcador,
    );
    if (!lectura) continue;
    valores.push(lectura.valor_biomarcador);
    if (lectura.nivel_biomarcador === "bajo") bajo += 1;
    else if (lectura.nivel_biomarcador === "alto") alto += 1;
    else normal += 1;
  }

  const n = valores.length;
  return {
    biomarcador: def.nombre_biomarcador,
    unidad: def.unidad,
    rangoRef: def.rango,
    n,
    media: media(valores),
    mediana: mediana(valores),
    desvio: desvioMuestral(valores),
    p25: cuantil(valores, 0.25),
    p75: cuantil(valores, 0.75),
    min: n ? Math.min(...valores) : null,
    max: n ? Math.max(...valores) : null,
    pctBajo: porcentaje(bajo, n),
    pctNormal: porcentaje(normal, n),
    pctAlto: porcentaje(alto, n),
  };
}

export function resumirCohorte(
  casos: readonly CasoPipeline[],
  catalogo: readonly BiomarkerDefinition[],
): ResumenBiomarcador[] {
  return catalogo.map((def) => resumirBiomarcador(casos, def));
}

/**
 * Cuenta cuántos casos de la cohorte caen en cada código ICD-10 del
 * catálogo, según el nivel de cada lectura (alto → interpretacion.alto, etc.).
 * Un caso con dos lecturas que apuntan al mismo código se cuenta una sola vez.
 */
export function contarIcd10(
  casos: readonly CasoPipeline[],
  catalogo: readonly BiomarkerDefinition[],
): ConteoIcd10[] {
  const porNombre = new Map(catalogo.map((d) => [d.nombre_biomarcador, d]));
  const acumulado = new Map<string, { condicion: string; casos: Set<string> }>();

  for (const caso of casos) {
    for (const lectura of caso.biomarcadores) {
      if (lectura.nivel_biomarcador === "normal") continue;
      const def = porNombre.get(lectura.nombre_biomarcador);
      if (!def) continue;
      const interp = def.interpretacion[lectura.nivel_biomarcador];
      if (!interp.icd10) continue;
      const entrada = acumulado.get(interp.icd10) ?? {
        condicion: interp.condicion ?? interp.icd10,
        casos: new Set<string>(),
      };
      entrada.casos.add(caso.case_id);
      acumulado.set(interp.icd10, entrada);
    }
  }

  return [...acumulado.entries()]
    .map(([codigo, { condicion, casos: ids }]) => ({ codigo, condicion, n: ids.size }))
    .sort((a, b) => b.n - a.n || a.codigo.localeCompare(b.codigo));
}

/**
 * Índice de Jaccard entre dos conjuntos de ids. Sirve para decir cuánto se
 * solapan dos cohortes en la vista de comparación.
 */
export function solapamiento(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let interseccion = 0;
  for (const x of a) if (b.has(x)) interseccion += 1;
  const union = a.size + b.size - interseccion;
  return union === 0 ? 0 : interseccion / union;
}
