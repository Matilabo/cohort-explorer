import type { ReactNode } from "react";

interface ErrorProps {
  titulo: string;
  error: unknown;
  onReintentar?: () => void;
}

/** Convierte cualquier `unknown` lanzado en un mensaje mostrable. */
export function mensajeDe(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Error desconocido.";
}

export function EstadoError({ titulo, error, onReintentar }: ErrorProps) {
  return (
    <div className="estado estado--error" role="alert">
      <p className="estado__titulo">{titulo}</p>
      <p>{mensajeDe(error)}</p>
      {onReintentar && (
        <button type="button" className="btn btn--chico" onClick={onReintentar}>
          Reintentar
        </button>
      )}
    </div>
  );
}

export function EstadoVacio({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="estado estado--vacio">
      <p className="estado__titulo">{titulo}</p>
      {children && <p>{children}</p>}
    </div>
  );
}

export function Esqueleto({ lineas = 3, alto = "1.2em" }: { lineas?: number; alto?: string }) {
  return (
    <div aria-hidden="true" style={{ display: "grid", gap: "0.5rem" }}>
      {Array.from({ length: lineas }, (_, i) => (
        <div key={i} className="esqueleto" style={{ height: alto, width: `${100 - (i % 3) * 12}%` }} />
      ))}
    </div>
  );
}

export function CargandoInline({ texto }: { texto: string }) {
  return (
    <span className="cargando-inline" role="status">
      <span className="spinner" aria-hidden="true" />
      {texto}
    </span>
  );
}
