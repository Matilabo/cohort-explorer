import { useState } from "react";
import casos from "./datos/pipeline_output.json";
import catalogo from "./datos/biomarker_catalog.json";

// Lista de proyectos que aparecen en los datos.
const proyectos = [];
for (const caso of casos) {
  if (!proyectos.includes(caso.project_id)) {
    proyectos.push(caso.project_id);
  }
}

// Busca la lectura de un biomarcador dentro de un caso.
function buscarLectura(caso, nombre) {
  return caso.biomarcadores.find((b) => b.nombre_biomarcador === nombre);
}

export default function App() {
  const [biomarcador, setBiomarcador] = useState("Proteína C reactiva");
  const [nivel, setNivel] = useState("alto");
  const [proyecto, setProyecto] = useState("todos");
  const [casoAbierto, setCasoAbierto] = useState(null);

  // Un solo criterio: un biomarcador con un nivel. Sin AND ni OR.
  const encontrados = casos.filter((caso) => {
    if (proyecto !== "todos" && caso.project_id !== proyecto) {
      return false;
    }
    const lectura = buscarLectura(caso, biomarcador);
    return lectura !== undefined && lectura.nivel_biomarcador === nivel;
  });

  // Promedio del biomarcador elegido dentro del grupo.
  let suma = 0;
  for (const caso of encontrados) {
    suma = suma + buscarLectura(caso, biomarcador).valor_biomarcador;
  }
  const promedio = encontrados.length > 0 ? suma / encontrados.length : 0;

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
          <select value={nivel} onChange={(e) => setNivel(e.target.value)}>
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
        {encontrados.length > 0 ? (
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
              <td>{buscarLectura(caso, biomarcador).valor_biomarcador}</td>
              <td>
                <button onClick={() => setCasoAbierto(caso)}>ver</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {encontrados.length > 25 ? <p>(se muestran los primeros 25)</p> : null}

      {casoAbierto !== null ? (
        <div>
          <h2>Reporte de {casoAbierto.submitter_id}</h2>
          <button onClick={() => setCasoAbierto(null)}>cerrar</button>
          <pre>{casoAbierto.report}</pre>
        </div>
      ) : null}
    </div>
  );
}
