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

/** Identificador único del pedido (UUID v4). No usa crypto.randomUUID porque solo existe en https. */
export function nuevoPedidoId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * ¿La base rechazó el cobro con seguridad? (entonces no se guardó nada).
 * Cualquier otra falla deja la duda: la venta pudo registrarse aunque no llegara la respuesta.
 *
 * Al reintentar solo cuentan los errores de cobrar_venta, que primero busca si el pedido ya existe;
 * un permiso vencido, por ejemplo, no dice nada sobre el envío anterior.
 */
export function rechazoSeguro(codigo: string | undefined, esReintento: boolean): boolean {
  return (esReintento ? /^(P0001|2[23])/ : /^(P0001|2[23]|42|PGRST)/).test(codigo ?? "");
}
