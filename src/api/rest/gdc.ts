import { z } from "zod";
import { solicitar } from "@/api/transporte";

/**
 * Cliente REST para el GDC (api.gdc.cancer.gov). Datos abiertos, sin auth.
 * Validamos cada respuesta con zod: es un servicio de terceros y su forma
 * puede cambiar sin avisarnos; preferimos un error claro a un `undefined`
 * que aparezca tres componentes más abajo.
 */

export const GDC_BASE_URL: string = import.meta.env.VITE_GDC_URL ?? "https://api.gdc.cancer.gov";

const DiagnosisSchema = z.object({
  primary_diagnosis: z.string().nullish(),
  age_at_diagnosis: z.number().nullish(),
  tumor_stage: z.string().nullish(),
});

export const GdcCaseSchema = z.object({
  case_id: z.string(),
  submitter_id: z.string(),
  primary_site: z.string().nullish(),
  disease_type: z.string().nullish(),
  project: z.object({ project_id: z.string(), name: z.string().nullish() }).nullish(),
  demographic: z
    .object({
      gender: z.string().nullish(),
      vital_status: z.string().nullish(),
      race: z.string().nullish(),
    })
    .nullish(),
  diagnoses: z.array(DiagnosisSchema).nullish(),
});
export type GdcCase = z.infer<typeof GdcCaseSchema>;

const CasesResponseSchema = z.object({
  data: z.object({
    hits: z.array(GdcCaseSchema),
    pagination: z.object({ total: z.number(), count: z.number() }).partial(),
  }),
});

export const GdcProjectSchema = z.object({
  project_id: z.string(),
  name: z.string().nullish(),
  primary_site: z.array(z.string()).nullish(),
  disease_type: z.array(z.string()).nullish(),
  summary: z.object({ case_count: z.number().nullish() }).nullish(),
});
export type GdcProject = z.infer<typeof GdcProjectSchema>;

const ProjectsResponseSchema = z.object({
  data: z.object({ hits: z.array(GdcProjectSchema) }),
});

export class GdcError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly causa?: unknown,
  ) {
    super(message);
    this.name = "GdcError";
  }
}

const CAMPOS_CASO = [
  "case_id",
  "submitter_id",
  "primary_site",
  "disease_type",
  "project.project_id",
  "project.name",
  "demographic.gender",
  "demographic.vital_status",
  "demographic.race",
  "diagnoses.primary_diagnosis",
  "diagnoses.age_at_diagnosis",
  "diagnoses.tumor_stage",
].join(",");

async function postGdc<T>(ruta: string, body: unknown, schema: z.ZodType<T>, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await solicitar(`${GDC_BASE_URL}${ruta}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new GdcError("No se pudo contactar al GDC. Revisá la conexión.", null, e);
  }
  if (!res.ok) {
    throw new GdcError(`El GDC respondió ${res.status} en ${ruta}.`, res.status);
  }
  let json: unknown;
  try {
    json = await res.json();
  } catch (e) {
    throw new GdcError("El GDC devolvió un cuerpo que no es JSON.", res.status, e);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new GdcError("La respuesta del GDC no tiene la forma esperada.", res.status, parsed.error);
  }
  return parsed.data;
}

/** El GDC acepta hasta ~10k ids por filtro `in`; partimos en lotes por prudencia. */
const LOTE = 500;

export async function obtenerCasosPorId(caseIds: readonly string[], signal?: AbortSignal): Promise<GdcCase[]> {
  if (caseIds.length === 0) return [];
  const lotes: string[][] = [];
  for (let i = 0; i < caseIds.length; i += LOTE) lotes.push(caseIds.slice(i, i + LOTE));

  const resultados = await Promise.all(
    lotes.map((ids) =>
      postGdc(
        "/cases",
        {
          filters: { op: "in", content: { field: "cases.case_id", value: ids } },
          fields: CAMPOS_CASO,
          size: ids.length,
          format: "JSON",
        },
        CasesResponseSchema,
        signal,
      ),
    ),
  );
  return resultados.flatMap((r) => r.data.hits);
}

export async function obtenerProyectos(projectIds: readonly string[], signal?: AbortSignal): Promise<GdcProject[]> {
  if (projectIds.length === 0) return [];
  const r = await postGdc(
    "/projects",
    {
      filters: { op: "in", content: { field: "projects.project_id", value: projectIds } },
      fields: "project_id,name,primary_site,disease_type,summary.case_count",
      size: projectIds.length,
      format: "JSON",
    },
    ProjectsResponseSchema,
    signal,
  );
  return r.data.hits;
}
