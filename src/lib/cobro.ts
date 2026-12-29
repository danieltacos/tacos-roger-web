import type { ItemCarrito } from "./types";

/** Redondea a centavos (evita 0.1 + 0.2 = 0.30000000000000004). */
export const centavos = (n: number) => Math.round(n * 100) / 100;

/** "17", "17.5", "17,50" → número en centavos. null si está vacío; NaN si no es un monto. */
export function leerMonto(texto: string): number | null {
  const limpio = texto.trim().replace(",", ".");
  if (!limpio) return null;
  return /^(\d+(\.\d{0,2})?|\.\d{1,2})$/.test(limpio) ? centavos(Number(limpio)) : NaN;
}

const BILLETES = [50, 100, 200, 500];

/** Billetes sugeridos: solo los que cubren de más el total. */
export const billetesPara = (total: number) => BILLETES.filter((b) => b > total);

export interface InsumoReceta {
  producto_id: number;
  insumo_id: number;
  cantidad_usada: number;
  insumo: { nombre: string; unidad_medida: string; stock_actual: number } | null;
}

export interface AvisoInsumos {
  /** Stock en 0 o negativo: el número no es confiable, hay que contar. */
  faltaConteo: string[];
  /** Hay stock, pero menos de lo que usa este pedido. */
  noAlcanza: { nombre: string; unidad: string; hay: number; usa: number }[];
}

/** Insumos del pedido con problema de stock. Es solo informativo: nunca impide cobrar. */
export function revisarInsumos(items: ItemCarrito[], recetas: InsumoReceta[]): AvisoInsumos {
  const usoPorInsumo = new Map<number, { nombre: string; unidad: string; hay: number; usa: number }>();
  for (const item of items) {
    for (const r of recetas) {
      if (r.producto_id !== item.producto_id || !r.insumo) continue;
      const uso = usoPorInsumo.get(r.insumo_id) ?? {
        nombre: r.insumo.nombre,
        unidad: r.insumo.unidad_medida,
        hay: Number(r.insumo.stock_actual),
        usa: 0,
      };
      uso.usa = centavos(uso.usa + Number(r.cantidad_usada) * item.cantidad);
      usoPorInsumo.set(r.insumo_id, uso);
    }
  }
  const usos = [...usoPorInsumo.values()];
  return {
    faltaConteo: usos.filter((u) => u.hay <= 0).map((u) => u.nombre),
    noAlcanza: usos.filter((u) => u.hay > 0 && u.hay < u.usa),
  };
}
