import { useMemo } from "react";
import type { CatalogoData } from "@/api/graphql/queries";
import { describirGrupo, validarGrupo } from "@/domain/criteria";
import { useCohortStore } from "@/store/cohortStore";
import { NodoGrupo } from "./NodoGrupo";

interface Props {
  catalogo: CatalogoData;
}

export function CriteriaBuilder({ catalogo }: Props) {
  const borrador = useCohortStore((s) => s.borrador);
  const setProyectos = useCohortStore((s) => s.setProyectos);
  const limpiar = useCohortStore((s) => s.limpiarBorrador);

  const nombres = useMemo(() => new Set(catalogo.biomarcadores.map((b) => b.nombre)), [catalogo]);
  const errores = useMemo(
    () => new Map(validarGrupo(borrador.raiz, nombres).map((e) => [e.criterioId, e.mensaje])),
    [borrador.raiz, nombres],
  );

  function alternarProyecto(p: string) {
    setProyectos(borrador.proyectos.includes(p) ? borrador.proyectos.filter((x) => x !== p) : [...borrador.proyectos, p]);
  }

  return (
    <section className="panel" aria-labelledby="criterios-titulo">
      <div className="panel__cab">
        <h2 id="criterios-titulo">Definición de la cohorte</h2>
        <button type="button" className="btn btn--chico btn--sutil" onClick={limpiar}>
          Limpiar
        </button>
      </div>
      <div className="panel__cuerpo" style={{ display: "grid", gap: "0.9rem" }}>
        <fieldset className="campo" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend>Proyectos del GDC (vacío = todos)</legend>
          <div className="chips">
            {catalogo.proyectos.map((p) => (
              <label key={p.proyecto} className="chip">
                <input type="checkbox" checked={borrador.proyectos.includes(p.proyecto)} onChange={() => alternarProyecto(p.proyecto)} />
                {p.proyecto} <span className="mono" style={{ opacity: 0.8 }}>{p.n}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div>
          <p className="eyebrow" style={{ marginBottom: "0.4rem" }}>
            Criterios de biomarcadores
          </p>
          <NodoGrupo grupo={borrador.raiz} catalogo={catalogo.biomarcadores} esRaiz erroresPorCriterio={errores} />
        </div>

        <p className="descripcion-cohorte" aria-live="polite">
          {borrador.proyectos.length > 0 ? `[${borrador.proyectos.join(", ")}] · ` : ""}
          {describirGrupo(borrador.raiz)}
        </p>
      </div>
    </section>
  );
}
