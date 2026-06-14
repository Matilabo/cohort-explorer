/**
 * Tipos del dominio. Reflejan, sin renombrar, el formato que produce el
 * pipeline BioRAG (data/source/data.json y el payload de generar_reporte).
 * Todo lo que el frontend sabe del dominio pasa por aquí.
 */

/** Entrada del catálogo de biomarcadores (un objeto de data.json / metadata.json). */
export interface BiomarkerDefinition {
  nombre_biomarcador: string;
  unidad: string;
  rango: { min: number; max: number };
  biomarcadores_relacionados: string[];
  descripcion: string;
  interpretacion: {
    bajo: Interpretacion;
    alto: Interpretacion;
  };
}

export interface Interpretacion {
  condicion: string | null;
  icd10: string | null;
  mensaje: string;
}

/** Nivel tal como lo emite el pipeline (`nivel_biomarcador`). */
export type Nivel = "bajo" | "normal" | "alto";

/** Una lectura de un paciente, idéntica al item que recibe generar_reporte. */
export interface LecturaPipeline {
  nombre_biomarcador: string;
  valor_biomarcador: number;
  nivel_biomarcador: Nivel;
}

/**
 * Registro por caso en la salida del pipeline. `report` y `context_used` son
 * exactamente las claves que devuelve RAGSystem.generar_reporte.
 */
export interface CasoPipeline {
  case_id: string;
  submitter_id: string;
  project_id: string;
  biomarcadores: LecturaPipeline[];
  report: string;
  context_used: string;
}

/* ---------- Criterios de cohorte ---------- */

export type Logica = "AND" | "OR";

export type OperadorNumerico = "gt" | "gte" | "lt" | "lte" | "eq" | "between";

export type Criterio =
  | {
      kind: "nivel";
      id: string;
      biomarcador: string;
      nivel: Nivel;
    }
  | {
      kind: "valor";
      id: string;
      biomarcador: string;
      operador: OperadorNumerico;
      valor: number;
      /** Solo para `between`: cota superior inclusiva. */
      valorMax?: number;
    }
  | {
      kind: "presente";
      id: string;
      biomarcador: string;
    };

export interface GrupoCriterios {
  id: string;
  logica: Logica;
  criterios: Criterio[];
  grupos: GrupoCriterios[];
}

/** Definición completa de una cohorte: proyectos del GDC + árbol de criterios. */
export interface DefinicionCohorte {
  proyectos: string[];
  raiz: GrupoCriterios;
}

/* ---------- Resultados ---------- */

export interface ResumenBiomarcador {
  biomarcador: string;
  unidad: string;
  rangoRef: { min: number; max: number };
  n: number;
  media: number | null;
  mediana: number | null;
  desvio: number | null;
  p25: number | null;
  p75: number | null;
  min: number | null;
  max: number | null;
  pctBajo: number;
  pctNormal: number;
  pctAlto: number;
}

export interface ConteoIcd10 {
  codigo: string;
  condicion: string;
  n: number;
}

/** Omit distributivo: conserva la unión discriminada al quitar `id`. */
export type CriterioSinId = Criterio extends infer C ? (C extends Criterio ? Omit<C, "id"> : never) : never;
