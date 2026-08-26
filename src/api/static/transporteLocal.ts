import { GRAPHQL_URL } from "@/api/graphql/client";
import type { ContextoGraphQL } from "@/api/graphql/resolvers";
import { crearYoga } from "@/api/graphql/yoga";
import { GDC_BASE_URL } from "@/api/rest/gdc";
import { instalarTransporte } from "@/api/transporte";
import type { CasoPipeline } from "@/domain/types";
import catalogoJson from "@/fixtures/biomarker_catalog.json";
import casosJson from "@/fixtures/pipeline_output.json";
import gdcCasosJson from "@/fixtures/gdc_cases.json";

/**
 * Transporte para la build estática (GitHub Pages): resuelve las mismas
 * peticiones que MSW pero dentro de la propia pestaña, sin service worker y
 * sin salir a la red. GraphQL corre en el MISMO Yoga que el servidor real y
 * el GDC se responde desde los fixtures.
 */

const contexto: ContextoGraphQL = {
  catalogo: catalogoJson,
  casos: casosJson as CasoPipeline[],
};

/** Resuelve una URL posiblemente relativa contra el origen de la página. */
function absoluta(url: string): URL {
  return new URL(url, globalThis.location.href);
}

const urlGraphql = absoluta(GRAPHQL_URL);
const urlCasos = absoluta(`${GDC_BASE_URL}/cases`);
const urlProyectos = absoluta(`${GDC_BASE_URL}/projects`);

const yoga = crearYoga(contexto, { endpoint: urlGraphql.pathname });

interface GdcCaseFixture {
  case_id: string;
  project: { project_id: string; name: string };
  primary_site: string;
  disease_type: string;
  [k: string]: unknown;
}
const gdcCasos = gdcCasosJson as GdcCaseFixture[];

/** Misma latencia simulada que en MSW: los estados de carga siguen siendo reales. */
const latencia = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface FiltroIn {
  op: string;
  content: { field: string; value: string[] };
}

function casosPorId(ids: ReadonlySet<string>, size: number): GdcCaseFixture[] {
  return gdcCasos.filter((c) => ids.has(c.case_id)).slice(0, size);
}

function proyectosPorId(ids: ReadonlySet<string>) {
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
  return [...porProyecto.values()].map((p) => ({
    project_id: p.project_id,
    name: p.name,
    primary_site: [...p.primary_site],
    disease_type: [...p.disease_type],
    summary: { case_count: p.n },
  }));
}

function json(cuerpo: unknown): Response {
  return new Response(JSON.stringify(cuerpo), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export function instalarTransporteLocal(): void {
  instalarTransporte(async (input, init) => {
    const peticion = input instanceof Request ? input : new Request(input, init);
    const url = new URL(peticion.url);

    if (url.pathname === urlGraphql.pathname) {
      await latencia(180);
      // Yoga recibe la Request tal cual: misma validación y mismos errores.
      return yoga.fetch(peticion);
    }

    if (url.pathname === urlCasos.pathname) {
      const body = (await peticion.json()) as { filters?: FiltroIn; size?: number };
      await latencia(320);
      const hits = casosPorId(new Set(body.filters?.content.value ?? []), body.size ?? 10);
      return json({ data: { hits, pagination: { total: hits.length, count: hits.length } }, warnings: {} });
    }

    if (url.pathname === urlProyectos.pathname) {
      const body = (await peticion.json()) as { filters?: FiltroIn };
      await latencia(200);
      const hits = proyectosPorId(new Set(body.filters?.content.value ?? []));
      return json({ data: { hits, pagination: { total: hits.length, count: hits.length } } });
    }

    return new Response(`Sin handler estático para ${url.pathname}`, { status: 404 });
  });
}
