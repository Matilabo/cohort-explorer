import { GraphQLError } from "graphql";
import type { IResolvers } from "@graphql-tools/utils";
import {
  claveDefinicion,
  filtrarCasos,
  hashCadena,
  nuevoId,
} from "@/domain/criteria";
import { contarIcd10, resumirBiomarcador } from "@/domain/stats";
import type {
  BiomarkerDefinition,
  CasoPipeline,
  Criterio,
  DefinicionCohorte,
  GrupoCriterios,
  Nivel,
  OperadorNumerico,
} from "@/domain/types";

/**
 * Resolvers del esquema. Reciben los datos por contexto, así el mismo código
 * sirve al servidor Yoga (lee los JSON del disco) y a MSW (los importa).
 */

export interface ContextoGraphQL {
  catalogo: readonly BiomarkerDefinition[];
  casos: readonly CasoPipeline[];
}

/* ---------- Tipos de entrada tal como llegan del cliente ---------- */

interface CriterioInput {
  biomarcador: string;
  nivel?: "BAJO" | "NORMAL" | "ALTO" | null;
  operador?: "GT" | "GTE" | "LT" | "LTE" | "EQ" | "BETWEEN" | null;
  valor?: number | null;
  valorMax?: number | null;
  presente?: boolean | null;
}
interface GrupoInput {
  logica: "AND" | "OR";
  criterios?: CriterioInput[] | null;
  grupos?: GrupoInput[] | null;
}
interface DefinicionInput {
  proyectos?: string[] | null;
  raiz: GrupoInput;
}

const NIVEL_DESDE_ENUM: Record<"BAJO" | "NORMAL" | "ALTO", Nivel> = {
  BAJO: "bajo",
  NORMAL: "normal",
  ALTO: "alto",
};
const NIVEL_A_ENUM: Record<Nivel, "BAJO" | "NORMAL" | "ALTO"> = {
  bajo: "BAJO",
  normal: "NORMAL",
  alto: "ALTO",
};
const OPERADOR_DESDE_ENUM: Record<NonNullable<CriterioInput["operador"]>, OperadorNumerico> = {
  GT: "gt",
  GTE: "gte",
  LT: "lt",
  LTE: "lte",
  EQ: "eq",
  BETWEEN: "between",
};

function criterioDesdeInput(c: CriterioInput, catalogo: ReadonlySet<string>): Criterio {
  if (!catalogo.has(c.biomarcador)) {
    throw new GraphQLError(`Biomarcador desconocido: "${c.biomarcador}"`, {
      extensions: { code: "BAD_USER_INPUT" },
    });
  }
  const modos = [c.nivel != null, c.operador != null, c.presente === true].filter(Boolean).length;
  if (modos !== 1) {
    throw new GraphQLError(
      `El criterio de "${c.biomarcador}" debe indicar exactamente uno de: nivel, operador, presente.`,
      { extensions: { code: "BAD_USER_INPUT" } },
    );
  }
  const id = nuevoId("c");
  if (c.nivel != null) {
    return { kind: "nivel", id, biomarcador: c.biomarcador, nivel: NIVEL_DESDE_ENUM[c.nivel] };
  }
  if (c.operador != null) {
    if (c.valor == null || !Number.isFinite(c.valor)) {
      throw new GraphQLError(`Falta "valor" numérico para "${c.biomarcador}".`, {
        extensions: { code: "BAD_USER_INPUT" },
      });
    }
    if (c.operador === "BETWEEN" && (c.valorMax == null || c.valorMax < c.valor)) {
      throw new GraphQLError(`"valorMax" inválido para BETWEEN en "${c.biomarcador}".`, {
        extensions: { code: "BAD_USER_INPUT" },
      });
    }
    return {
      kind: "valor",
      id,
      biomarcador: c.biomarcador,
      operador: OPERADOR_DESDE_ENUM[c.operador],
      valor: c.valor,
      valorMax: c.valorMax ?? undefined,
    };
  }
  return { kind: "presente", id, biomarcador: c.biomarcador };
}

function grupoDesdeInput(g: GrupoInput, catalogo: ReadonlySet<string>, profundidad = 0): GrupoCriterios {
  if (profundidad > 8) {
    throw new GraphQLError("Anidamiento de grupos demasiado profundo (máx. 8).", {
      extensions: { code: "BAD_USER_INPUT" },
    });
  }
  return {
    id: nuevoId("g"),
    logica: g.logica,
    criterios: (g.criterios ?? []).map((c) => criterioDesdeInput(c, catalogo)),
    grupos: (g.grupos ?? []).map((h) => grupoDesdeInput(h, catalogo, profundidad + 1)),
  };
}

/* ---------- Objetos intermedios que devuelven los resolvers ---------- */

interface CohorteResuelta {
  clave: string;
  casos: CasoPipeline[];
}

const ICD10_REGEX = /\b[A-TV-Z][0-9]{2}(?:\.[0-9A-Z]{1,4})?\b/g;

