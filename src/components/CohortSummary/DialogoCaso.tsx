import { useEffect, useRef } from "react";
import { EstadoError, Esqueleto } from "@/components/ui/Estados";
import { num } from "@/components/ui/formato";
import { useCaseDetail } from "@/hooks/useCaseDetail";
import { useCohortStore } from "@/store/cohortStore";

/**
 * Diálogo nativo (<dialog>): foco atrapado, Escape y backdrop gratis, y el
 * resto de la página queda inerte sin ARIA a mano.
 */
export function DialogoCaso() {
  const caseId = useCohortStore((s) => s.casoAbierto);
  const abrirCaso = useCohortStore((s) => s.abrirCaso);
  const ref = useRef<HTMLDialogElement>(null);
  const { data, isPending, error, refetch } = useCaseDetail(caseId);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (caseId && !d.open) d.showModal();
    if (!caseId && d.open) d.close();
  }, [caseId]);

  const caso = data?.caso;

  return (
    <dialog ref={ref} className="dialogo" aria-labelledby="dialogo-caso-titulo" onClose={() => abrirCaso(null)}>
      <div className="dialogo__cab">
        <h2 id="dialogo-caso-titulo">{caso ? `Caso ${caso.submitterId}` : "Caso"}</h2>
        <button type="button" className="btn btn--chico" onClick={() => abrirCaso(null)}>
          Cerrar
        </button>
      </div>
      <div className="dialogo__cuerpo" style={{ display: "grid", gap: "1rem" }}>
        {caseId && error ? (
          <EstadoError titulo="No se pudo cargar el caso" error={error} onReintentar={() => void refetch()} />
        ) : caseId && isPending ? (
          <Esqueleto lineas={8} />
        ) : caseId && !caso ? (
          <p>El pipeline no tiene salida para este caso.</p>
        ) : caso ? (
          <>
            <dl className="datos">
              <dt>case_id</dt>
              <dd className="mono">{caso.caseId}</dd>
              <dt>Proyecto</dt>
              <dd className="mono">{caso.proyecto}</dd>
              <dt>ICD-10 en el reporte</dt>
              <dd className="mono">{caso.reporte.icd10Detectados.join(", ") || " "}</dd>
            </dl>
            <table className="tabla">
              <caption className="oculto-visual">Lecturas enviadas al pipeline</caption>
              <thead>
                <tr>
                  <th scope="col">Biomarcador</th>
                  <th scope="col" className="num">
                    valor
                  </th>
                  <th scope="col">nivel</th>
                  <th scope="col" className="num">
                    referencia
                  </th>
                </tr>
              </thead>
              <tbody>
                {caso.lecturas.map((l) => (
                  <tr key={l.biomarcador.nombre}>
                    <td>{l.biomarcador.nombre}</td>
                    <td className="num">
                      {num(l.valor, 2)} {l.biomarcador.unidad}
                    </td>
                    <td>
                      <span className={`nivel nivel--${l.nivel.toLowerCase()}`}>{l.nivel.toLowerCase()}</span>
                    </td>
                    <td className="num">
                      {l.biomarcador.rango.min}–{l.biomarcador.rango.max}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div>
              <p className="eyebrow" style={{ marginBottom: "0.4rem" }}>
                Reporte generado (generar_reporte → report)
              </p>
              <pre className="reporte">{caso.reporte.texto}</pre>
            </div>
            <details>
              <summary>Contexto recuperado por el RAG (context_used)</summary>
              <pre className="reporte" style={{ marginTop: "0.5rem" }}>
                {caso.reporte.contextoUsado}
              </pre>
            </details>
          </>
        ) : null}
      </div>
    </dialog>
  );
}
