import { useState } from "react";
import type { BiomarcadorGql } from "@/api/graphql/queries";
import { describirCriterio } from "@/domain/criteria";
import type { GrupoCriterios, Logica } from "@/domain/types";
import { useCohortStore } from "@/store/cohortStore";
import { FormularioCriterio } from "./FormularioCriterio";

interface Props {
  grupo: GrupoCriterios;
  catalogo: readonly BiomarcadorGql[];
  esRaiz?: boolean;
  profundidad?: number;
  erroresPorCriterio: ReadonlyMap<string, string>;
}

const PROFUNDIDAD_MAX = 4;

/**
 * Nodo recursivo del árbol. Un `fieldset` por grupo: su `legend` anuncia
 * la lógica, así un lector de pantalla sabe si está dentro de un "todos"
 * o de un "alguno" sin mirar el color del borde.
 */
export function NodoGrupo({ grupo, catalogo, esRaiz = false, profundidad = 0, erroresPorCriterio }: Props) {
  const cambiarLogica = useCohortStore((s) => s.cambiarLogica);
  const agregarCriterio = useCohortStore((s) => s.agregarCriterio);
  const actualizarCriterio = useCohortStore((s) => s.actualizarCriterio);
  const quitarCriterio = useCohortStore((s) => s.quitarCriterio);
  const agregarGrupo = useCohortStore((s) => s.agregarGrupo);
  const quitarGrupo = useCohortStore((s) => s.quitarGrupo);

  const [agregando, setAgregando] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);

  const esOr = grupo.logica === "OR";
  const vacio = grupo.criterios.length === 0 && grupo.grupos.length === 0;

  return (
    <fieldset className={`grupo${esOr ? " grupo--or" : ""}`}>
      <div className="grupo__cab">
        <legend className="oculto-visual">
          Grupo {esOr ? "alguno de" : "todos"}{esRaiz ? " (raíz)" : ""}
        </legend>
        <span className="eyebrow" aria-hidden="true">
          {esRaiz ? "Raíz" : `Grupo nivel ${profundidad}`}
        </span>
        <div className="logica" role="group" aria-label="Lógica del grupo">
          {(["AND", "OR"] as Logica[]).map((l) => (
            <button
              key={l}
              type="button"
              data-logica={l}
              aria-pressed={grupo.logica === l}
              onClick={() => cambiarLogica(grupo.id, l)}
              title={l === "AND" ? "Todos los criterios deben cumplirse" : "Basta con que se cumpla uno"}
            >
              {l === "AND" ? "todos" : "alguno"}
            </button>
          ))}
        </div>
        <div className="grupo__acciones">
          <button type="button" className="btn btn--chico btn--sutil" onClick={() => setAgregando(true)} disabled={agregando}>
            + criterio
          </button>
          {profundidad < PROFUNDIDAD_MAX && (
            <button type="button" className="btn btn--chico btn--sutil" onClick={() => agregarGrupo(grupo.id, esOr ? "AND" : "OR")}>
              + grupo
            </button>
          )}
          {!esRaiz && (
            <button type="button" className="btn btn--chico btn--sutil btn--peligro" onClick={() => quitarGrupo(grupo.id)} aria-label="Quitar este grupo">
              quitar
            </button>
          )}
        </div>
      </div>

      {vacio && !agregando && (
        <p className="grupo__vacio">
          {esRaiz ? "Sin criterios: la cohorte es toda la población del pipeline. Agregá uno para acotarla." : "Grupo vacío; no afecta al resultado."}
        </p>
      )}

      {grupo.criterios.length > 0 && (
        <ul className="criterios">
          {grupo.criterios.map((c) => {
            const err = erroresPorCriterio.get(c.id);
            if (editando === c.id) {
              return (
                <li key={c.id}>
                  <FormularioCriterio
                    catalogo={catalogo}
                    inicial={c}
                    onConfirmar={(nuevo) => {
                      actualizarCriterio(grupo.id, { ...nuevo, id: c.id });
                      setEditando(null);
                    }}
                    onCancelar={() => setEditando(null)}
                  />
                </li>
              );
            }
            return (
              <li key={c.id} className="criterio">
                <div>
                  <span className="criterio__texto">{describirCriterio(c)}</span>
                  {err && (
                    <p className="ayuda-error" role="alert">
                      {err}
                    </p>
                  )}
                </div>
                <div style={{ display: "flex", gap: "0.15rem" }}>
                  <button type="button" className="btn btn--chico btn--sutil" onClick={() => setEditando(c.id)} aria-label={`Editar: ${describirCriterio(c)}`}>
                    editar
                  </button>
                  <button type="button" className="btn btn--chico btn--sutil btn--peligro" onClick={() => quitarCriterio(grupo.id, c.id)} aria-label={`Quitar: ${describirCriterio(c)}`}>
                    ×
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {agregando && (
        <FormularioCriterio
          catalogo={catalogo}
          onConfirmar={(c) => {
            agregarCriterio(grupo.id, c);
            setAgregando(false);
          }}
          onCancelar={() => setAgregando(false)}
        />
      )}

      {grupo.grupos.map((h) => (
        <NodoGrupo key={h.id} grupo={h} catalogo={catalogo} profundidad={profundidad + 1} erroresPorCriterio={erroresPorCriterio} />
      ))}
    </fieldset>
  );
}