export const resolvers: IResolvers<unknown, ContextoGraphQL> = {
  Query: {
    biomarcadores: (_p, _a, ctx) => ctx.catalogo,
    biomarcador: (_p, { nombre }: { nombre: string }, ctx) =>
      ctx.catalogo.find((b) => b.nombre_biomarcador === nombre) ?? null,
    caso: (_p, { caseId }: { caseId: string }, ctx) =>
      ctx.casos.find((c) => c.case_id === caseId) ?? null,
    proyectos: (_p, _a, ctx) => contarProyectos(ctx.casos),
    cohorte: (_p, { definicion }: { definicion: DefinicionInput }, ctx): CohorteResuelta => {
      const nombres = new Set(ctx.catalogo.map((b) => b.nombre_biomarcador));
      const def: DefinicionCohorte = {
        proyectos: definicion.proyectos ?? [],
        raiz: grupoDesdeInput(definicion.raiz, nombres),
      };
      return { clave: hashCadena(claveDefinicion(def)), casos: filtrarCasos(ctx.casos, def) };
    },
  },

  Cohorte: {
    clave: (c: CohorteResuelta) => c.clave,
    total: (c: CohorteResuelta) => c.casos.length,
    caseIds: (c: CohorteResuelta) => c.casos.map((x) => x.case_id),
    casos: (c: CohorteResuelta, { limit, offset }: { limit?: number | null; offset?: number | null }) =>
      c.casos.slice(offset ?? 0, (offset ?? 0) + Math.min(limit ?? 50, 500)),
    resumen: (c: CohorteResuelta, { biomarcadores }: { biomarcadores?: string[] | null }, ctx) => {
      const defs = biomarcadores
        ? ctx.catalogo.filter((b) => biomarcadores.includes(b.nombre_biomarcador))
        : ctx.catalogo;
      return defs.map((def) => ({ def, resumen: resumirBiomarcador(c.casos, def) }));
    },
    icd10: (c: CohorteResuelta, _a, ctx) => contarIcd10(c.casos, ctx.catalogo),
    porProyecto: (c: CohorteResuelta) => contarProyectos(c.casos),
  },

  ResumenBiomarcador: {
    biomarcador: (r: { def: BiomarkerDefinition }) => r.def,
    n: (r: { resumen: { n: number } }) => r.resumen.n,
    media: (r: { resumen: { media: number | null } }) => r.resumen.media,
    mediana: (r: { resumen: { mediana: number | null } }) => r.resumen.mediana,
    desvio: (r: { resumen: { desvio: number | null } }) => r.resumen.desvio,
    p25: (r: { resumen: { p25: number | null } }) => r.resumen.p25,
    p75: (r: { resumen: { p75: number | null } }) => r.resumen.p75,
    min: (r: { resumen: { min: number | null } }) => r.resumen.min,
    max: (r: { resumen: { max: number | null } }) => r.resumen.max,
    pctBajo: (r: { resumen: { pctBajo: number } }) => r.resumen.pctBajo,
    pctNormal: (r: { resumen: { pctNormal: number } }) => r.resumen.pctNormal,
    pctAlto: (r: { resumen: { pctAlto: number } }) => r.resumen.pctAlto,
  },

  Biomarcador: {
    nombre: (b: BiomarkerDefinition) => b.nombre_biomarcador,
    relacionados: (b: BiomarkerDefinition, _a, ctx) =>
      b.biomarcadores_relacionados
        .map((n) => ctx.catalogo.find((x) => x.nombre_biomarcador === n))
        .filter((x): x is BiomarkerDefinition => x !== undefined),
  },

  Caso: {
    caseId: (c: CasoPipeline) => c.case_id,
    submitterId: (c: CasoPipeline) => c.submitter_id,
    proyecto: (c: CasoPipeline) => c.project_id,
    lecturas: (c: CasoPipeline, _a, ctx) =>
      c.biomarcadores.flatMap((l) => {
        const def = ctx.catalogo.find((b) => b.nombre_biomarcador === l.nombre_biomarcador);
        // Una lectura cuyo biomarcador ya no está en el catálogo no se puede resolver: se omite.
        return def ? [{ def, lectura: l }] : [];
      }),
    reporte: (c: CasoPipeline) => ({
      texto: c.report,
      contextoUsado: c.context_used,
      icd10Detectados: [...new Set(c.report.match(ICD10_REGEX) ?? [])],
    }),
  },

  Lectura: {
    biomarcador: (l: { def: BiomarkerDefinition }) => l.def,
    valor: (l: { lectura: { valor_biomarcador: number } }) => l.lectura.valor_biomarcador,
    nivel: (l: { lectura: { nivel_biomarcador: Nivel } }) => NIVEL_A_ENUM[l.lectura.nivel_biomarcador],
  },
};

function contarProyectos(casos: readonly CasoPipeline[]) {
  const conteo = new Map<string, number>();
  for (const c of casos) conteo.set(c.project_id, (conteo.get(c.project_id) ?? 0) + 1);
  return [...conteo.entries()]
    .map(([proyecto, n]) => ({ proyecto, n }))
    .sort((a, b) => a.proyecto.localeCompare(b.proyecto));
}
