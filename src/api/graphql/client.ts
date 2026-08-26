import { solicitar } from "@/api/transporte";

/**
 * Cliente GraphQL mínimo sobre fetch. No necesitamos Apollo/urql: la caché
 * y el estado de servidor los maneja TanStack Query; aquí solo transportamos.
 */

export const GRAPHQL_URL: string = import.meta.env.VITE_GRAPHQL_URL ?? "http://localhost:4000/graphql";

export class GraphQLClientError extends Error {
  constructor(
    message: string,
    readonly errores: ReadonlyArray<{ message: string; extensions?: Record<string, unknown> }>,
    readonly status: number | null,
  ) {
    super(message);
    this.name = "GraphQLClientError";
  }
  /** true si el servidor rechazó la entrada (no vale la pena reintentar). */
  get esErrorDeEntrada(): boolean {
    return this.errores.some((e) => e.extensions?.code === "BAD_USER_INPUT");
  }
}

interface RespuestaGraphQL<T> {
  data?: T | null;
  errors?: Array<{ message: string; extensions?: Record<string, unknown> }>;
}

export async function consultar<T>(
  query: string,
  variables: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T> {
  let res: Response;
  try {
    res = await solicitar(GRAPHQL_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ query, variables }),
      signal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw new GraphQLClientError("No se pudo contactar al servidor de cohortes.", [], null);
  }

  let json: RespuestaGraphQL<T>;
  try {
    json = (await res.json()) as RespuestaGraphQL<T>;
  } catch {
    throw new GraphQLClientError(`Respuesta no válida del servidor (${res.status}).`, [], res.status);
  }

  if (json.errors && json.errors.length > 0) {
    throw new GraphQLClientError(json.errors.map((e) => e.message).join(" · "), json.errors, res.status);
  }
  if (!res.ok || json.data == null) {
    throw new GraphQLClientError(`El servidor de cohortes respondió ${res.status}.`, [], res.status);
  }
  return json.data;
}
