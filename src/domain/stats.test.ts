import { describe, expect, it } from "vitest";
import {
  clasificarNivel,
  contarIcd10,
  cuantil,
  desvioMuestral,
  media,
  mediana,
  resumirBiomarcador,
  solapamiento,
} from "./stats";
import type { BiomarkerDefinition, CasoPipeline } from "./types";

const GLUCOSA: BiomarkerDefinition = {
  nombre_biomarcador: "Glucosa",
  unidad: "mg/dL",
  rango: { min: 70, max: 100 },
  biomarcadores_relacionados: [],
  descripcion: "",
  interpretacion: {
    bajo: { condicion: "Hipoglucemia", icd10: "E16.2", mensaje: "" },
    alto: { condicion: "Diabetes tipo 2", icd10: "E11.9", mensaje: "" },
  },
};
const LACTATO: BiomarkerDefinition = {
  ...GLUCOSA,
  nombre_biomarcador: "Lactato",
  unidad: "mmol/L",
  rango: { min: 0.5, max: 2.2 },
  interpretacion: {
    bajo: { condicion: null, icd10: null, mensaje: "" },
    alto: { condicion: "Diabetes tipo 2", icd10: "E11.9", mensaje: "" },
  },
};

const caso = (id: string, lecturas: Array<[string, number, "bajo" | "normal" | "alto"]>): CasoPipeline => ({
  case_id: id, submitter_id: id, project_id: "TCGA-BRCA", report: "", context_used: "",
  biomarcadores: lecturas.map(([n, v, l]) => ({ nombre_biomarcador: n, valor_biomarcador: v, nivel_biomarcador: l })),
});

describe("estadísticos básicos", () => {
  it("media, mediana y desvío muestral", () => {
    expect(media([2, 4, 6])).toBe(4);
    expect(mediana([5, 1, 3])).toBe(3);
    expect(mediana([1, 2, 3, 4])).toBe(2.5);
    expect(desvioMuestral([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(2.138, 3);
  });

  it("con muestras vacías o insuficientes devuelve null, nunca NaN", () => {
    expect(media([])).toBeNull();
    expect(mediana([])).toBeNull();
    expect(desvioMuestral([3])).toBeNull();
    expect(cuantil([], 0.5)).toBeNull();
  });

  it("cuantil usa interpolación lineal (R-7) y coincide con numpy", () => {
    // np.percentile([1, 2, 3, 4, 5], 25) == 2.0 ; ([1, 2, 3, 4], 25) == 1.75
    expect(cuantil([1, 2, 3, 4, 5], 0.25)).toBe(2);
    expect(cuantil([4, 1, 3, 2], 0.25)).toBe(1.75);
    expect(cuantil([4, 1, 3, 2], 1)).toBe(4);
    expect(() => cuantil([1], 1.5)).toThrow(RangeError);
  });

  it("clasificarNivel replica la regla del formulario del pipeline", () => {
    expect(clasificarNivel(69.9, GLUCOSA.rango)).toBe("bajo");
    expect(clasificarNivel(70, GLUCOSA.rango)).toBe("normal");
    expect(clasificarNivel(100, GLUCOSA.rango)).toBe("normal");
    expect(clasificarNivel(100.1, GLUCOSA.rango)).toBe("alto");
  });
});

describe("resumirBiomarcador", () => {
  const casos = [
    caso("a", [["Glucosa", 180, "alto"]]),
    caso("b", [["Glucosa", 85, "normal"]]),
    caso("c", [["Glucosa", 60, "bajo"], ["Lactato", 3, "alto"]]),
    caso("d", [["Lactato", 1, "normal"]]),
  ];

  it("solo cuenta los casos donde el biomarcador fue medido", () => {
    const r = resumirBiomarcador(casos, GLUCOSA);
    expect(r.n).toBe(3);
    expect(r.min).toBe(60);
    expect(r.max).toBe(180);
    expect(r.mediana).toBe(85);
    expect(r.pctBajo).toBeCloseTo(33.33, 1);
    expect(r.pctNormal).toBeCloseTo(33.33, 1);
    expect(r.pctAlto).toBeCloseTo(33.33, 1);
    expect(r.rangoRef).toEqual({ min: 70, max: 100 });
  });

  it("un biomarcador sin lecturas da n=0 y porcentajes 0", () => {
    const r = resumirBiomarcador([caso("z", [])], GLUCOSA);
    expect(r.n).toBe(0);
    expect(r.media).toBeNull();
    expect(r.pctAlto).toBe(0);
  });
});

describe("contarIcd10", () => {
  it("agrega por código y cuenta cada caso una sola vez", () => {
    const casos = [
      caso("a", [["Glucosa", 180, "alto"], ["Lactato", 3, "alto"]]), // E11.9 dos veces → 1 caso
      caso("b", [["Glucosa", 60, "bajo"]]),                            // E16.2
      caso("c", [["Glucosa", 85, "normal"], ["Lactato", 0.1, "bajo"]]), // normal + bajo sin código
    ];
    expect(contarIcd10(casos, [GLUCOSA, LACTATO])).toEqual([
      { codigo: "E11.9", condicion: "Diabetes tipo 2", n: 1 },
      { codigo: "E16.2", condicion: "Hipoglucemia", n: 1 },
    ]);
  });
});

describe("solapamiento (Jaccard)", () => {
  it("calcula |A∩B| / |A∪B|", () => {
    expect(solapamiento(new Set(["a", "b"]), new Set(["b", "c"]))).toBeCloseTo(1 / 3);
    expect(solapamiento(new Set(["a"]), new Set(["a"]))).toBe(1);
    expect(solapamiento(new Set(), new Set())).toBe(0);
  });
});
