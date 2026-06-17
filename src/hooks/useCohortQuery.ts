import { queryOptions, useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { consultar, GraphQLClientError } from "@/api/graphql/client";
import {
  QUERY_COHORTE_RESUMEN,
  definicionAInput,
  type CohorteResumenData,
} from "@/api/graphql/queries";
import { obtenerCasosPorId, type GdcCase } from "@/api/rest/gdc";
import type { DefinicionCohorte } from "@/domain/types";
import { claves } from "./queryKeys";

/**
 * Estado de SERVIDOR: lo que el pipeline (GraphQL) y el GDC (REST) saben de
 * una definición. Se deriva del borrador pero no es el borrador: se cachea
 * por clave canónica, se deduplica y puede refetchearse.
 *
 * Dos fuentes, dos queries, encadenadas: el GDC solo tiene sentido cuando ya
 * sabemos qué case_ids forman la cohorte.
 */

const MUESTRA = 25;

export const opcionesCohorte = (def: DefinicionCohorte) =>
  queryOptions({
    queryKey: claves.cohorte(def),
    queryFn: ({ signal }) =>
      consultar<CohorteResumenData>(QUERY_COHORTE_RESUMEN, { definicion: definicionAInput(def), muestra: MUESTRA }, signal),
    staleTime: 1000 * 60 * 5,
    // Un criterio inválido no mejora reintentando.
    retry: (fallos, error) => !(error instanceof GraphQLClientError && error.esErrorDeEntrada) && fallos < 2,
  });

export const opcionesGdcCasos = (ids: readonly string[]) =>
  queryOptions({
    queryKey: claves.gdcCasos(ids),
    queryFn: ({ signal }) => obtenerCasosPorId(ids, signal),
    staleTime: 1000 * 60 * 30,
    enabled: ids.length > 0,
  });

/* ---------- Demografía derivada del GDC ---------- */

export interface Demografia {
  n: number;
  /** Casos de la cohorte que el GDC devolvió (puede ser < n si hay ids huérfanos). */
  encontrados: number;
  edadMedianaAnios: number | null;
  porGenero: Array<{ etiqueta: string; n: number }>;
  vivos: number;
  fallecidos: number;
  porDiagnostico: Array<{ etiqueta: string; n: number }>;
}

export function derivarDemografia(casos: readonly GdcCase[], totalCohorte: number): Demografia {
  const edades: number[] = [];
  const genero = new Map<string, number>();
  const diag = new Map<string, number>();
  let vivos = 0;
  let fallecidos = 0;

  for (const c of casos) {
    const dias = c.diagnoses?.[0]?.age_at_diagnosis;
    if (typeof dias === "number") edades.push(dias / 365.25);
    const g = c.demographic?.gender ?? "no informado";
    genero.set(g, (genero.get(g) ?? 0) + 1);
    const d = c.diagnoses?.[0]?.primary_diagnosis ?? "no informado";
    diag.set(d, (diag.get(d) ?? 0) + 1);
    if (c.demographic?.vital_status === "Alive") vivos += 1;
    else if (c.demographic?.vital_status === "Dead") fallecidos += 1;
  }

  const ordenadas = [...edades].sort((a, b) => a - b);
  const mitad = Math.floor(ordenadas.length / 2);
  const mediana =
    ordenadas.length === 0
      ? null
      : ordenadas.length % 2 === 1
        ? (ordenadas[mitad] ?? null)
        : ((ordenadas[mitad - 1] ?? 0) + (ordenadas[mitad] ?? 0)) / 2;

  const aLista = (m: Map<string, number>) =>
    [...m.entries()].map(([etiqueta, n]) => ({ etiqueta, n })).sort((a, b) => b.n - a.n);

  return {
    n: totalCohorte,
    encontrados: casos.length,
    edadMedianaAnios: mediana,
    porGenero: aLista(genero),
    vivos,
    fallecidos,
    porDiagnostico: aLista(diag).slice(0, 5),
  };
}

export interface ResultadoCohorte {
  cohorte: CohorteResumenData["cohorte"] | undefined;
  demografia: Demografia | undefined;
  /** Cargando la consulta GraphQL (la principal). */
  cargandoCohorte: boolean;
  /** Cargando la enriquecida del GDC; la cohorte ya puede mostrarse. */
  cargandoDemografia: boolean;
  errorCohorte: Error | null;
  errorDemografia: Error | null;
  refetch: () => void;
}

export function useCohortQuery(def: DefinicionCohorte, habilitado = true): ResultadoCohorte {
  const cohorteQ = useQuery({ ...opcionesCohorte(def), enabled: habilitado });
  const ids = cohorteQ.data?.cohorte.caseIds ?? [];
  const gdcQ = useQuery(opcionesGdcCasos(ids));

  const demografia = useMemo(
    () => (gdcQ.data && cohorteQ.data ? derivarDemografia(gdcQ.data, cohorteQ.data.cohorte.total) : undefined),
    [gdcQ.data, cohorteQ.data],
  );

  return {
    cohorte: cohorteQ.data?.cohorte,
    demografia,
    cargandoCohorte: cohorteQ.isPending && habilitado,
    cargandoDemografia: gdcQ.isPending && ids.length > 0,
    errorCohorte: cohorteQ.error,
    errorDemografia: gdcQ.error,
    refetch: () => {
      void cohorteQ.refetch();
      void gdcQ.refetch();
    },
  };
}
