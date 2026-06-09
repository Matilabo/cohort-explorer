import type {
  CasoPipeline,
  Criterio,
  DefinicionCohorte,
  GrupoCriterios,
  LecturaPipeline,
  Logica,
} from "./types";

/**
 * Módulo puro de evaluación de criterios. No conoce React, red ni
 * almacenamiento: recibe casos y una definición, devuelve casos.
 * Vive en el dominio para poder reusarlo fuera de la interfaz.
 */

let secuencia = 0;

/** Ids estables y legibles para los nodos del árbol (no hace falta UUID). */
export function nuevoId(prefijo: string): string {
  secuencia += 1;
  return `${prefijo}-${Date.now().toString(36)}-${secuencia}`;
}

export function grupoVacio(logica: Logica = "AND"): GrupoCriterios {
  return { id: nuevoId("g"), logica, criterios: [], grupos: [] };
}

export function definicionVacia(): DefinicionCohorte {
  return { proyectos: [], raiz: grupoVacio("AND") };
}

function buscarLectura(
  caso: CasoPipeline,
  biomarcador: string,
): LecturaPipeline | undefined {
  return caso.biomarcadores.find((b) => b.nombre_biomarcador === biomarcador);
}

export function evaluarCriterio(caso: CasoPipeline, c: Criterio): boolean {
  const lectura = buscarLectura(caso, c.biomarcador);
  if (!lectura) return false;

  switch (c.kind) {
    case "presente":
      return true;
    case "nivel":
      return lectura.nivel_biomarcador === c.nivel;
    case "valor": {
      const v = lectura.valor_biomarcador;
      switch (c.operador) {
        case "gt":
          return v > c.valor;
        case "gte":
          return v >= c.valor;
        case "lt":
          return v < c.valor;
        case "lte":
          return v <= c.valor;
        case "eq":
          return v === c.valor;
        case "between":
          return v >= c.valor && v <= (c.valorMax ?? c.valor);
      }
    }
  }
}

/**
 * Un grupo sin hijos es neutro: no filtra nada. Así un árbol recién creado
 * devuelve toda la población en vez de una cohorte vacía sin explicación.
 */
export function grupoEstaVacio(g: GrupoCriterios): boolean {
  return g.criterios.length === 0 && g.grupos.every(grupoEstaVacio);
}

export function evaluarGrupo(caso: CasoPipeline, g: GrupoCriterios): boolean {
  if (grupoEstaVacio(g)) return true;

  const resultados: boolean[] = [
    ...g.criterios.map((c) => evaluarCriterio(caso, c)),
    ...g.grupos.filter((h) => !grupoEstaVacio(h)).map((h) => evaluarGrupo(caso, h)),
  ];

  return g.logica === "AND" ? resultados.every(Boolean) : resultados.some(Boolean);
}

export function evaluarDefinicion(
  caso: CasoPipeline,
  def: DefinicionCohorte,
): boolean {
  if (def.proyectos.length > 0 && !def.proyectos.includes(caso.project_id)) {
    return false;
  }
  return evaluarGrupo(caso, def.raiz);
}

export function filtrarCasos(
  casos: readonly CasoPipeline[],
  def: DefinicionCohorte,
): CasoPipeline[] {
  return casos.filter((c) => evaluarDefinicion(c, def));
}
