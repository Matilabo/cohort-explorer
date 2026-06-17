import type { DefinicionCohorte } from "@/domain/types";
import { claveDefinicion } from "@/domain/criteria";

/**
 * Fábrica de claves de TanStack Query. Centralizada para que invalidar o
 * leer la caché desde cualquier hook use las mismas claves.
 */
export const claves = {
  catalogo: () => ["graphql", "catalogo"] as const,
  cohorte: (def: DefinicionCohorte) => ["graphql", "cohorte", claveDefinicion(def)] as const,
  caso: (caseId: string) => ["graphql", "caso", caseId] as const,
  gdcCasos: (ids: readonly string[]) => ["gdc", "casos", [...ids].sort().join(",")] as const,
  gdcProyectos: (ids: readonly string[]) => ["gdc", "proyectos", [...ids].sort().join(",")] as const,
};
