import { createSchema, createYoga } from "graphql-yoga";
import typeDefs from "./schema.graphql?raw";
import { resolvers, type ContextoGraphQL } from "./resolvers";

/**
 * Una única app Yoga a partir del SDL y los resolvers. La usan:
 *   - mock-server/server.ts → HTTP real en desarrollo
 *   - src/mocks/handlers.ts → MSW le reenvía la Request del navegador
 *   - los tests → yoga.fetch() sin abrir puertos
 * Así no hay tres formas distintas de ejecutar el esquema.
 */
export function crearYoga(contexto: ContextoGraphQL, opciones: { endpoint?: string } = {}) {
  return createYoga<ContextoGraphQL>({
    schema: createSchema<ContextoGraphQL>({ typeDefs, resolvers }),
    context: () => contexto,
    graphqlEndpoint: opciones.endpoint ?? "/graphql",
    cors: { origin: "*" },
    maskedErrors: false,
    logging: false,
  });
}
