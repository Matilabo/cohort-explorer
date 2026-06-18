import { useId } from "react";

/**
 * La "tira de intervalo": el elemento visual propio de la app. Dibuja el
 * rango de referencia del catálogo como banda y, encima, el IQR (p25–p75)
 * y la mediana de la cohorte. Varias tiras en la misma fila comparten
 * escala, así la comparación entre cohortes es directa.
 */

export interface DatosTira {
  rangoRef: { min: number; max: number };
  p25: number | null;
  mediana: number | null;
  p75: number | null;
  min: number | null;
  max: number | null;
}

interface Props extends DatosTira {
  color?: string;
  /** Dominio compartido; si no se pasa se calcula desde los datos. */
  dominio?: [number, number];
  unidad: string;
  etiqueta: string;
  compacta?: boolean;
}

export function calcularDominio(tiras: readonly DatosTira[]): [number, number] {
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  for (const t of tiras) {
    for (const v of [t.rangoRef.min, t.rangoRef.max, t.min, t.max]) {
      if (v === null) continue;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [0, 1];
  const margen = (hi - lo || 1) * 0.06;
  return [Math.max(0, lo - margen), hi + margen];
}

const ANCHO = 300;

export function TiraIntervalo({ rangoRef, p25, mediana, p75, min, max, color = "var(--hematoxilina)", dominio, unidad, etiqueta, compacta }: Props) {
  const id = useId();
  const [d0, d1] = dominio ?? calcularDominio([{ rangoRef, p25, mediana, p75, min, max }]);
  const x = (v: number) => ((v - d0) / (d1 - d0 || 1)) * ANCHO;
  const alto = compacta ? 22 : 28;
  const cy = alto / 2;

  const fmt = (v: number | null) => (v === null ? " " : v.toLocaleString("es-AR", { maximumFractionDigits: 2 }));
  const descripcion =
    mediana === null
      ? `${etiqueta}: sin lecturas. Referencia ${fmt(rangoRef.min)}–${fmt(rangoRef.max)} ${unidad}.`
      : `${etiqueta}: mediana ${fmt(mediana)} ${unidad}, rango intercuartil ${fmt(p25)} a ${fmt(p75)}, referencia ${fmt(rangoRef.min)}–${fmt(rangoRef.max)}.`;

  return (
    <svg
      className={`tira${compacta ? " tira--comparar" : ""}`}
      viewBox={`0 0 ${ANCHO} ${alto}`}
      preserveAspectRatio="none"
      role="img"
      aria-labelledby={id}
    >
      <title id={id}>{descripcion}</title>
      {/* Eje */}
      <line x1={0} x2={ANCHO} y1={cy} y2={cy} stroke="var(--linea)" strokeWidth={1} />
      {/* Banda de referencia */}
      <rect
        x={x(rangoRef.min)}
        y={cy - (compacta ? 6 : 8)}
        width={Math.max(1, x(rangoRef.max) - x(rangoRef.min))}
        height={compacta ? 12 : 16}
        fill="var(--nivel-normal-claro)"
        stroke="var(--nivel-normal)"
        strokeOpacity={0.35}
      />
      {mediana !== null && (
        <>
          {/* Bigotes min–max */}
          {min !== null && max !== null && (
            <line x1={x(min)} x2={x(max)} y1={cy} y2={cy} stroke={color} strokeWidth={1} strokeOpacity={0.5} />
          )}
          {/* IQR */}
          {p25 !== null && p75 !== null && (
            <rect x={x(p25)} y={cy - 4} width={Math.max(2, x(p75) - x(p25))} height={8} fill={color} fillOpacity={0.55} rx={1} />
          )}
          {/* Mediana */}
          <line x1={x(mediana)} x2={x(mediana)} y1={cy - (compacta ? 8 : 10)} y2={cy + (compacta ? 8 : 10)} stroke={color} strokeWidth={2.5} />
        </>
      )}
    </svg>
  );
}
