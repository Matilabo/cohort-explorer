import { CohortSummary } from "@/components/CohortSummary/CohortSummary";
import { DialogoCaso } from "@/components/CohortSummary/DialogoCaso";
import { CriteriaBuilder } from "@/components/CriteriaBuilder/CriteriaBuilder";
import { SavedCohorts } from "@/components/SavedCohorts/SavedCohorts";
import { useBiomarkerCatalog } from "@/hooks/useBiomarkerCatalog";
import { useCohortQuery } from "@/hooks/useCohortQuery";
import { useCohortStore } from "@/store/cohortStore";

export default function App() {
  const catalogoQ = useBiomarkerCatalog();
  const borrador = useCohortStore((s) => s.borrador);
  const resultado = useCohortQuery(borrador, catalogoQ.isSuccess);

  return (
    <div className="app">
      <header className="cabecera">
        <div className="cabecera__marca">
          <h1>Explorador de cohortes</h1>
          <small>BioRAG · GDC</small>
        </div>
      </header>

      <main className="principal">
        {catalogoQ.error ? <p>No se pudo cargar el catálogo de biomarcadores del pipeline.</p> : null}
        {catalogoQ.isPending ? <p>Cargando el catálogo…</p> : null}
        {catalogoQ.data ? <CriteriaBuilder catalogo={catalogoQ.data} /> : null}

        <div>
          <CohortSummary resultado={resultado} />
        </div>

        {/* La vista de comparación todavía no existe. */}
        <SavedCohorts onComparar={() => undefined} />
      </main>
      <DialogoCaso />
    </div>
  );
}
