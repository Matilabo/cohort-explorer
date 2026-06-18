import { CriteriaBuilder } from "@/components/CriteriaBuilder/CriteriaBuilder";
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

        <section className="panel">
          <h2>Resumen</h2>
          {resultado.cargandoCohorte ? <p>Calculando la cohorte…</p> : null}
          {resultado.errorCohorte ? <p>{resultado.errorCohorte.message}</p> : null}
          {resultado.cohorte ? <p>Casos en la cohorte: <b>{resultado.cohorte.total}</b></p> : null}
        </section>
      </main>
    </div>
  );
}
