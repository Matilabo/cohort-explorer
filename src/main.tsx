import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles/global.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Errores y reintentos se deciden por query; aquí solo el comportamiento global.
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

/** Los datos deben estar disponibles antes de la primera query. */
async function prepararDatos(): Promise<void> {
  // Build estática (GitHub Pages): todo en memoria, sin service worker.
  if (import.meta.env.VITE_STATIC === "true") {
    const { instalarTransporteLocal } = await import("./api/static/transporteLocal");
    instalarTransporteLocal();
    return;
  }
  if (import.meta.env.VITE_USE_MOCKS === "false") return;
  const { worker } = await import("./mocks/browser");
  await worker.start({ onUnhandledRequest: "bypass", quiet: true });
}

function montar(): void {
  const raiz = document.getElementById("root");
  if (!raiz) throw new Error("No existe #root en el documento.");
  createRoot(raiz).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  );
}

prepararDatos()
  .then(montar)
  .catch((error: unknown) => {
    // Sin datos no hay app: mejor un mensaje claro que una pantalla en blanco.
    const raiz = document.getElementById("root");
    if (raiz) {
      raiz.textContent = `No se pudo iniciar la app: ${error instanceof Error ? error.message : String(error)}`;
    }
  });
