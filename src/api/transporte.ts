/**
 * Punto único por donde salen las peticiones de la capa de API.
 *
 * Por defecto es el `fetch` del navegador. La build estática (GitHub Pages)
 * instala en su lugar un transporte que resuelve todo en memoria, sin red y
 * sin service worker. `client.ts` y `gdc.ts` no se enteran de la diferencia.
 */

type Peticion = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

let transporte: Peticion | null = null;

export function instalarTransporte(fn: Peticion): void {
  transporte = fn;
}

export function solicitar(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return transporte ? transporte(input, init) : globalThis.fetch(input, init);
}
