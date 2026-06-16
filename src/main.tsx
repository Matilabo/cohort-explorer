import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./estilos.css";

/** En modo local, el worker de MSW debe estar listo antes de la primera query. */
async function prepararMocks(): Promise<void> {
  if (import.meta.env.VITE_USE_MOCKS === "false") return;
  const { worker } = await import("./mocks/browser");
  await worker.start({ onUnhandledRequest: "bypass", quiet: true });
}

function montar(): void {
  const raiz = document.getElementById("root");
  if (!raiz) throw new Error("No existe #root en el documento.");
  createRoot(raiz).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

prepararMocks()
  .then(montar)
  .catch((error: unknown) => {
    // Sin MSW no hay datos: mejor un mensaje claro que una pantalla en blanco.
    const raiz = document.getElementById("root");
    if (raiz) {
      raiz.textContent = `No se pudo iniciar la app: ${error instanceof Error ? error.message : String(error)}`;
    }
  });
