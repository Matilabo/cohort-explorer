/**
 * Genera los fixtures sintéticos que permiten correr la app sin red:
 *   - src/fixtures/pipeline_output.json  → salida del pipeline BioRAG por caso
 *   - src/fixtures/gdc_cases.json        → respuesta con la forma de GET/POST /cases del GDC
 *
 * Es determinista (PRNG con semilla) para que el repo no cambie en cada corrida.
 * Los ids de caso son sintéticos: no corresponden a pacientes reales del TCGA.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import catalogo from "../src/fixtures/biomarker_catalog.json" with { type: "json" };
import type { BiomarkerDefinition, CasoPipeline, Nivel } from "../src/domain/types";
import { clasificarNivel } from "../src/domain/stats";

const SEMILLA = 20260821;
const TOTAL_CASOS = 320;

/** mulberry32: PRNG pequeño y determinista. */
function crearRng(semilla: number) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = crearRng(SEMILLA);

const elegir = <T>(xs: readonly T[]): T => {
  const x = xs[Math.floor(rng() * xs.length)];
  if (x === undefined) throw new Error("lista vacía");
  return x;
};
/** Normal aproximada (Box–Muller). */
const normal = (mu: number, sigma: number) => {
  const u = 1 - rng();
  const v = rng();
  return mu + sigma * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
const redondear = (x: number, d: number) => Number(x.toFixed(d));

/** UUID v4-like a partir del PRNG (solo para que parezca un case_id del GDC). */
function uuid(): string {
  const hex = () => Math.floor(rng() * 16).toString(16);
  const seg = (n: number) => Array.from({ length: n }, hex).join("");
  return `${seg(8)}-${seg(4)}-4${seg(3)}-${elegir(["8", "9", "a", "b"])}${seg(3)}-${seg(12)}`;
}

interface Proyecto {
  project_id: string;
  primary_site: string;
  disease_type: string;
  diagnosticos: string[];
  tss: string[];
  /** Sesgo clínico del proyecto: qué biomarcadores tienden a salir alterados. */
  sesgo: Partial<Record<string, { desplazamiento: number }>>;
}

const PROYECTOS: Proyecto[] = [
  {
    project_id: "TCGA-BRCA",
    primary_site: "Breast",
    disease_type: "Ductal and Lobular Neoplasms",
    diagnosticos: ["Infiltrating duct carcinoma, NOS", "Lobular carcinoma, NOS"],
    tss: ["A1", "A2", "A7", "A8", "AC"],
    sesgo: { "Colesterol malo LDL": { desplazamiento: 1.1 }, "Proteína C reactiva": { desplazamiento: 1.0 } },
  },
  {
    project_id: "TCGA-LUAD",
    primary_site: "Bronchus and lung",
    disease_type: "Adenomas and Adenocarcinomas",
    diagnosticos: ["Adenocarcinoma, NOS", "Papillary adenocarcinoma, NOS"],
    tss: ["05", "38", "44", "50", "55"],
    sesgo: { "Proteína C reactiva": { desplazamiento: 1.8 }, Lactato: { desplazamiento: 0.9 }, Albumina: { desplazamiento: -0.9 } },
  },
  {
    project_id: "TCGA-COAD",
    primary_site: "Colon",
    disease_type: "Adenomas and Adenocarcinomas",
    diagnosticos: ["Adenocarcinoma, NOS", "Mucinous adenocarcinoma"],
    tss: ["A6", "AA", "CM", "D5", "G4"],
    sesgo: { Albumina: { desplazamiento: -1.2 }, Alanina: { desplazamiento: 0.8 }, Glucosa: { desplazamiento: 0.6 } },
  },
  {
    project_id: "TCGA-PRAD",
    primary_site: "Prostate gland",
    disease_type: "Adenomas and Adenocarcinomas",
    diagnosticos: ["Adenocarcinoma, NOS"],
    tss: ["CH", "EJ", "G9", "HC", "KK"],
    sesgo: { Glucosa: { desplazamiento: 1.0 }, Triglicéridos: { desplazamiento: 1.0 }, "Colesterol bueno HDL": { desplazamiento: -0.7 } },
  },
];

const CATALOGO = catalogo as BiomarkerDefinition[];

/** Centra la distribución en el rango de referencia y la desplaza según el sesgo del proyecto. */
function generarValor(def: BiomarkerDefinition, desplazamiento: number): number {
  const ancho = def.rango.max - def.rango.min;
  const centro = (def.rango.max + def.rango.min) / 2;
  const sigma = ancho * 0.45;
  const v = normal(centro + desplazamiento * sigma, sigma);
  const decimales = ancho < 5 ? 2 : ancho < 50 ? 1 : 0;
  return Math.max(0, redondear(v, decimales));
}

function generarReporte(lecturas: CasoPipeline["biomarcadores"], proyecto: string): { report: string; context_used: string } {
  const alteradas = lecturas.filter((l) => l.nivel_biomarcador !== "normal");
  const codigos = new Set<string>();
  const contexto: string[] = [];
  for (const l of lecturas) {
    const def = CATALOGO.find((d) => d.nombre_biomarcador === l.nombre_biomarcador);
    if (!def) continue;
    contexto.push(
      `[PRINCIPAL] Biomarcador: ${def.nombre_biomarcador}. ${def.descripcion}. ` +
        `Interpretación ALTO: ${def.interpretacion.alto.mensaje} (ICD10: ${def.interpretacion.alto.icd10}). ` +
        `Interpretación BAJO: ${def.interpretacion.bajo.mensaje} (ICD10: ${def.interpretacion.bajo.icd10}).`,
    );
    if (l.nivel_biomarcador !== "normal") {
      const c = def.interpretacion[l.nivel_biomarcador].icd10;
      if (c) codigos.add(c);
    }
  }
  const hallazgos =
    alteradas.length === 0
      ? "Todos los parámetros analizados se encuentran dentro del rango de referencia."
      : alteradas.map((l) => `- ${l.nombre_biomarcador}: ${l.valor_biomarcador} (${l.nivel_biomarcador.toUpperCase()})`).join("\n");
  const correlacion =
    codigos.size === 0
      ? "No se identifican códigos ICD-10 asociados a los hallazgos."
      : `Códigos ICD-10 compatibles con el perfil: ${[...codigos].join(", ")}.`;
  const report = [
    "# REPORTE DE RESULTADOS BIOQUÍMICOS",
    "",
    "## 1. RESUMEN DE HALLAZGOS",
    `Caso del proyecto ${proyecto}.`,
    hallazgos,
    "",
    "## 2. CORRELACIÓN CLÍNICA",
    correlacion,
    "",
    "## 3. RECOMENDACIÓN MÉDICA",
    alteradas.length === 0
      ? "Control de rutina según protocolo del estudio."
      : "Se recomienda repetir la determinación y correlacionar con la clínica del paciente.",
  ].join("\n");
  return { report, context_used: contexto.join("\n") };
}

interface GdcHit {
  id: string;
  case_id: string;
  submitter_id: string;
  primary_site: string;
  disease_type: string;
  project: { project_id: string; name: string };
  demographic: { gender: "female" | "male"; vital_status: "Alive" | "Dead"; race: string };
  diagnoses: Array<{ primary_diagnosis: string; age_at_diagnosis: number; tumor_stage?: string }>;
}

const pipeline: CasoPipeline[] = [];
const gdc: GdcHit[] = [];
const usados = new Set<string>();

for (let i = 0; i < TOTAL_CASOS; i += 1) {
  const proyecto = elegir(PROYECTOS);
  let submitter = "";
  do {
    submitter = `TCGA-${elegir(proyecto.tss)}-${String(1000 + Math.floor(rng() * 9000))}`;
  } while (usados.has(submitter));
  usados.add(submitter);
  const case_id = uuid();

  // Cada caso mide entre 5 y 10 biomarcadores: así hay "no medido" real en los datos.
  const cuantos = 5 + Math.floor(rng() * 6);
  const medidos = [...CATALOGO].sort(() => rng() - 0.5).slice(0, cuantos);
  const lecturas = medidos.map((def) => {
    const valor = generarValor(def, proyecto.sesgo[def.nombre_biomarcador]?.desplazamiento ?? 0);
    const nivel: Nivel = clasificarNivel(valor, def.rango);
    return { nombre_biomarcador: def.nombre_biomarcador, valor_biomarcador: valor, nivel_biomarcador: nivel };
  });

  pipeline.push({
    case_id,
    submitter_id: submitter,
    project_id: proyecto.project_id,
    biomarcadores: lecturas,
    ...generarReporte(lecturas, proyecto.project_id),
  });

  const genero = proyecto.project_id === "TCGA-PRAD" ? "male" : proyecto.project_id === "TCGA-BRCA" ? (rng() < 0.99 ? "female" : "male") : elegir(["female", "male"] as const);
  const edadAnios = Math.min(90, Math.max(25, Math.round(normal(62, 11))));
  gdc.push({
    id: case_id,
    case_id,
    submitter_id: submitter,
    primary_site: proyecto.primary_site,
    disease_type: proyecto.disease_type,
    project: { project_id: proyecto.project_id, name: `${proyecto.primary_site} study (${proyecto.project_id})` },
    demographic: {
      gender: genero,
      vital_status: rng() < 0.72 ? "Alive" : "Dead",
      race: elegir(["white", "black or african american", "asian", "not reported"]),
    },
    diagnoses: [
      {
        primary_diagnosis: elegir(proyecto.diagnosticos),
        age_at_diagnosis: edadAnios * 365 + Math.floor(rng() * 365),
        tumor_stage: elegir(["stage i", "stage ii", "stage iii", "stage iv", "not reported"]),
      },
    ],
  });
}

const raiz = resolve(import.meta.dirname, "..", "src", "fixtures");
writeFileSync(resolve(raiz, "pipeline_output.json"), JSON.stringify(pipeline, null, 2) + "\n");
writeFileSync(resolve(raiz, "gdc_cases.json"), JSON.stringify(gdc, null, 2) + "\n");
process.stdout.write(`Generados ${pipeline.length} casos en ${raiz}\n`);
