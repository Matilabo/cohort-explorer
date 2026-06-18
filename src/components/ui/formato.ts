/** Formateadores compartidos. Locale es-AR: coma decimal, punto de miles. */

export function num(v: number | null | undefined, decimales = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return " ";
  return v.toLocaleString("es-AR", { maximumFractionDigits: decimales, minimumFractionDigits: 0 });
}

export function pct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return " ";
  return `${v.toLocaleString("es-AR", { maximumFractionDigits: 0 })} %`;
}

export function entero(v: number | null | undefined): string {
  if (v === null || v === undefined) return " ";
  return v.toLocaleString("es-AR");
}
