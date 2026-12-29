import { centavos, rechazoSeguro } from "./cobro";
import { ZONA, diaDe, fechaCorta, hoy } from "./formato";
import { supabase } from "./supabase";
import type { Cuenta, ItemCarrito, Producto } from "./types";

/* ------------------------------------------------------------------ */
/* Lo guardado en la base (supabase/06_cuentas_abiertas.sql)            */
/* ------------------------------------------------------------------ */

/** Productos iguales con el mismo precio, aunque se hayan pedido en momentos distintos. */
export interface Grupo {
  clave: string;
  producto_id: number;
  nombre: string;
  precio: number;
  cantidad: number;
  renglones: { id: number; cantidad: number }[];
}

export function agrupar(cuenta: Cuenta): Grupo[] {
  const grupos = new Map<string, Grupo>();
  for (const r of [...cuenta.cuenta_producto].sort((a, b) => a.id - b.id)) {
    const precio = Number(r.precio);
    const clave = `${r.producto_id}@${precio}`;
    const g = grupos.get(clave) ?? {
      clave,
      producto_id: r.producto_id,
      nombre: r.producto?.nombre ?? "Producto eliminado",
      precio,
      cantidad: 0,
      renglones: [],
    };
    g.cantidad += r.cantidad;
    g.renglones.push({ id: r.id, cantidad: r.cantidad });
    grupos.set(clave, g);
  }
  return [...grupos.values()];
}

export const totalDe = (lineas: { precio: number; cantidad: number }[]) =>
  centavos(lineas.reduce((s, l) => s + Number(l.precio) * l.cantidad, 0));

export const piezasDe = (lineas: { cantidad: number }[]) => lineas.reduce((s, l) => s + l.cantidad, 0);

/** Elige `cantidad` piezas de un grupo, empezando por lo último que se pidió. */
export function elegirRenglones(g: Grupo, cantidad: number): { id: number; cantidad: number }[] {
  const elegidos: { id: number; cantidad: number }[] = [];
  for (const r of [...g.renglones].reverse()) {
    const n = Math.min(r.cantidad, cantidad);
    if (n > 0) elegidos.push({ id: r.id, cantidad: n });
    cantidad -= n;
  }
  return elegidos;
}

/** Cambia cuando cambia lo que hay en la cuenta (para notar cambios de otro celular). */
export const firmaDe = (c: Cuenta) =>
  JSON.stringify([c.mesa_id, c.numero, c.nota, agrupar(c).map((g) => [g.clave, g.cantidad]).sort()]);

