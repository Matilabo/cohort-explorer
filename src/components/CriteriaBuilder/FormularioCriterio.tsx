import { useId, useState, type FormEvent } from "react";
import type { BiomarcadorGql } from "@/api/graphql/queries";
import type { Criterio, CriterioSinId, Nivel, OperadorNumerico } from "@/domain/types";

type Modo = "nivel" | "valor" | "presente";

interface Props {
  catalogo: readonly BiomarcadorGql[];
  inicial?: Criterio;
  onConfirmar: (c: CriterioSinId) => void;
  onCancelar: () => void;
}

const OPERADORES: Array<{ v: OperadorNumerico; t: string }> = [
  { v: "gt", t: "mayor que" },
  { v: "gte", t: "mayor o igual a" },
  { v: "lt", t: "menor que" },
  { v: "lte", t: "menor o igual a" },
  { v: "eq", t: "igual a" },
  { v: "between", t: "entre" },
];

/**
 * Formulario controlado de un criterio. Valida localmente antes de emitir,
 * pero el servidor vuelve a validar: el cliente nunca es la última línea.
 */
export function FormularioCriterio({ catalogo, inicial, onConfirmar, onCancelar }: Props) {
  const id = useId();
  const [biomarcador, setBiomarcador] = useState(inicial?.biomarcador ?? catalogo[0]?.nombre ?? "");
  const [modo, setModo] = useState<Modo>(inicial?.kind ?? "nivel");
  const [nivel, setNivel] = useState<Nivel>(inicial?.kind === "nivel" ? inicial.nivel : "alto");
  const [operador, setOperador] = useState<OperadorNumerico>(inicial?.kind === "valor" ? inicial.operador : "gt");
  const [valor, setValor] = useState(inicial?.kind === "valor" ? String(inicial.valor) : "");
  const [valorMax, setValorMax] = useState(inicial?.kind === "valor" && inicial.valorMax !== undefined ? String(inicial.valorMax) : "");
  const [error, setError] = useState<string | null>(null);

  const def = catalogo.find((b) => b.nombre === biomarcador);

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!biomarcador) {
      setError("Elegí un biomarcador.");
      return;
    }
    if (modo === "nivel") {
      onConfirmar({ kind: "nivel", biomarcador, nivel });
      return;
    }
    if (modo === "presente") {
      onConfirmar({ kind: "presente", biomarcador });
      return;
    }
    const v = Number(valor.replace(",", "."));
    if (valor.trim() === "" || !Number.isFinite(v)) {
      setError("El valor debe ser un número.");
      return;
    }
    if (operador === "between") {
      const m = Number(valorMax.replace(",", "."));
      if (valorMax.trim() === "" || !Number.isFinite(m)) {
        setError("La cota superior debe ser un número.");
        return;
      }
      if (m < v) {
        setError("La cota superior debe ser mayor o igual a la inferior.");
        return;
      }
      onConfirmar({ kind: "valor", biomarcador, operador, valor: v, valorMax: m });
      return;
    }
    onConfirmar({ kind: "valor", biomarcador, operador, valor: v });
  }

  return (
    <form className="form-criterio" onSubmit={enviar} aria-label={inicial ? "Editar criterio" : "Nuevo criterio"}>
      <div className="campo">
        <label htmlFor={`${id}-bio`}>Biomarcador</label>
        <select id={`${id}-bio`} className="select" value={biomarcador} onChange={(e) => setBiomarcador(e.target.value)}>
          {catalogo.map((b) => (
            <option key={b.nombre} value={b.nombre}>
              {b.nombre} ({b.unidad})
            </option>
          ))}
        </select>
        {def && (
          <p className="eyebrow" style={{ textTransform: "none", letterSpacing: 0 }}>
            Referencia {def.rango.min}–{def.rango.max} {def.unidad}
          </p>
        )}
      </div>

      <fieldset className="campo" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend>Condición</legend>
        <div className="chips">
          {(["nivel", "valor", "presente"] as Modo[]).map((m) => (
            <label key={m} className="chip">
              <input type="radio" name={`${id}-modo`} value={m} checked={modo === m} onChange={() => setModo(m)} />
              {m === "nivel" ? "por nivel" : m === "valor" ? "por valor" : "medido"}
            </label>
          ))}
        </div>
      </fieldset>

      {modo === "nivel" && (
        <div className="campo">
          <label htmlFor={`${id}-nivel`}>Nivel según el pipeline</label>
          <select id={`${id}-nivel`} className="select" value={nivel} onChange={(e) => setNivel(e.target.value as Nivel)}>
            <option value="bajo">bajo</option>
            <option value="normal">normal</option>
            <option value="alto">alto</option>
          </select>
        </div>
      )}

      {modo === "valor" && (
        <div className="form-criterio__fila">
          <div className="campo">
            <label htmlFor={`${id}-op`}>Operador</label>
            <select id={`${id}-op`} className="select" value={operador} onChange={(e) => setOperador(e.target.value as OperadorNumerico)}>
              {OPERADORES.map((o) => (
                <option key={o.v} value={o.v}>
                  {o.t}
                </option>
              ))}
            </select>
          </div>
          <div className="campo">
            <label htmlFor={`${id}-valor`}>{operador === "between" ? "Desde" : "Valor"}</label>
            <input
              id={`${id}-valor`}
              className="input"
              inputMode="decimal"
              value={valor}
              onChange={(e) => {
                setValor(e.target.value);
                setError(null);
              }}
              aria-invalid={error !== null}
              aria-describedby={error ? `${id}-err` : undefined}
            />
          </div>
          {operador === "between" && (
            <div className="campo">
              <label htmlFor={`${id}-max`}>Hasta</label>
              <input
                id={`${id}-max`}
                className="input"
                inputMode="decimal"
                value={valorMax}
                onChange={(e) => {
                  setValorMax(e.target.value);
                  setError(null);
                }}
                aria-invalid={error !== null}
              />
            </div>
          )}
        </div>
      )}

      {modo === "presente" && (
        <p className="grupo__vacio" style={{ margin: 0 }}>
          Incluye los casos en los que el pipeline registró este biomarcador, con cualquier valor.
        </p>
      )}

      {error && (
        <p id={`${id}-err`} className="ayuda-error" role="alert">
          {error}
        </p>
      )}

      <div className="form-criterio__acciones">
        <button type="button" className="btn btn--chico btn--sutil" onClick={onCancelar}>
          Cancelar
        </button>
        <button type="submit" className="btn btn--chico btn--primario">
          {inicial ? "Guardar cambios" : "Agregar criterio"}
        </button>
      </div>
    </form>
  );
}
