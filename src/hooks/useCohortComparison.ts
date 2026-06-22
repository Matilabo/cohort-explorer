import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import type { ResumenBiomarcadorGql } from "@/api/graphql/queries";
import { solapamiento } from "@/domain/stats";
import type { CohorteGuardada } from "@/store/cohortStore";
import { derivarDemografia, opcionesCohorte, opcionesGdcCasos, type Demografia } from "./useCohortQuery";

/**
 * Compone `useCohortQuery` para N cohortes con `useQueries` (no se puede
 * llamar un hook en un bucle). Reusa exactamente las mismas queryOptions,
 * así una cohorte que ya está en caché por el editor no se vuelve a pedir.
 */

export interface ColumnaComparacion {
  guardada: CohorteGuardada;
  total: number | undefined;
  clave: string | undefined;
  caseIds: Set<string>;
  resumenPorBiomarcador: Map<string, ResumenBiomarcadorGql>;
  icd10: Array<{ codigo: string; condicion: string; n: number }>;
  demografia: Demografia | undefined;
  cargando: boolean;
  error: Error | null;
}

export interface ParSolapamiento {
  a: string;
  b: string;
  jaccard: number;
  comunes: number;
}

export interface ResultadoComparacion {
  columnas: ColumnaComparacion[];
  /** Todos los nombres de biomarcador presentes en alguna columna, en orden de catálogo. */
  biomarcadores: string[];
  solapamientos: ParSolapamiento[];
  cargando: boolean;
}

export function useCohortComparison(cohortes: readonly CohorteGuardada[]): ResultadoComparacion {
  const cohorteQs = useQueries({
    queries: cohortes.map((c) => opcionesCohorte(c.definicion)),
  });
  const gdcQs = useQueries({
    queries: cohorteQs.map((q) => opcionesGdcCasos(q.data?.cohorte.caseIds ?? [])),
  });

  return useMemo(() => {
    const columnas: ColumnaComparacion[] = cohortes.map((guardada, i) => {
      const cq = cohorteQs[i];
      const gq = gdcQs[i];
      const datos = cq?.data?.cohorte;
      return {
        guardada,
        total: datos?.total,
        clave: datos?.clave,
        caseIds: new Set(datos?.caseIds ?? []),
        resumenPorBiomarcador: new Map((datos?.resumen ?? []).map((r) => [r.biomarcador.nombre, r])),
        icd10: datos?.icd10 ?? [],
        demografia: datos && gq?.data ? derivarDemografia(gq.data, datos.total) : undefined,
        cargando: cq?.isPending ?? true,
        error: cq?.error ?? gq?.error ?? null,
      };
    });

    const orden = new Map<string, number>();
    for (const col of columnas) {
      const primera = cohorteQs[columnas.indexOf(col)]?.data?.cohorte.resumen ?? [];
      primera.forEach((r, idx) => {
        if (!orden.has(r.biomarcador.nombre)) orden.set(r.biomarcador.nombre, idx);
      });
    }
    const biomarcadores = [...orden.entries()].sort((a, b) => a[1] - b[1]).map(([n]) => n);

    const solapamientos: ParSolapamiento[] = [];
    for (let i = 0; i < columnas.length; i += 1) {
      for (let j = i + 1; j < columnas.length; j += 1) {
        const a = columnas[i];
        const b = columnas[j];
        if (!a || !b || a.total === undefined || b.total === undefined) continue;
        let comunes = 0;
        for (const id of a.caseIds) if (b.caseIds.has(id)) comunes += 1;
        solapamientos.push({ a: a.guardada.id, b: b.guardada.id, jaccard: solapamiento(a.caseIds, b.caseIds), comunes });
      }
    }

    return { columnas, biomarcadores, solapamientos, cargando: columnas.some((c) => c.cargando) };
  }, [cohortes, cohorteQs, gdcQs]);
}
