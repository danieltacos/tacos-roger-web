import type { Insumo } from "./types";

export type EstadoStock = "bajo" | "conteo" | "bien";

/** En 0 o negativo no se sabe cuánto hay (falta conteo); "bajo" es que sí hay, pero llegó al mínimo. */
export function estadoStock(i: { stock_actual: number; stock_minimo: number }): EstadoStock {
  if (i.stock_actual <= 0) return "conteo";
  return i.stock_actual <= i.stock_minimo ? "bajo" : "bien";
}

const ORDEN: Record<EstadoStock, number> = { bajo: 0, conteo: 1, bien: 2 };

/** Primero los bajos, luego los que les falta conteo, luego los demás; los inactivos al final. */
export function ordenarInsumos(insumos: Insumo[]): Insumo[] {
  const lugar = (i: Insumo) => (i.activo ? ORDEN[estadoStock(i)] : 3);
  return [...insumos].sort((a, b) => lugar(a) - lugar(b) || a.nombre.localeCompare(b.nombre, "es"));
}

/** Texto para buscar sin importar mayúsculas ni acentos: "Limón" → "limon". */
export const sinAcentos = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
