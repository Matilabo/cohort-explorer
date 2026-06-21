import { useState, type FormEvent } from "react";
import { describirGrupo } from "@/domain/criteria";
import { MAX_COMPARACION, useCohortStore } from "@/store/cohortStore";

interface Props {
  onComparar: () => void;
}

export function SavedCohorts({ onComparar }: Props) {
  const guardadas = useCohortStore((s) => s.guardadas);
  const comparacion = useCohortStore((s) => s.comparacion);
  const guardar = useCohortStore((s) => s.guardarBorrador);
  const eliminar = useCohortStore((s) => s.eliminarGuardada);
  const cargar = useCohortStore((s) => s.cargarEnBorrador);
  const renombrar = useCohortStore((s) => s.renombrar);
  const alternar = useCohortStore((s) => s.alternarComparacion);

  const [nombre, setNombre] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);

  function enviar(e: FormEvent) {
    e.preventDefault();
    const nueva = guardar(nombre);
    setNombre("");
    setAviso(`Guardada «${nueva.nombre}».`);
  }

  function pedirNombre(id: string, actual: string) {
    // window.prompt es suficiente aquí: accesible y sin estado extra.
    const nuevo = window.prompt("Nuevo nombre de la cohorte", actual);
    if (nuevo !== null) renombrar(id, nuevo);
  }

  const tope = comparacion.length >= MAX_COMPARACION;

  return (
    <section className="panel" aria-labelledby="guardadas-titulo">
      <div className="panel__cab">
        <h2 id="guardadas-titulo">Cohortes guardadas</h2>
      </div>
      <div className="panel__cuerpo">
        <form className="form-guardar" onSubmit={enviar}>
          <label htmlFor="nombre-cohorte" className="oculto-visual">
            Nombre para guardar el borrador actual
          </label>
          <input id="nombre-cohorte" className="input" placeholder="Nombre del borrador actual" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          <button type="submit" className="btn btn--primario btn--chico">
            Guardar
          </button>
        </form>
        <p className="oculto-visual" role="status">
          {aviso ?? ""}
        </p>

        {guardadas.length === 0 ? (
          <p style={{ fontSize: "0.88rem", color: "var(--tinta-suave)" }}>Guardá el borrador con un nombre para poder compararlo con otras definiciones.</p>
        ) : (
          <>
            <ul className="guardadas">
              {guardadas.map((c) => {
                const marcada = comparacion.includes(c.id);
                return (
                  <li key={c.id} className="guardada">
                    <span className="guardada__color" style={{ background: c.color }} aria-hidden="true" />
                    <div>
                      <div className="guardada__nombre">{c.nombre}</div>
                      <div className="guardada__desc">
                        {c.definicion.proyectos.length > 0 ? `[${c.definicion.proyectos.join(", ")}] ` : ""}
                        {describirGrupo(c.definicion.raiz)}
                      </div>
                      <div className="guardada__acciones">
                        <label className="casilla">
                          <input type="checkbox" checked={marcada} disabled={!marcada && tope} onChange={() => alternar(c.id)} />
                          comparar
                        </label>
                        <button type="button" className="btn btn--chico btn--sutil" onClick={() => cargar(c.id)}>
                          cargar
                        </button>
                        <button type="button" className="btn btn--chico btn--sutil" onClick={() => pedirNombre(c.id, c.nombre)}>
                          renombrar
                        </button>
                        <button type="button" className="btn btn--chico btn--sutil btn--peligro" onClick={() => eliminar(c.id)} aria-label={`Eliminar cohorte ${c.nombre}`}>
                          eliminar
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div style={{ marginTop: "0.75rem", display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
              <button type="button" className="btn btn--chico" disabled={comparacion.length < 2} onClick={onComparar}>
                Comparar {comparacion.length > 0 ? `(${comparacion.length})` : ""}
              </button>
              <span style={{ fontSize: "0.8rem", color: "var(--tinta-suave)" }}>
                {comparacion.length < 2 ? `Marcá de 2 a ${MAX_COMPARACION}.` : tope ? "Máximo alcanzado." : ""}
              </span>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
