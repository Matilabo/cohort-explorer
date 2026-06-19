import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  actualizarGrupo,
  definicionVacia,
  eliminarGrupo,
  grupoVacio,
  nuevoId,
} from "@/domain/criteria";
import type { Criterio, CriterioSinId, DefinicionCohorte, Logica } from "@/domain/types";

/**
 * Estado de CLIENTE: lo que el investigador está decidiendo, no lo que el
 * servidor sabe. El borrador de cohorte vive aquí: no tiene fuente de verdad
 * remota, no caduca, no se refetchea.
 */

interface EstadoCohortes {
  borrador: DefinicionCohorte;
  /** Caso abierto en el panel de detalle (id del GDC). */
  casoAbierto: string | null;

  setProyectos: (proyectos: string[]) => void;
  agregarCriterio: (grupoId: string, criterio: CriterioSinId) => void;
  actualizarCriterio: (grupoId: string, criterio: Criterio) => void;
  quitarCriterio: (grupoId: string, criterioId: string) => void;
  agregarGrupo: (grupoId: string, logica: Logica) => void;
  cambiarLogica: (grupoId: string, logica: Logica) => void;
  quitarGrupo: (grupoId: string) => void;
  limpiarBorrador: () => void;

  abrirCaso: (caseId: string | null) => void;
}

export const useCohortStore = create<EstadoCohortes>()(
  persist(
    (set) => ({
      borrador: definicionVacia(),
      casoAbierto: null,

      setProyectos: (proyectos) => set((s) => ({ borrador: { ...s.borrador, proyectos } })),

      agregarCriterio: (grupoId, criterio) =>
        set((s) => ({
          borrador: {
            ...s.borrador,
            raiz: actualizarGrupo(s.borrador.raiz, grupoId, (g) => ({
              ...g,
              criterios: [...g.criterios, { ...criterio, id: nuevoId("c") }],
            })),
          },
        })),

      actualizarCriterio: (grupoId, criterio) =>
        set((s) => ({
          borrador: {
            ...s.borrador,
            raiz: actualizarGrupo(s.borrador.raiz, grupoId, (g) => ({
              ...g,
              criterios: g.criterios.map((c) => (c.id === criterio.id ? criterio : c)),
            })),
          },
        })),

      quitarCriterio: (grupoId, criterioId) =>
        set((s) => ({
          borrador: {
            ...s.borrador,
            raiz: actualizarGrupo(s.borrador.raiz, grupoId, (g) => ({
              ...g,
              criterios: g.criterios.filter((c) => c.id !== criterioId),
            })),
          },
        })),

      agregarGrupo: (grupoId, logica) =>
        set((s) => ({
          borrador: {
            ...s.borrador,
            raiz: actualizarGrupo(s.borrador.raiz, grupoId, (g) => ({
              ...g,
              grupos: [...g.grupos, grupoVacio(logica)],
            })),
          },
        })),

      cambiarLogica: (grupoId, logica) =>
        set((s) => ({
          borrador: {
            ...s.borrador,
            raiz: actualizarGrupo(s.borrador.raiz, grupoId, (g) => ({ ...g, logica })),
          },
        })),

      quitarGrupo: (grupoId) =>
        set((s) => ({
          borrador: { ...s.borrador, raiz: eliminarGrupo(s.borrador.raiz, grupoId) },
        })),

      limpiarBorrador: () => set({ borrador: definicionVacia() }),

      abrirCaso: (caseId) => set({ casoAbierto: caseId }),
    }),
    {
      name: "cohort-explorer:v1",
      // Solo persiste lo que tiene sentido recuperar mañana; el caso abierto no.
      partialize: (s) => ({ borrador: s.borrador }),
    },
  ),
);