/** "recién", "25 min", "1 h 20 min" o, si es de otro día, "desde 28 dic, 9:41 p.m." */
export function tiempoAbierta(abierta_en: string, ahora: number): string {
  if (deOtroDia(abierta_en)) {
    const hora = new Intl.DateTimeFormat("es-MX", { timeZone: ZONA, hour: "numeric", minute: "2-digit" });
    return `desde ${fechaCorta(diaDe(abierta_en))}, ${hora.format(new Date(abierta_en))}`;
  }
  const min = Math.max(0, Math.floor((ahora - Date.parse(abierta_en)) / 60_000));
  if (min < 1) return "recién abierta";
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

/** Quedó abierta de otro día. Pide además 6 horas: si se trabaja pasada la medianoche, no es un olvido. */
export const deOtroDia = (abierta_en: string) =>
  diaDe(abierta_en) < hoy() && Date.now() - Date.parse(abierta_en) > 6 * 60 * 60_000;

/* ------------------------------------------------------------------ */
/* Lo que falta guardar: vive en este celular hasta que se manda        */
/* ------------------------------------------------------------------ */

/** Una operación con todo lo necesario para repetirla idéntica si se corta la conexión. */
export interface Envio {
  fn: string;
  args: Record<string, unknown>;
  /** "guardar en la cuenta", "cobrar $85.00"… */
  titulo: string;
  luegoCobrar?: boolean;
}

export interface Borrador {
  items: ItemCarrito[];
  /** null = la nota no se ha tocado */
  nota: string | null;
  /** Se mandó y no se supo si quedó: no se edita nada hasta reintentar. */
  pendiente: Envio | null;
}

export const BORRADOR_VACIO: Borrador = { items: [], nota: null, pendiente: null };

/** Carrito de Ventas (para llevar). */
export const CLAVE_CARRITO = "tacos-roger:carrito";

const PREFIJO = "tacos-roger:mesa:";
const CLAVE_EMPLEADO = "tacos-roger:empleado";

/** Borrador de una cuenta que todavía no se abre. Las abiertas usan su id. */
export const claveNueva = (mesa: number, numero: number) => `nueva-${mesa}-${numero}`;

export function leerBorrador(clave: string): Borrador {
  try {
    return { ...BORRADOR_VACIO, ...JSON.parse(localStorage.getItem(PREFIJO + clave) ?? "{}") };
  } catch {
    return BORRADOR_VACIO;
  }
}

export function guardarBorrador(clave: string, b: Borrador) {
  try {
    if (b.items.length === 0 && !b.pendiente) localStorage.removeItem(PREFIJO + clave);
    else localStorage.setItem(PREFIJO + clave, JSON.stringify(b));
  } catch {
    /* sin almacenamiento disponible: el borrador solo vive en memoria */
  }
}

/** Suma unos productos a lo que falta guardar en otra cuenta. Si ya hay nota, se conserva y se le agrega la nueva. */
export function sumarABorrador(clave: string, items: ItemCarrito[], nota: string | null, notaGuardada: string | null = null) {
  const b = leerBorrador(clave);
  const juntos = [...b.items];
  for (const i of items) {
    const n = juntos.findIndex((x) => x.producto_id === i.producto_id);
    if (n < 0) juntos.push(i);
    else juntos[n] = { ...juntos[n], cantidad: juntos[n].cantidad + i.cantidad };
  }
  guardarBorrador(clave, { ...b, items: juntos, nota: nota?.trim() ? unirNotas(b.nota ?? notaGuardada, nota) : b.nota });
}

const unirNotas = (a: string | null, b: string) => (a?.trim() ? `${a.trim()} / ${b.trim()}` : b.trim()).slice(0, 140);

/** Último empleado que se eligió en este celular, para no pedirlo cada vez. */
export function leerEmpleado(): number | null {
  try {
    return Number(localStorage.getItem(CLAVE_EMPLEADO)) || null;
  } catch {
    return null;
  }
}

export function recordarEmpleado(id: number | null) {
  try {
    if (id) localStorage.setItem(CLAVE_EMPLEADO, String(id));
  } catch {
    /* no es indispensable */
  }
}

export function agregarItem(items: ItemCarrito[], p: Pick<Producto, "id" | "nombre" | "precio">): ItemCarrito[] {
  const ya = items.find((i) => i.producto_id === p.id);
  if (ya) return items.map((i) => (i === ya ? { ...i, cantidad: i.cantidad + 1 } : i));
  const precio = Number(p.precio);
  return [...items, { producto_id: p.id, nombre: p.nombre, precio, precio_catalogo: precio, cantidad: 1 }];
}

/** Al llegar a cero, el producto se quita. */
export const cambiarItem = (items: ItemCarrito[], id: number, delta: number) =>
  items.map((i) => (i.producto_id === id ? { ...i, cantidad: i.cantidad + delta } : i)).filter((i) => i.cantidad > 0);

/* ------------------------------------------------------------------ */
/* Mandar a la base                                                     */
/* ------------------------------------------------------------------ */

const ESPERA_MS = 15_000;

export type Respuesta =
  | { tipo: "ok"; data: unknown }
  | { tipo: "corte" }
  | { tipo: "error"; error: { message: string; code?: string; hint?: string | null } };

/**
 * Manda un envío. "corte" = no se sabe si la base lo aplicó: hay que repetirlo
 * con los mismos datos; por su identificador, nunca se aplica dos veces.
 */
export async function mandar(e: Envio, esReintento: boolean): Promise<Respuesta> {
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), ESPERA_MS);
  const { data, error } = await supabase.rpc(e.fn, e.args).abortSignal(corte.signal);
  clearTimeout(reloj);
  if (!error) return { tipo: "ok", data };
  return rechazoSeguro(error.code, esReintento) ? { tipo: "error", error } : { tipo: "corte" };
}
