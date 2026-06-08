import { useState } from "react";
import casosJson from "./fixtures/pipeline_output.json";
import catalogoJson from "./fixtures/biomarker_catalog.json";

type Nivel = "bajo" | "normal" | "alto";

interface Lectura {
  nombre_biomarcador: string;
  valor_biomarcador: number;
  nivel_biomarcador: Nivel;
}

interface Caso {
  case_id: string;
  submitter_id: string;
  project_id: string;
  biomarcadores: Lectura[];
  report: string;
  context_used: string;
}

interface Definicion {
  nombre_biomarcador: string;
  unidad: string;
  rango: { min: number; max: number };
}

const casos = casosJson as Caso[];
const catalogo = catalogoJson as Definicion[];

const proyectos = [...new Set(casos.map((c) => c.project_id))];

function buscarLectura(caso: Caso, nombre: string): Lectura | undefined {
  return caso.biomarcadores.find((b) => b.nombre_biomarcador === nombre);
}

export default function App() {
  const [biomarcador, setBiomarcador] = useState("Proteína C reactiva");
  const [nivel, setNivel] = useState<Nivel>("alto");
  const [proyecto, setProyecto] = useState("todos");
  const [casoAbierto, setCasoAbierto] = useState<Caso | null>(null);

  // Un solo criterio: un biomarcador con un nivel. Sin AND ni OR.
  const encontrados = casos.filter((caso) => {
    if (proyecto !== "todos" && caso.project_id !== proyecto) return false;
    const lectura = buscarLectura(caso, biomarcador);
    return lectura !== undefined && lectura.nivel_biomarcador === nivel;
  });

  const valores = encontrados.map((c) => buscarLectura(c, biomarcador)?.valor_biomarcador ?? 0);
  const promedio = valores.length > 0 ? valores.reduce((a, b) => a + b, 0) / valores.length : 0;

  const definicion = catalogo.find((b) => b.nombre_biomarcador === biomarcador);

  return (
    <div>
      <h1>Cohort Explorer</h1>
      <p>Datos del pipeline BioRAG. {casos.length} casos en total.</p>

      <div className="filtros">
        <label>
          Biomarcador:
          <select value={biomarcador} onChange={(e) => setBiomarcador(e.target.value)}>
            {catalogo.map((b) => (
              <option key={b.nombre_biomarcador} value={b.nombre_biomarcador}>
                {b.nombre_biomarcador}
              </option>
            ))}
          </select>
        </label>

        <label>
          Nivel:
          <select value={nivel} onChange={(e) => setNivel(e.target.value as Nivel)}>
            <option value="bajo">bajo</option>
            <option value="normal">normal</option>
            <option value="alto">alto</option>
          </select>
        </label>

        <label>
          Proyecto:
          <select value={proyecto} onChange={(e) => setProyecto(e.target.value)}>
            <option value="todos">todos</option>
            {proyectos.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
      </div>

      <p>
        Casos encontrados: <b>{encontrados.length}</b>
        {encontrados.length > 0 && definicion ? (
          <span>
            {" · "}promedio de {biomarcador}: {promedio.toFixed(2)} {definicion.unidad} (rango normal{" "}
            {definicion.rango.min} a {definicion.rango.max})
          </span>
        ) : null}
      </p>

      <table>
        <thead>
          <tr>
            <th>Paciente</th>
            <th>Proyecto</th>
            <th>Valor</th>
            <th>Reporte</th>
          </tr>
        </thead>
        <tbody>
          {encontrados.slice(0, 25).map((caso) => (
            <tr key={caso.case_id}>
              <td>{caso.submitter_id}</td>
              <td>{caso.project_id}</td>
              <td>{buscarLectura(caso, biomarcador)?.valor_biomarcador}</td>
              <td>
                <button type="button" onClick={() => setCasoAbierto(caso)}>
                  ver
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {encontrados.length > 25 ? <p>(se muestran los primeros 25)</p> : null}

      {casoAbierto !== null ? (
        <div>
          <h2>Reporte de {casoAbierto.submitter_id}</h2>
          <button type="button" onClick={() => setCasoAbierto(null)}>
            cerrar
          </button>
          <pre>{casoAbierto.report}</pre>
        </div>
      ) : null}
    </div>
  );
}
