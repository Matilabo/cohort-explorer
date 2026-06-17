import { queryOptions, useQuery } from "@tanstack/react-query";
import { consultar } from "@/api/graphql/client";
import { QUERY_CATALOGO, type CatalogoData } from "@/api/graphql/queries";
import { claves } from "./queryKeys";

/** El catálogo del pipeline casi no cambia: cachearlo largo es correcto. */
export const opcionesCatalogo = queryOptions({
  queryKey: claves.catalogo(),
  queryFn: ({ signal }) => consultar<CatalogoData>(QUERY_CATALOGO, {}, signal),
  staleTime: 1000 * 60 * 60,
});

export function useBiomarkerCatalog() {
  return useQuery(opcionesCatalogo);
}
