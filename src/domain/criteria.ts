import type {
  CasoPipeline,
  Criterio,
  DefinicionCohorte,
  GrupoCriterios,
  LecturaPipeline,
  Logica,
  OperadorNumerico,
} from "./types";

/**
 * Módulo puro de evaluación de criterios. No conoce React, red ni
 * almacenamiento: recibe casos y una definición, devuelve casos.
 * Lo usan tanto el servidor GraphQL (resolvers) como los handlers de MSW,
 * por eso vive en el dominio y no en la capa de API.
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

/* ---------- Normalización y claves de caché ---------- */

/**
 * Forma canónica sin ids ni orden accidental. Dos definiciones equivalentes
 * producen la misma cadena, así TanStack Query comparte la caché entre ellas
 * (p. ej. una cohorte guardada y el borrador idéntico).
 */
export function normalizarGrupo(g: GrupoCriterios): unknown {
  const criterios = g.criterios
    .map((c) => {
      switch (c.kind) {
        case "nivel":
          return { k: "n", b: c.biomarcador, v: c.nivel };
        case "presente":
          return { k: "p", b: c.biomarcador };
        case "valor":
          return {
            k: "v",
            b: c.biomarcador,
            o: c.operador,
            v: c.valor,
            ...(c.operador === "between" ? { m: c.valorMax ?? c.valor } : {}),
          };
      }
    })
    .map((o) => JSON.stringify(o))
    .sort();

  const grupos = g.grupos
    .filter((h) => !grupoEstaVacio(h))
    .map(normalizarGrupo)
    .map((o) => JSON.stringify(o))
    .sort();

  return { l: g.logica, c: criterios, g: grupos };
}

export function claveDefinicion(def: DefinicionCohorte): string {
  return JSON.stringify({
    p: [...def.proyectos].sort(),
    r: normalizarGrupo(def.raiz),
  });
}

/* ---------- Validación ---------- */

export interface ErrorValidacion {
  criterioId: string;
  mensaje: string;
}

export function validarGrupo(
  g: GrupoCriterios,
  catalogo: ReadonlySet<string>,
): ErrorValidacion[] {
  const errores: ErrorValidacion[] = [];
  for (const c of g.criterios) {
    if (!catalogo.has(c.biomarcador)) {
      errores.push({
        criterioId: c.id,
        mensaje: `"${c.biomarcador}" no está en el catálogo del pipeline.`,
      });
    }
    if (c.kind === "valor") {
      if (!Number.isFinite(c.valor)) {
        errores.push({ criterioId: c.id, mensaje: "El valor debe ser numérico." });
      }
      if (c.operador === "between") {
        if (c.valorMax === undefined || !Number.isFinite(c.valorMax)) {
          errores.push({ criterioId: c.id, mensaje: "Falta la cota superior." });
        } else if (c.valorMax < c.valor) {
          errores.push({
            criterioId: c.id,
            mensaje: "La cota superior debe ser mayor o igual a la inferior.",
          });
        }
      }
    }
  }
  for (const h of g.grupos) errores.push(...validarGrupo(h, catalogo));
  return errores;
}

/* ---------- Descripción legible ---------- */

const SIMBOLO_OPERADOR: Record<OperadorNumerico, string> = {
  gt: ">",
  gte: "≥",
  lt: "<",
  lte: "≤",
  eq: "=",
  between: "entre",
};

export function describirCriterio(c: Criterio): string {
  switch (c.kind) {
    case "presente":
      return `${c.biomarcador} medido`;
    case "nivel":
      return `${c.biomarcador} ${c.nivel}`;
    case "valor":
      if (c.operador === "between") {
        return `${c.biomarcador} entre ${c.valor} y ${c.valorMax ?? c.valor}`;
      }
      return `${c.biomarcador} ${SIMBOLO_OPERADOR[c.operador]} ${c.valor}`;
  }
}

export function describirGrupo(g: GrupoCriterios): string {
  if (grupoEstaVacio(g)) return "sin criterios";
  const partes = [
    ...g.criterios.map(describirCriterio),
    ...g.grupos.filter((h) => !grupoEstaVacio(h)).map((h) => `(${describirGrupo(h)})`),
  ];
  return partes.join(g.logica === "AND" ? " y " : " o ");
}

/* ---------- Edición inmutable del árbol ---------- */

type Transformacion = (g: GrupoCriterios) => GrupoCriterios;

/** Aplica `fn` al grupo con `grupoId`, devolviendo un árbol nuevo. */
export function actualizarGrupo(
  raiz: GrupoCriterios,
  grupoId: string,
  fn: Transformacion,
): GrupoCriterios {
  if (raiz.id === grupoId) return fn(raiz);
  return {
    ...raiz,
    grupos: raiz.grupos.map((h) => actualizarGrupo(h, grupoId, fn)),
  };
}

export function eliminarGrupo(raiz: GrupoCriterios, grupoId: string): GrupoCriterios {
  return {
    ...raiz,
    grupos: raiz.grupos
      .filter((h) => h.id !== grupoId)
      .map((h) => eliminarGrupo(h, grupoId)),
  };
}

export function contarCriterios(g: GrupoCriterios): number {
  return g.criterios.length + g.grupos.reduce((acc, h) => acc + contarCriterios(h), 0);
}

/** FNV-1a de 32 bits, en base 36: id corto y estable para mostrar/comparar. */
export function hashCadena(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36).padStart(7, "0");
}
