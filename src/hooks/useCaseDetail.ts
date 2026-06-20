import { useQuery } from "@tanstack/react-query";
import { consultar } from "@/api/graphql/client";
import { QUERY_CASO, type CasoData } from "@/api/graphql/queries";
import { claves } from "./queryKeys";

/** Detalle de un caso: reporte completo del pipeline. Solo se pide al abrirlo. */
export function useCaseDetail(caseId: string | null) {
  return useQuery({
    queryKey: claves.caso(caseId ?? ""),
    queryFn: ({ signal }) => consultar<CasoData>(QUERY_CASO, { caseId }, signal),
    enabled: caseId !== null,
    staleTime: 1000 * 60 * 30,
  });
}
