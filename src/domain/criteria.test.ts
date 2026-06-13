import { describe, expect, it } from "vitest";
import {
  actualizarGrupo,
  claveDefinicion,
  contarCriterios,
  describirGrupo,
  eliminarGrupo,
  evaluarCriterio,
  evaluarDefinicion,
  evaluarGrupo,
  filtrarCasos,
  grupoEstaVacio,
  validarGrupo,
} from "./criteria";
import type { CasoPipeline, Criterio, DefinicionCohorte, GrupoCriterios } from "./types";

// Casos mínimos con la forma exacta de la salida del pipeline.
const caso = (
  id: string,
  project_id: string,
  lecturas: Array<[string, number, "bajo" | "normal" | "alto"]>,
): CasoPipeline => ({
  case_id: id,
  submitter_id: id,
  project_id,
  biomarcadores: lecturas.map(([n, v, l]) => ({
    nombre_biomarcador: n,
    valor_biomarcador: v,
    nivel_biomarcador: l,
  })),
  report: "",
  context_used: "",
});

const A = caso("a", "TCGA-BRCA", [["Glucosa", 180, "alto"], ["Proteína C reactiva", 5.2, "alto"]]);
const B = caso("b", "TCGA-BRCA", [["Glucosa", 85, "normal"], ["Colesterol malo LDL", 190, "alto"]]);
const C = caso("c", "TCGA-LUAD", [["Glucosa", 60, "bajo"], ["Albumina", 3.0, "bajo"]]);
const CASOS = [A, B, C];

const nivel = (b: string, n: "bajo" | "normal" | "alto"): Criterio => ({
  kind: "nivel", id: `n-${b}-${n}`, biomarcador: b, nivel: n,
});
const valor = (b: string, operador: Extract<Criterio, { kind: "valor" }>["operador"], v: number, max?: number): Criterio => ({
  kind: "valor", id: `v-${b}-${operador}`, biomarcador: b, operador, valor: v, valorMax: max,
});
const grupo = (logica: "AND" | "OR", criterios: Criterio[] = [], grupos: GrupoCriterios[] = [], id = "g"): GrupoCriterios => ({
  id, logica, criterios, grupos,
});

describe("evaluarCriterio", () => {
  it("compara nivel exacto", () => {
    expect(evaluarCriterio(A, nivel("Glucosa", "alto"))).toBe(true);
    expect(evaluarCriterio(B, nivel("Glucosa", "alto"))).toBe(false);
  });

  it("devuelve false si el biomarcador no fue medido en el caso", () => {
    expect(evaluarCriterio(A, nivel("Albumina", "bajo"))).toBe(false);
    expect(evaluarCriterio(A, { kind: "presente", id: "p", biomarcador: "Albumina" })).toBe(false);
    expect(evaluarCriterio(C, { kind: "presente", id: "p", biomarcador: "Albumina" })).toBe(true);
  });

  it.each([
    ["gt", 100, true], ["gt", 180, false],
    ["gte", 180, true], ["lt", 200, true], ["lt", 180, false],
    ["lte", 180, true], ["eq", 180, true], ["eq", 181, false],
  ] as const)("operador %s %d → %s", (op, v, esperado) => {
    expect(evaluarCriterio(A, valor("Glucosa", op, v))).toBe(esperado);
  });

  it("between es inclusivo en ambos extremos", () => {
    expect(evaluarCriterio(A, valor("Glucosa", "between", 180, 200))).toBe(true);
    expect(evaluarCriterio(A, valor("Glucosa", "between", 100, 180))).toBe(true);
    expect(evaluarCriterio(A, valor("Glucosa", "between", 181, 200))).toBe(false);
  });
});

describe("evaluarGrupo", () => {
  it("un grupo vacío acepta todo (no filtra)", () => {
    expect(grupoEstaVacio(grupo("AND"))).toBe(true);
    expect(evaluarGrupo(A, grupo("AND"))).toBe(true);
    expect(evaluarGrupo(A, grupo("OR"))).toBe(true);
  });

  it("AND exige todos los criterios", () => {
    const g = grupo("AND", [nivel("Glucosa", "alto"), nivel("Proteína C reactiva", "alto")]);
    expect(evaluarGrupo(A, g)).toBe(true);
    expect(evaluarGrupo(B, g)).toBe(false);
  });

  it("OR acepta con uno", () => {
    const g = grupo("OR", [nivel("Glucosa", "alto"), nivel("Colesterol malo LDL", "alto")]);
    expect(filtrarCasos(CASOS, { proyectos: [], raiz: g }).map((c) => c.case_id)).toEqual(["a", "b"]);
  });

  it("anida grupos: AND(glucosa normal, OR(LDL alto, albúmina baja))", () => {
    const g = grupo("AND", [nivel("Glucosa", "normal")], [
      grupo("OR", [nivel("Colesterol malo LDL", "alto"), nivel("Albumina", "bajo")], [], "h"),
    ]);
    expect(filtrarCasos(CASOS, { proyectos: [], raiz: g }).map((c) => c.case_id)).toEqual(["b"]);
  });

  it("los subgrupos vacíos no afectan al resultado del padre", () => {
    const g = grupo("AND", [nivel("Glucosa", "alto")], [grupo("OR", [], [], "vacio")]);
    expect(evaluarGrupo(A, g)).toBe(true);
    const gOr = grupo("OR", [nivel("Glucosa", "bajo")], [grupo("AND", [], [], "vacio")]);
    expect(evaluarGrupo(A, gOr)).toBe(false);
  });

  it("la definición restringe por proyecto GDC antes de evaluar criterios", () => {
    const def: DefinicionCohorte = { proyectos: ["TCGA-LUAD"], raiz: grupo("AND") };
    expect(CASOS.filter((c) => evaluarDefinicion(c, def)).map((c) => c.case_id)).toEqual(["c"]);
  });
});

