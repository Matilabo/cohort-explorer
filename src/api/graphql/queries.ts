import type { Criterio, DefinicionCohorte, GrupoCriterios, Nivel } from "@/domain/types";
import { grupoEstaVacio } from "@/domain/criteria";

/**
 * Documentos GraphQL y sus tipos de respuesta, escritos a mano: el esquema
 * es chico y propio, y así el lector ve exactamente qué pide cada vista.
 */

const FRAGMENTO_BIOMARCADOR = /* GraphQL */ `
  fragment BiomarcadorBasico on Biomarcador {
    nombre
    unidad
    rango { min max }
    descripcion
    interpretacion {
      bajo { condicion icd10 mensaje }
      alto { condicion icd10 mensaje }
    }
  }
`;

export const QUERY_CATALOGO = /* GraphQL */ `
  ${FRAGMENTO_BIOMARCADOR}
  query Catalogo {
    biomarcadores {
      ...BiomarcadorBasico
      relacionados { nombre }
    }
    proyectos { proyecto n }
  }
`;

export interface BiomarcadorGql {
  nombre: string;
  unidad: string;
  rango: { min: number; max: number };
  descripcion: string;
  interpretacion: {
    bajo: { condicion: string | null; icd10: string | null; mensaje: string };
    alto: { condicion: string | null; icd10: string | null; mensaje: string };
  };
}
export interface CatalogoData {
  biomarcadores: Array<BiomarcadorGql & { relacionados: Array<{ nombre: string }> }>;
  proyectos: Array<{ proyecto: string; n: number }>;
}

/** La vista de resumen: totales, distribución por biomarcador, ICD-10 y una muestra de casos. */
export const QUERY_COHORTE_RESUMEN = /* GraphQL */ `
  query CohorteResumen($definicion: DefinicionCohorteInput!, $muestra: Int!) {
    cohorte(definicion: $definicion) {
      clave
      total
      caseIds
      porProyecto { proyecto n }
      icd10 { codigo condicion n }
      resumen {
        biomarcador { nombre unidad rango { min max } }
        n media mediana desvio p25 p75 min max pctBajo pctNormal pctAlto
      }
      casos(limit: $muestra) {
        caseId
        submitterId
        proyecto
        lecturas { biomarcador { nombre unidad } valor nivel }
        reporte { icd10Detectados }
      }
    }
  }
`;

export type NivelGql = "BAJO" | "NORMAL" | "ALTO";

export interface ResumenBiomarcadorGql {
  biomarcador: { nombre: string; unidad: string; rango: { min: number; max: number } };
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
export interface CasoMuestraGql {
  caseId: string;
  submitterId: string;
  proyecto: string;
  lecturas: Array<{ biomarcador: { nombre: string; unidad: string }; valor: number; nivel: NivelGql }>;
  reporte: { icd10Detectados: string[] };
}
export interface CohorteResumenData {
  cohorte: {
    clave: string;
    total: number;
    caseIds: string[];
    porProyecto: Array<{ proyecto: string; n: number }>;
    icd10: Array<{ codigo: string; condicion: string; n: number }>;
    resumen: ResumenBiomarcadorGql[];
    casos: CasoMuestraGql[];
  };
}

/** Detalle de un caso: el reporte completo del pipeline. */
export const QUERY_CASO = /* GraphQL */ `
  query Caso($caseId: ID!) {
    caso(caseId: $caseId) {
      caseId
      submitterId
      proyecto
      lecturas { biomarcador { nombre unidad rango { min max } } valor nivel }
      reporte { texto contextoUsado icd10Detectados }
    }
  }
`;
export interface CasoData {
  caso: {
    caseId: string;
    submitterId: string;
    proyecto: string;
    lecturas: Array<{
      biomarcador: { nombre: string; unidad: string; rango: { min: number; max: number } };
      valor: number;
      nivel: NivelGql;
    }>;
    reporte: { texto: string; contextoUsado: string; icd10Detectados: string[] };
  } | null;
}

/* ---------- Mapeo dominio → input GraphQL ---------- */

const NIVEL_GQL: Record<Nivel, NivelGql> = { bajo: "BAJO", normal: "NORMAL", alto: "ALTO" };

interface CriterioInputGql {
  biomarcador: string;
  nivel?: NivelGql;
  operador?: "GT" | "GTE" | "LT" | "LTE" | "EQ" | "BETWEEN";
  valor?: number;
  valorMax?: number;
  presente?: boolean;
}
interface GrupoInputGql {
  logica: "AND" | "OR";
  criterios: CriterioInputGql[];
  grupos: GrupoInputGql[];
}
export interface DefinicionInputGql {
  proyectos: string[];
  raiz: GrupoInputGql;
}

function criterioAInput(c: Criterio): CriterioInputGql {
  switch (c.kind) {
    case "nivel":
      return { biomarcador: c.biomarcador, nivel: NIVEL_GQL[c.nivel] };
    case "presente":
      return { biomarcador: c.biomarcador, presente: true };
    case "valor":
      return {
        biomarcador: c.biomarcador,
        operador: c.operador.toUpperCase() as CriterioInputGql["operador"],
        valor: c.valor,
        ...(c.operador === "between" ? { valorMax: c.valorMax ?? c.valor } : {}),
      };
  }
}

function grupoAInput(g: GrupoCriterios): GrupoInputGql {
  return {
    logica: g.logica,
    criterios: g.criterios.map(criterioAInput),
    // Los grupos vacíos no viajan: no cambian el resultado y ensucian la clave.
    grupos: g.grupos.filter((h) => !grupoEstaVacio(h)).map(grupoAInput),
  };
}

export function definicionAInput(def: DefinicionCohorte): DefinicionInputGql {
  return { proyectos: [...def.proyectos].sort(), raiz: grupoAInput(def.raiz) };
}
