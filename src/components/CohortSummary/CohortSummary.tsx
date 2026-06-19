import type { CohorteResumenData } from "@/api/graphql/queries";
import { CargandoInline, Esqueleto, EstadoError, EstadoVacio } from "@/components/ui/Estados";
import { calcularDominio, TiraIntervalo } from "@/components/ui/TiraIntervalo";
import { entero, num, pct } from "@/components/ui/formato";
import type { Demografia, ResultadoCohorte } from "@/hooks/useCohortQuery";
import { useCohortStore } from "@/store/cohortStore";

interface Props {
  resultado: ResultadoCohorte;
}

export function CohortSummary({ resultado }: Props) {
  const { cohorte, demografia, cargandoCohorte, cargandoDemografia, errorCohorte, errorDemografia, refetch } = resultado;

  if (errorCohorte) {
    return (
      <section className="panel" aria-labelledby="resumen-titulo">
        <div className="panel__cab">
          <h2 id="resumen-titulo">Resumen</h2>
        </div>
        <div className="panel__cuerpo">
          <EstadoError titulo="No se pudo calcular la cohorte" error={errorCohorte} onReintentar={refetch} />
        </div>
      </section>
    );
  }

  if (cargandoCohorte || !cohorte) {
    return (
      <section className="panel" aria-labelledby="resumen-titulo" aria-busy="true">
        <div className="panel__cab">
          <h2 id="resumen-titulo">Resumen</h2>
          <CargandoInline texto="Calculando cohorte…" />
        </div>
        <div className="panel__cuerpo" style={{ display: "grid", gap: "1rem" }}>
          <Esqueleto lineas={1} alto="3.5rem" />
          <Esqueleto lineas={6} alto="1.6rem" />
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="panel" aria-labelledby="resumen-titulo">
        <div className="panel__cab">
          <h2 id="resumen-titulo">Resumen</h2>
          <span className="eyebrow">clave {cohorte.clave}</span>
        </div>
        <div className="panel__cuerpo" style={{ display: "grid", gap: "1.25rem" }}>
          <p className="oculto-visual" aria-live="polite" aria-atomic="true">
            La cohorte tiene {entero(cohorte.total)} casos.
          </p>
          <Kpis cohorte={cohorte} demografia={demografia} cargandoDemografia={cargandoDemografia} />
          {cohorte.total === 0 ? (
            <EstadoVacio titulo="Ningún caso cumple estos criterios">Probá relajar un criterio o cambiar un grupo de «todos» a «alguno».</EstadoVacio>
          ) : (
            <>
              <TablaBiomarcadores resumen={cohorte.resumen} />
              <div className="dos-col">
                <PanelDemografia demografia={demografia} cargando={cargandoDemografia} error={errorDemografia} onReintentar={refetch} />
                <PanelIcd10 icd10={cohorte.icd10} total={cohorte.total} />
              </div>
            </>
          )}
        </div>
      </section>
      {cohorte.total > 0 && <TablaCasos casos={cohorte.casos} total={cohorte.total} />}
    </>
  );
}

function Kpis({ cohorte, demografia, cargandoDemografia }: { cohorte: CohorteResumenData["cohorte"]; demografia: Demografia | undefined; cargandoDemografia: boolean }) {
  const alterados = cohorte.icd10.reduce((acc, c) => acc + c.n, 0);
  return (
    <div className="kpis">
      <div className="kpi">
        <div className="kpi__valor">{entero(cohorte.total)}</div>
        <div className="kpi__etiqueta">casos en la cohorte</div>
      </div>
      <div className="kpi">
        <div className="kpi__valor">{cohorte.porProyecto.length}</div>
        <div className="kpi__etiqueta">proyectos GDC</div>
      </div>
      <div className="kpi">
        <div className="kpi__valor">{cohorte.icd10.length}</div>
        <div className="kpi__etiqueta">códigos ICD-10 · {entero(alterados)} asignaciones</div>
      </div>
      <div className="kpi">
        <div className="kpi__valor">{cargandoDemografia ? <span className="esqueleto" style={{ display: "inline-block", width: "3ch" }} aria-hidden="true" /> : num(demografia?.edadMedianaAnios, 0)}</div>
        <div className="kpi__etiqueta">edad mediana al diagnóstico (GDC)</div>
      </div>
    </div>
  );
}

function TablaBiomarcadores({ resumen }: { resumen: CohorteResumenData["cohorte"]["resumen"] }) {
  const conDatos = resumen.filter((r) => r.n > 0);
  return (
    <div>
      <p className="eyebrow" style={{ marginBottom: "0.5rem" }}>
        Distribución por biomarcador · banda = rango de referencia del pipeline, caja = p25–p75, línea = mediana
      </p>
      <div className="tabla-scroll">
        <table className="tabla">
          <caption className="oculto-visual">Estadísticos de cada biomarcador en la cohorte</caption>
          <thead>
            <tr>
              <th scope="col">Biomarcador</th>
              <th scope="col" className="num">
                n
              </th>
              <th scope="col" className="num">
                mediana
              </th>
              <th scope="col" className="num">
                media ± DE
              </th>
              <th scope="col" style={{ minWidth: 180 }}>
                distribución
              </th>
              <th scope="col" style={{ minWidth: 120 }}>
                bajo / normal / alto
              </th>
            </tr>
          </thead>
          <tbody>
            {conDatos.map((r) => (
              <tr key={r.biomarcador.nombre}>
                <th scope="row" style={{ fontWeight: 500, color: "var(--tinta)", textTransform: "none", letterSpacing: 0, fontSize: "0.9rem" }}>
                  {r.biomarcador.nombre}
                  <div className="eyebrow" style={{ textTransform: "none", letterSpacing: 0 }}>
                    {r.biomarcador.unidad}
                  </div>
                </th>
                <td className="num">{entero(r.n)}</td>
                <td className="num">{num(r.mediana, 2)}</td>
                <td className="num">
                  {num(r.media, 2)} ± {num(r.desvio, 2)}
                </td>
                <td>
                  <TiraIntervalo
                    rangoRef={r.biomarcador.rango}
                    p25={r.p25}
                    mediana={r.mediana}
                    p75={r.p75}
                    min={r.min}
                    max={r.max}
                    unidad={r.biomarcador.unidad}
                    etiqueta={r.biomarcador.nombre}
                  />
                </td>
                <td>
                  <BarraNiveles bajo={r.pctBajo} normal={r.pctNormal} alto={r.pctAlto} nombre={r.biomarcador.nombre} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function BarraNiveles({ bajo, normal, alto, nombre }: { bajo: number; normal: number; alto: number; nombre: string }) {
  return (
    <div className="barra-niveles" role="img" aria-label={`${nombre}: ${pct(bajo)} bajo, ${pct(normal)} normal, ${pct(alto)} alto`}>
      <span style={{ width: `${bajo}%`, background: "var(--nivel-bajo)" }} />
      <span style={{ width: `${normal}%`, background: "var(--nivel-normal)" }} />
      <span style={{ width: `${alto}%`, background: "var(--nivel-alto)" }} />
    </div>
  );
}

function PanelDemografia({ demografia, cargando, error, onReintentar }: { demografia: Demografia | undefined; cargando: boolean; error: Error | null; onReintentar: () => void }) {
  return (
    <div>
      <p className="eyebrow" style={{ marginBottom: "0.5rem" }}>
        Metadatos del GDC (REST)
      </p>
      {error ? (
        <EstadoError titulo="El GDC no respondió" error={error} onReintentar={onReintentar} />
      ) : cargando || !demografia ? (
        <Esqueleto lineas={4} />
      ) : (
        <dl className="datos">
          <dt>Casos resueltos</dt>
          <dd className="mono">
            {entero(demografia.encontrados)} / {entero(demografia.n)}
            {demografia.encontrados < demografia.n && <span style={{ color: "var(--tinta-suave)" }}> · ids sin metadato en el GDC</span>}
          </dd>
          <dt>Género</dt>
          <dd>{demografia.porGenero.map((g) => `${g.etiqueta} ${entero(g.n)}`).join(" · ") || " "}</dd>
          <dt>Estado vital</dt>
          <dd>
            vivos {entero(demografia.vivos)} · fallecidos {entero(demografia.fallecidos)}
          </dd>
          <dt>Diagnóstico primario</dt>
          <dd>
            {demografia.porDiagnostico.length === 0 ? " " : (
              <ul style={{ margin: 0, paddingLeft: "1rem" }}>
                {demografia.porDiagnostico.map((d) => (
                  <li key={d.etiqueta}>
                    {d.etiqueta} <span className="mono" style={{ color: "var(--tinta-suave)" }}>{entero(d.n)}</span>
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </dl>
      )}
    </div>
  );
}

function PanelIcd10({ icd10, total }: { icd10: CohorteResumenData["cohorte"]["icd10"]; total: number }) {
  return (
    <div>
      <p className="eyebrow" style={{ marginBottom: "0.5rem" }}>
        Correlación ICD-10 (según niveles del pipeline)
      </p>
      {icd10.length === 0 ? (
        <p style={{ color: "var(--tinta-suave)", fontSize: "0.9rem" }}>Ningún caso con lecturas fuera de rango asociadas a un código.</p>
      ) : (
        <ul className="lista-icd">
          {icd10.map((c) => (
            <li key={c.codigo}>
              <span className="codigo">{c.codigo}</span>
              <span>{c.condicion}</span>
              <span className="mono" style={{ color: "var(--tinta-suave)" }}>
                {entero(c.n)} · {pct((c.n / total) * 100)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TablaCasos({ casos, total }: { casos: CohorteResumenData["cohorte"]["casos"]; total: number }) {
  const abrirCaso = useCohortStore((s) => s.abrirCaso);

  return (
    <section className="panel" aria-labelledby="casos-titulo">
      <div className="panel__cab">
        <h2 id="casos-titulo">Casos</h2>
        <span className="eyebrow">
          muestra de {entero(casos.length)} de {entero(total)}
        </span>
      </div>
      <div className="panel__cuerpo tabla-scroll">
        <table className="tabla">
          <caption className="oculto-visual">Muestra de casos de la cohorte; activá un caso para ver el reporte del pipeline</caption>
          <thead>
            <tr>
              <th scope="col">Caso</th>
              <th scope="col">Proyecto</th>
              <th scope="col" className="num">
                medidos
              </th>
              <th scope="col" style={{ minWidth: 340 }}>Fuera de rango</th>
              <th scope="col">ICD-10</th>
            </tr>
          </thead>
          <tbody>
            {casos.map((c) => {
              const alteradas = c.lecturas.filter((l) => l.nivel !== "NORMAL");
              return (
                <tr key={c.caseId}>
                  <td>
                    <button type="button" className="btn btn--chico btn--sutil mono" style={{ color: "var(--hematoxilina)" }} onClick={() => abrirCaso(c.caseId)} aria-label={`Abrir reporte del caso ${c.submitterId}`}>
                      {c.submitterId}
                    </button>
                  </td>
                  <td className="mono">{c.proyecto}</td>
                  <td className="num">{c.lecturas.length}</td>
                  <td>
                    {alteradas.length === 0 ? (
                      <span style={{ color: "var(--tinta-suave)" }}>ninguno</span>
                    ) : (
                      <span className="chips" style={{ gap: "0.3rem" }}>
                        {alteradas.map((l) => (
                          <span key={l.biomarcador.nombre} className={`nivel nivel--${l.nivel.toLowerCase()}`} style={{ textTransform: "none", letterSpacing: 0, whiteSpace: "nowrap" }}>
                            {l.biomarcador.nombre} {num(l.valor, 2)} {l.biomarcador.unidad}
                          </span>
                        ))}
                      </span>
                    )}
                  </td>
                  <td className="mono" style={{ fontSize: "0.8rem", whiteSpace: "nowrap" }}>
                    {c.reporte.icd10Detectados.join(", ") || " "}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Dominio compartido para comparaciones; exportado para que la vista de comparación lo reutilice. */
export { calcularDominio };
