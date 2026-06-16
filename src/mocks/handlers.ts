import { HttpResponse, http } from "msw";
import { GRAPHQL_URL } from "@/api/graphql/client";
import type { ContextoGraphQL } from "@/api/graphql/resolvers";
import { crearYoga } from "@/api/graphql/yoga";
import { GDC_BASE_URL } from "@/api/rest/gdc";
import type { CasoPipeline } from "@/domain/types";
import catalogoJson from "@/fixtures/biomarker_catalog.json";
import casosJson from "@/fixtures/pipeline_output.json";
import gdcCasosJson from "@/fixtures/gdc_cases.json";

/**
 * Handlers de MSW para el modo sin red. Interceptan en el navegador tanto
 * el GDC (REST) como nuestro endpoint GraphQL, ejecutando el MISMO esquema y
 * resolvers que el servidor Yoga, contra los fixtures.
 */

const contexto: ContextoGraphQL = {
  catalogo: catalogoJson,
  casos: casosJson as CasoPipeline[],
};
const yoga = crearYoga(contexto, { endpoint: new URL(GRAPHQL_URL).pathname });

interface GdcCaseFixture {
  case_id: string;
  project: { project_id: string; name: string };
  primary_site: string;
  disease_type: string;
  [k: string]: unknown;
}
const gdcCasos = gdcCasosJson as GdcCaseFixture[];

/** Simula latencia razonable para que los estados de carga sean visibles. */
const latencia = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface FiltroIn {
  op: string;
  content: { field: string; value: string[] };
}

export const handlers = [
  // MSW reenvía la Request tal cual a Yoga: misma validación y mismos errores que el servidor.
  http.post(GRAPHQL_URL, async ({ request }) => {
    await latencia(180);
    return yoga.fetch(request);
  }),

  http.post(`${GDC_BASE_URL}/cases`, async ({ request }) => {
    const body = (await request.json()) as { filters?: FiltroIn; size?: number };
    await latencia(320);
    const ids = new Set(body.filters?.content.value ?? []);
    const hits = gdcCasos.filter((c) => ids.has(c.case_id)).slice(0, body.size ?? 10);
    return HttpResponse.json({
      data: { hits, pagination: { total: hits.length, count: hits.length } },
      warnings: {},
    });
  }),

  http.post(`${GDC_BASE_URL}/projects`, async ({ request }) => {
    const body = (await request.json()) as { filters?: FiltroIn };
    await latencia(200);
    const ids = new Set(body.filters?.content.value ?? []);
    const porProyecto = new Map<string, { project_id: string; name: string; primary_site: Set<string>; disease_type: Set<string>; n: number }>();
    for (const c of gdcCasos) {
      if (!ids.has(c.project.project_id)) continue;
      const p = porProyecto.get(c.project.project_id) ?? {
        project_id: c.project.project_id,
        name: c.project.name,
        primary_site: new Set<string>(),
        disease_type: new Set<string>(),
        n: 0,
      };
      p.primary_site.add(c.primary_site);
      p.disease_type.add(c.disease_type);
      p.n += 1;
      porProyecto.set(c.project.project_id, p);
    }
    const hits = [...porProyecto.values()].map((p) => ({
      project_id: p.project_id,
      name: p.name,
      primary_site: [...p.primary_site],
      disease_type: [...p.disease_type],
      summary: { case_count: p.n },
    }));
    return HttpResponse.json({ data: { hits, pagination: { total: hits.length, count: hits.length } } });
  }),
];