describe("claveDefinicion", () => {
  it("es independiente de ids y del orden de criterios/proyectos", () => {
    const d1: DefinicionCohorte = {
      proyectos: ["TCGA-BRCA", "TCGA-LUAD"],
      raiz: grupo("AND", [nivel("Glucosa", "alto"), nivel("Albumina", "bajo")], [], "x"),
    };
    const d2: DefinicionCohorte = {
      proyectos: ["TCGA-LUAD", "TCGA-BRCA"],
      raiz: grupo("AND", [
        { ...nivel("Albumina", "bajo"), id: "otro" },
        { ...nivel("Glucosa", "alto"), id: "otro2" },
      ], [grupo("OR", [], [], "vacio")], "y"),
    };
    expect(claveDefinicion(d1)).toBe(claveDefinicion(d2));
  });

  it("distingue AND de OR y operadores distintos", () => {
    const base = [valor("Glucosa", "gt", 100)];
    expect(claveDefinicion({ proyectos: [], raiz: grupo("AND", base) }))
      .not.toBe(claveDefinicion({ proyectos: [], raiz: grupo("OR", base) }));
    expect(claveDefinicion({ proyectos: [], raiz: grupo("AND", [valor("Glucosa", "gte", 100)]) }))
      .not.toBe(claveDefinicion({ proyectos: [], raiz: grupo("AND", base) }));
  });
});

describe("validarGrupo", () => {
  const catalogo = new Set(["Glucosa"]);

  it("marca biomarcadores fuera del catálogo", () => {
    const errores = validarGrupo(grupo("AND", [nivel("Ferritina", "alto")]), catalogo);
    expect(errores).toHaveLength(1);
    expect(errores[0]?.criterioId).toBe("n-Ferritina-alto");
  });

  it("exige cota superior coherente en between", () => {
    expect(validarGrupo(grupo("AND", [valor("Glucosa", "between", 100)]), catalogo)).toHaveLength(1);
    expect(validarGrupo(grupo("AND", [valor("Glucosa", "between", 100, 50)]), catalogo)).toHaveLength(1);
    expect(validarGrupo(grupo("AND", [valor("Glucosa", "between", 50, 100)]), catalogo)).toHaveLength(0);
  });

  it("valida recursivamente", () => {
    const g = grupo("AND", [], [grupo("OR", [valor("Glucosa", "gt", Number.NaN)], [], "h")]);
    expect(validarGrupo(g, catalogo)).toHaveLength(1);
  });
});

describe("edición inmutable del árbol", () => {
  const raiz = grupo("AND", [nivel("Glucosa", "alto")], [grupo("OR", [], [grupo("AND", [], [], "nieto")], "hijo")]);

  it("actualizarGrupo modifica solo el nodo indicado y no muta el original", () => {
    const nuevo = actualizarGrupo(raiz, "nieto", (g) => ({ ...g, criterios: [nivel("Albumina", "bajo")] }));
    expect(contarCriterios(nuevo)).toBe(2);
    expect(contarCriterios(raiz)).toBe(1);
    expect(nuevo).not.toBe(raiz);
    expect(nuevo.grupos[0]?.grupos[0]?.criterios).toHaveLength(1);
  });

  it("eliminarGrupo quita un subárbol", () => {
    const nuevo = eliminarGrupo(raiz, "hijo");
    expect(nuevo.grupos).toHaveLength(0);
    expect(raiz.grupos).toHaveLength(1);
  });
});

describe("describirGrupo", () => {
  it("produce una frase legible con paréntesis para subgrupos", () => {
    const g = grupo("AND", [nivel("Glucosa", "alto")], [
      grupo("OR", [valor("Colesterol malo LDL", "gt", 160), valor("Triglicéridos", "between", 150, 200)], [], "h"),
    ]);
    expect(describirGrupo(g)).toBe(
      "Glucosa alto y (Colesterol malo LDL > 160 o Triglicéridos entre 150 y 200)",
    );
  });
});
