import { useMemo } from "react";
import { BarraNiveles } from "@/components/CohortSummary/CohortSummary";
import { CargandoInline, Esqueleto, EstadoError, EstadoVacio } from "@/components/ui/Estados";
import { calcularDominio, TiraIntervalo, type DatosTira } from "@/components/ui/TiraIntervalo";
import { entero, num, pct } from "@/components/ui/formato";
import { useCohortComparison } from "@/hooks/useCohortComparison";
import { useCohortStore } from "@/store/cohortStore";

interface Props {
  onVolver: () => void;
}

export function ComparisonView({ onVolver }: Props) {
  const guardadas = useCohortStore((s) => s.guardadas);
  const ids = useCohortStore((s) => s.comparacion);
  const seleccion = useMemo(() => ids.map((id) => guardadas.find((g) => g.id === id)).filter((g): g is NonNullable<typeof g> => g !== undefined), [ids, guardadas]);

  const { columnas, biomarcadores, solapamientos, cargando } = useCohortComparison(seleccion);

  if (seleccion.length < 2) {
    return (
      <section className="panel">
        <div className="panel__cuerpo" style={{ paddingTop: "1rem" }}>
          <EstadoVacio titulo="Elegí al menos dos cohortes guardadas para comparar">
            <button type="button" className="btn btn--chico" onClick={onVolver} style={{ marginTop: "0.5rem" }}>
              Volver al explorador
            </button>
          </EstadoVacio>
        </div>
      </section>
    );
  }

  const estilo = { "--cols": columnas.length } as React.CSSProperties;
  const nombreDe = (id: string) => seleccion.find((c) => c.id === id)?.nombre ?? id;

  return (
    <section className="panel" aria-labelledby="comparar-titulo" aria-busy={cargando}>
      <div className="panel__cab">
        <h2 id="comparar-titulo">Comparación lado a lado</h2>
        {cargando && <CargandoInline texto="Calculando cohortes…" />}
      </div>
      <div className="panel__cuerpo" style={{ display: "grid", gap: "1.25rem" }}>
        <div className="comparar-cab" style={estilo}>
          <span className="eyebrow">cohorte</span>
          {columnas.map((col) => (
            <div key={col.guardada.id} className="col-cohorte" style={{ "--color": col.guardada.color } as React.CSSProperties}>
              <h3>{col.guardada.nombre}</h3>
              {col.error ? (
                <EstadoError titulo="Falló" error={col.error} />
              ) : col.cargando ? (
                <Esqueleto lineas={2} />
              ) : (
                <dl className="datos" style={{ fontSize: "0.85rem" }}>
                  <dt>casos</dt>
                  <dd className="mono">{entero(col.total)}</dd>
                  <dt>edad mediana</dt>
                  <dd className="mono">{col.demografia ? num(col.demografia.edadMedianaAnios, 0) : <span className="esqueleto" style={{ display: "inline-block", width: "3ch" }} aria-hidden="true" />}</dd>
                  <dt>fallecidos</dt>
                  <dd className="mono">{col.demografia ? pct((col.demografia.fallecidos / Math.max(1, col.demografia.encontrados)) * 100) : " "}</dd>
                </dl>
              )}
            </div>
          ))}
        </div>

        {solapamientos.length > 0 && (
          <div className="solapamientos" role="group" aria-label="Solapamiento entre cohortes">
            {solapamientos.map((s) => (
              <span key={`${s.a}-${s.b}`}>
                <strong>{nombreDe(s.a)}</strong> ∩ <strong>{nombreDe(s.b)}</strong>:{" "}
                <span className="mono">
                  {entero(s.comunes)} casos · Jaccard {num(s.jaccard, 2)}
                </span>
              </span>
            ))}
          </div>
        )}

        <div className="tabla-scroll">
          <table className="tabla tabla-comparar">
            <caption className="oculto-visual">Biomarcadores por cohorte: mediana, distribución y proporción de niveles</caption>
            <thead>
              <tr>
                <th scope="col">Biomarcador</th>
                {columnas.map((col) => (
                  <th key={col.guardada.id} scope="col">
                    {col.guardada.nombre}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {biomarcadores.map((nombre) => {
                const filas = columnas.map((col) => col.resumenPorBiomarcador.get(nombre));
                const tiras: DatosTira[] = filas.flatMap((r) => (r ? [{ rangoRef: r.biomarcador.rango, p25: r.p25, mediana: r.mediana, p75: r.p75, min: r.min, max: r.max }] : []));
                const dominio = calcularDominio(tiras);
                const unidad = filas.find((r) => r)?.biomarcador.unidad ?? "";
                return (
                  <tr key={nombre}>
                    <th scope="row" style={{ fontWeight: 500, color: "var(--tinta)", textTransform: "none", letterSpacing: 0, fontSize: "0.9rem" }}>
                      {nombre}
                      <div className="eyebrow" style={{ textTransform: "none", letterSpacing: 0 }}>
                        {unidad}
                      </div>
                    </th>
                    {columnas.map((col, i) => {
                      const r = filas[i];
                      if (col.cargando) {
                        return (
                          <td key={col.guardada.id}>
                            <Esqueleto lineas={1} alto="22px" />
                          </td>
                        );
                      }
                      if (!r || r.n === 0) {
                        return (
                          <td key={col.guardada.id} style={{ color: "var(--tinta-suave)" }}>
                            sin lecturas
                          </td>
                        );
                      }
                      return (
                        <td key={col.guardada.id}>
                          <div className="celda-comparar">
                            <span className="celda-comparar__num">
                              n {entero(r.n)} · mediana {num(r.mediana, 2)} · p25–p75 {num(r.p25, 1)}–{num(r.p75, 1)}
                            </span>
                            <TiraIntervalo compacta color={col.guardada.color} dominio={dominio} rangoRef={r.biomarcador.rango} p25={r.p25} mediana={r.mediana} p75={r.p75} min={r.min} max={r.max} unidad={r.biomarcador.unidad} etiqueta={`${nombre}, ${col.guardada.nombre}`} />
                            <BarraNiveles bajo={r.pctBajo} normal={r.pctNormal} alto={r.pctAlto} nombre={`${nombre}, ${col.guardada.nombre}`} />
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div>
          <p className="eyebrow" style={{ marginBottom: "0.5rem" }}>
            ICD-10 por cohorte (proporción de casos)
          </p>
          <div className="tabla-scroll">
            <table className="tabla tabla-comparar">
              <caption className="oculto-visual">Códigos ICD-10 por cohorte</caption>
              <thead>
                <tr>
                  <th scope="col">Código</th>
                  {columnas.map((col) => (
                    <th key={col.guardada.id} scope="col" className="num">
                      {col.guardada.nombre}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...new Set(columnas.flatMap((c) => c.icd10.map((x) => x.codigo)))].sort().map((codigo) => (
                  <tr key={codigo}>
                    <th scope="row" className="mono" style={{ color: "var(--hematoxilina)", textTransform: "none", letterSpacing: 0, fontSize: "0.9rem" }}>
                      {codigo}
                      <div className="eyebrow" style={{ textTransform: "none", letterSpacing: 0, fontFamily: "var(--texto)" }}>
                        {columnas.flatMap((c) => c.icd10).find((x) => x.codigo === codigo)?.condicion}
                      </div>
                    </th>
                    {columnas.map((col) => {
                      const x = col.icd10.find((c) => c.codigo === codigo);
                      return (
                        <td key={col.guardada.id} className="num">
                          {x && col.total ? `${entero(x.n)} (${pct((x.n / col.total) * 100)})` : " "}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
