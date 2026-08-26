/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";
import { existsSync, rmSync } from "node:fs";
import { resolve } from "node:path";

/**
 * La demo estática resuelve todo en memoria y nunca registra MSW, así que su
 * worker no tiene por qué viajar en dist/. En los demás builds se copia igual.
 */
function quitarWorkerMsw(): Plugin {
  let outDir = "dist";
  return {
    name: "quitar-worker-msw",
    apply: "build",
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      if (process.env.VITE_STATIC !== "true") return;
      const archivo = resolve(outDir, "mockServiceWorker.js");
      if (existsSync(archivo)) rmSync(archivo);
    },
  };
}

export default defineConfig({
  // Rutas relativas: la misma build sirve en la raíz o en /cohort-explorer/.
  base: "./",
  plugins: [react(), quitarWorkerMsw()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
