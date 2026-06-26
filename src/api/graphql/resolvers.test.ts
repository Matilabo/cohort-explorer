import { describe, expect, it } from "vitest";
import type { ContextoGraphQL } from "./resolvers";
import { crearYoga } from "./yoga";
import { QUERY_CATALOGO, QUERY_COHORTE_RESUMEN, definicionAInput, type CohorteResumenData } from "./queries";
import type { CasoPipeline, DefinicionCohorte } from "@/domain/types";
import catalogoJson from "@/fixtures/biomarker_catalog.json";
import casosJson from "@/fixtures/pipeline_output.json";

/**
 * Integración del esquema SDL con los resolvers, ejecutada contra los
 * fixtures reales. Si alguien cambia el SDL y rompe una query del cliente,
 * este test lo detecta antes que el navegador.
 */

const contexto: ContextoGraphQL = {
  catalogo: catalogoJson,
  casos: casosJson as CasoPipeline[],
};
const yoga = crearYoga(contexto);

/** Ejecuta por la misma ruta HTTP que usa el cliente, sin abrir un puerto. */
async function ejecutar<T>(query: string, variables?: Record<string, unknown>) {
  const res = await yoga.fetch("http://mock/graphql", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  return (await res.json()) as { data?: T | null; errors?: ReadonlyArray<{ message: string }> };
}

describe("esquema GraphQL + resolvers", () => {
  it("el catálogo expone los 10 biomarcadores del pipeline con sus relaciones resueltas", async () => {
    const r = await ejecutar<{ biomarcadores: Array<{ nombre: string; relacionados: Array<{ nombre: string }> }> }>(QUERY_CATALOGO);
    expect(r.errors).toBeUndefined();
    expect(r.data?.biomarcadores).toHaveLength(10);
    const hdl = r.data?.biomarcadores.find((b) => b.nombre === "Colesterol bueno HDL");
    expect(hdl?.relacionados.map((x) => x.nombre)).toEqual(["Colesterol total", "Colesterol malo LDL", "Triglicéridos"]);
  });

  it("una definición vacía devuelve toda la población", async () => {
    const def: DefinicionCohorte = { proyectos: [], raiz: { id: "r", logica: "AND", criterios: [], grupos: [] } };
    const r = await ejecutar<CohorteResumenData>(QUERY_COHORTE_RESUMEN, { definicion: definicionAInput(def), muestra: 5 });
    expect(r.errors).toBeUndefined();
    expect(r.data?.cohorte.total).toBe(contexto.casos.length);
    expect(r.data?.cohorte.casos).toHaveLength(5);
    expect(r.data?.cohorte.resumen).toHaveLength(10);
  });

  it("el resumen coincide con la evaluación local de los criterios", async () => {
    const def: DefinicionCohorte = {
      proyectos: ["TCGA-LUAD"],
      raiz: {
        id: "r",
        logica: "AND",
        criterios: [{ kind: "nivel", id: "c1", biomarcador: "Proteína C reactiva", nivel: "alto" }],
        grupos: [
          {
            id: "h",
            logica: "OR",
            criterios: [
              { kind: "nivel", id: "c2", biomarcador: "Albumina", nivel: "bajo" },
              { kind: "valor", id: "c3", biomarcador: "Lactato", operador: "gt", valor: 2 },
            ],
            grupos: [],
          },
        ],
      },
    };
    const esperado = contexto.casos.filter((c) => {
      if (c.project_id !== "TCGA-LUAD") return false;
      const pcr = c.biomarcadores.find((b) => b.nombre_biomarcador === "Proteína C reactiva");
      const alb = c.biomarcadores.find((b) => b.nombre_biomarcador === "Albumina");
      const lac = c.biomarcadores.find((b) => b.nombre_biomarcador === "Lactato");
      return pcr?.nivel_biomarcador === "alto" && (alb?.nivel_biomarcador === "bajo" || (lac !== undefined && lac.valor_biomarcador > 2));
    });
    const r = await ejecutar<CohorteResumenData>(QUERY_COHORTE_RESUMEN, { definicion: definicionAInput(def), muestra: 1 });
    expect(r.errors).toBeUndefined();
    expect(r.data?.cohorte.total).toBe(esperado.length);
    expect(new Set(r.data?.cohorte.caseIds)).toEqual(new Set(esperado.map((c) => c.case_id)));
    expect(r.data?.cohorte.porProyecto).toEqual([{ proyecto: "TCGA-LUAD", n: esperado.length }]);
  });

  it("rechaza un criterio ambiguo con BAD_USER_INPUT en vez de adivinar", async () => {
    const r = await ejecutar(QUERY_COHORTE_RESUMEN, {
      definicion: { proyectos: [], raiz: { logica: "AND", criterios: [{ biomarcador: "Glucosa", nivel: "ALTO", operador: "GT", valor: 1 }], grupos: [] } },
      muestra: 1,
    });
    expect(r.data).toBeNull();
    expect(r.errors?.[0]?.message).toMatch(/exactamente uno/);
  });

  it("rechaza biomarcadores fuera del catálogo", async () => {
    const r = await ejecutar(QUERY_COHORTE_RESUMEN, {
      definicion: { proyectos: [], raiz: { logica: "AND", criterios: [{ biomarcador: "Ferritina", presente: true }], grupos: [] } },
      muestra: 1,
    });
    expect(r.errors?.[0]?.message).toMatch(/desconocido/);
  });

  it("extrae los ICD-10 del texto del reporte", async () => {
    const caso = contexto.casos.find((c) => c.report.includes("E78.0"));
    expect(caso).toBeDefined();
    const r = await ejecutar<{ caso: { reporte: { icd10Detectados: string[] } } }>(
      `query($id: ID!) { caso(caseId: $id) { reporte { icd10Detectados } } }`,
      { id: caso?.case_id },
    );
    expect(r.data?.caso.reporte.icd10Detectados).toContain("E78.0");
  });
});
