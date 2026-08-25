import { useId, useState, type KeyboardEvent } from "react";
import { CohortSummary } from "@/components/CohortSummary/CohortSummary";
import { DialogoCaso } from "@/components/CohortSummary/DialogoCaso";
import { ComparisonView } from "@/components/Comparison/ComparisonView";
import { CriteriaBuilder } from "@/components/CriteriaBuilder/CriteriaBuilder";
import { SavedCohorts } from "@/components/SavedCohorts/SavedCohorts";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { Esqueleto, EstadoError } from "@/components/ui/Estados";
import { useBiomarkerCatalog } from "@/hooks/useBiomarkerCatalog";
import { useCohortQuery } from "@/hooks/useCohortQuery";
import { useCohortStore } from "@/store/cohortStore";

type Vista = "explorar" | "comparar";
const VISTAS: Array<{ id: Vista; etiqueta: string }> = [
  { id: "explorar", etiqueta: "Explorar" },
  { id: "comparar", etiqueta: "Comparar" },
];

const ESTATICO = import.meta.env.VITE_STATIC === "true";
const USANDO_MOCKS = !ESTATICO && import.meta.env.VITE_USE_MOCKS !== "false";
const SIN_RED = ESTATICO || USANDO_MOCKS;
const ETIQUETA_MODO = ESTATICO ? "demo estática" : USANDO_MOCKS ? "datos locales (MSW)" : "GDC en vivo";

export default function App() {
  const [vista, setVista] = useState<Vista>("explorar");
  const tabsId = useId();

  function teclasTabs(e: KeyboardEvent<HTMLButtonElement>) {
    const i = VISTAS.findIndex((v) => v.id === vista);
    let siguiente = i;
    if (e.key === "ArrowRight") siguiente = (i + 1) % VISTAS.length;
    else if (e.key === "ArrowLeft") siguiente = (i - 1 + VISTAS.length) % VISTAS.length;
    else if (e.key === "Home") siguiente = 0;
    else if (e.key === "End") siguiente = VISTAS.length - 1;
    else return;
    e.preventDefault();
    const v = VISTAS[siguiente];
    if (!v) return;
    setVista(v.id);
    document.getElementById(`${tabsId}-tab-${v.id}`)?.focus();
  }

  return (
    <div className="app">
      <header className="cabecera">
        <div className="cabecera__marca">
          <h1>Explorador de cohortes</h1>
          <small>BioRAG · GDC</small>
        </div>
        <div className="tabs" role="tablist" aria-label="Vistas">
          {VISTAS.map((v) => (
            <button
              key={v.id}
              id={`${tabsId}-tab-${v.id}`}
              type="button"
              role="tab"
              className="tab"
              aria-selected={vista === v.id}
              aria-controls={`${tabsId}-panel-${v.id}`}
              tabIndex={vista === v.id ? 0 : -1}
              onClick={() => setVista(v.id)}
              onKeyDown={teclasTabs}
            >
              {v.etiqueta}
            </button>
          ))}
        </div>
        <span className={`cabecera__modo${SIN_RED ? "" : " cabecera__modo--vivo"}`}>{ETIQUETA_MODO}</span>
      </header>

      <main id={`${tabsId}-panel-${vista}`} role="tabpanel" aria-labelledby={`${tabsId}-tab-${vista}`} className={`principal${vista === "comparar" ? " principal--comparar" : ""}`}>
        {vista === "explorar" ? <Explorador onComparar={() => setVista("comparar")} /> : (
          <ErrorBoundary>
            <ComparisonView onVolver={() => setVista("explorar")} />
          </ErrorBoundary>
        )}
      </main>
      <DialogoCaso />
    </div>
  );
}

function Explorador({ onComparar }: { onComparar: () => void }) {
  const catalogoQ = useBiomarkerCatalog();
  const borrador = useCohortStore((s) => s.borrador);
  const resultado = useCohortQuery(borrador, catalogoQ.isSuccess);

  if (catalogoQ.error) {
    return (
      <div style={{ gridColumn: "1 / -1" }}>
        <EstadoError titulo="No se pudo cargar el catálogo de biomarcadores del pipeline" error={catalogoQ.error} onReintentar={() => void catalogoQ.refetch()} />
      </div>
    );
  }

  if (catalogoQ.isPending) {
    return (
      <>
        <section className="panel" aria-busy="true" aria-label="Cargando definición">
          <div className="panel__cuerpo" style={{ paddingTop: "1rem" }}>
            <Esqueleto lineas={5} />
          </div>
        </section>
        <section className="panel" aria-busy="true" aria-label="Cargando resumen">
          <div className="panel__cuerpo" style={{ paddingTop: "1rem" }}>
            <Esqueleto lineas={7} alto="1.6rem" />
          </div>
        </section>
        <div />
      </>
    );
  }

  return (
    <>
      <ErrorBoundary titulo="El constructor de criterios falló">
        <CriteriaBuilder catalogo={catalogoQ.data} />
      </ErrorBoundary>
      <div>
        <ErrorBoundary titulo="El resumen falló">
          <CohortSummary resultado={resultado} />
        </ErrorBoundary>
      </div>
      <ErrorBoundary titulo="Las cohortes guardadas fallaron">
        <SavedCohorts onComparar={onComparar} />
      </ErrorBoundary>
    </>
  );
}
