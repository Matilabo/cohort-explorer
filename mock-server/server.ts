/**
 * Servidor GraphQL de desarrollo (graphql-yoga) sobre los fixtures del repo.
 *   npm run mock:graphql   →  http://localhost:4000/graphql (con GraphiQL)
 * Usalo con `npm run dev:live` para probar el cliente contra HTTP real.
 */
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { crearYoga } from "../src/api/graphql/yoga";
import type { ContextoGraphQL } from "../src/api/graphql/resolvers";
import type { BiomarkerDefinition, CasoPipeline } from "../src/domain/types";

const raiz = resolve(import.meta.dirname, "..");
const leerJson = <T>(ruta: string): T => JSON.parse(readFileSync(resolve(raiz, ruta), "utf8")) as T;

const contexto: ContextoGraphQL = {
  catalogo: leerJson<BiomarkerDefinition[]>("src/fixtures/biomarker_catalog.json"),
  casos: leerJson<CasoPipeline[]>("src/fixtures/pipeline_output.json"),
};

const puerto = Number(process.env.PORT ?? 4000);
const yoga = crearYoga(contexto);
// Yoga devuelve una promesa por request; el servidor http espera void.
createServer((req, res) => void yoga(req, res)).listen(puerto, () => {
  process.stdout.write(`GraphQL mock en http://localhost:${puerto}/graphql (${contexto.casos.length} casos)\n`);
});
