import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  actualizarGrupo,
  definicionVacia,
  eliminarGrupo,
  grupoVacio,
  nuevoId,
} from "@/domain/criteria";
import type { Criterio, CriterioSinId, DefinicionCohorte, GrupoCriterios, Logica } from "@/domain/types";

/**
 * Estado de CLIENTE: lo que el investigador está decidiendo, no lo que el
 * servidor sabe. El borrador de cohorte, las cohortes guardadas y qué está
 * comparando viven aquí. Nada de esto es "cacheable desde el servidor":
 * no tiene fuente de verdad remota, no caduca, no se refetchea.
 */

export interface CohorteGuardada {
  id: string;
  nombre: string;
  color: string;
  definicion: DefinicionCohorte;
  creadaEn: string;
}

export const MAX_COMPARACION = 3;

/** Paleta de cohortes; índices ciclan si hay más guardadas que colores. */
const COLORES = ["#4A3A8C", "#B8326A", "#1F7A6D", "#8A5A00", "#245C9E", "#7A2E2E"] as const;

interface EstadoCohortes {
  borrador: DefinicionCohorte;
  guardadas: CohorteGuardada[];
  comparacion: string[];
  /** Caso abierto en el panel de detalle (id del GDC). */
  casoAbierto: string | null;

  // Borrador
  setProyectos: (proyectos: string[]) => void;
  agregarCriterio: (grupoId: string, criterio: CriterioSinId) => void;
  actualizarCriterio: (grupoId: string, criterio: Criterio) => void;
  quitarCriterio: (grupoId: string, criterioId: string) => void;
  agregarGrupo: (grupoId: string, logica: Logica) => void;
  cambiarLogica: (grupoId: string, logica: Logica) => void;
  quitarGrupo: (grupoId: string) => void;
  reemplazarBorrador: (def: DefinicionCohorte) => void;
  limpiarBorrador: () => void;

  // Guardadas
  guardarBorrador: (nombre: string) => CohorteGuardada;
  renombrar: (id: string, nombre: string) => void;
  eliminarGuardada: (id: string) => void;
  cargarEnBorrador: (id: string) => void;

  // Comparación
  alternarComparacion: (id: string) => void;
  limpiarComparacion: () => void;

  abrirCaso: (caseId: string | null) => void;
}

/** Clona un grupo con ids nuevos: al cargar una guardada no debe compartir nodos con ella. */
function clonarGrupo(g: GrupoCriterios): GrupoCriterios {
  return {
    id: nuevoId("g"),
    logica: g.logica,
    criterios: g.criterios.map((c) => ({ ...c, id: nuevoId("c") })),
    grupos: g.grupos.map(clonarGrupo),
  };
}

export const useCohortStore = create<EstadoCohortes>()(
  persist(
    (set, get) => ({
      borrador: definicionVacia(),
      guardadas: [],
      comparacion: [],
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

      reemplazarBorrador: (def) => set({ borrador: def }),
      limpiarBorrador: () => set({ borrador: definicionVacia() }),

      guardarBorrador: (nombre) => {
        const { borrador, guardadas } = get();
        const color = COLORES[guardadas.length % COLORES.length] ?? COLORES[0];
        const nueva: CohorteGuardada = {
          id: nuevoId("cohorte"),
          nombre: nombre.trim() || `Cohorte ${guardadas.length + 1}`,
          color,
          definicion: { proyectos: [...borrador.proyectos], raiz: clonarGrupo(borrador.raiz) },
          creadaEn: new Date().toISOString(),
        };
        set({ guardadas: [...guardadas, nueva] });
        return nueva;
      },

      renombrar: (id, nombre) =>
        set((s) => ({
          guardadas: s.guardadas.map((c) => (c.id === id ? { ...c, nombre: nombre.trim() || c.nombre } : c)),
        })),

      eliminarGuardada: (id) =>
        set((s) => ({
          guardadas: s.guardadas.filter((c) => c.id !== id),
          comparacion: s.comparacion.filter((x) => x !== id),
        })),

      cargarEnBorrador: (id) => {
        const c = get().guardadas.find((x) => x.id === id);
        if (!c) return;
        set({
          borrador: { proyectos: [...c.definicion.proyectos], raiz: clonarGrupo(c.definicion.raiz) },
        });
      },

      alternarComparacion: (id) =>
        set((s) => {
          if (s.comparacion.includes(id)) return { comparacion: s.comparacion.filter((x) => x !== id) };
          if (s.comparacion.length >= MAX_COMPARACION) return s;
          return { comparacion: [...s.comparacion, id] };
        }),
      limpiarComparacion: () => set({ comparacion: [] }),

      abrirCaso: (caseId) => set({ casoAbierto: caseId }),
    }),
    {
      name: "cohort-explorer:v1",
      // Solo persiste lo que tiene sentido recuperar mañana; el caso abierto no.
      partialize: (s) => ({ borrador: s.borrador, guardadas: s.guardadas, comparacion: s.comparacion }),
    },
  ),
);
