export type Rol = "admin" | "cajero";

export interface Perfil {
  id: string;
  email: string | null;
  nombre: string | null;
  rol: Rol;
}

export interface Categoria {
  id: number;
  nombre: string;
  activo: boolean;
}

export interface Producto {
  id: number;
  nombre: string;
  precio: number;
  categoria_id: number | null;
  imagen_url: string | null;
  activo: boolean;
  categoria?: { nombre: string } | null;
}

/** El costo va aparte (src/lib/costos.ts) porque solo lo ve el administrador. */
export interface Insumo {
  id: number;
  nombre: string;
  unidad_medida: string;
  stock_actual: number;
  stock_minimo: number;
  activo: boolean;
}

export interface Empleado {
  id: number;
  nombre: string;
  activo: boolean;
}

export interface LineaReceta {
  insumo_id: number;
  cantidad_usada: number;
  insumo: { nombre: string; unidad_medida: string } | null;
}

export type MetodoPago = "efectivo" | "tarjeta" | "transferencia";

export const METODOS_PAGO: { valor: MetodoPago; etiqueta: string }[] = [
  { valor: "efectivo", etiqueta: "Efectivo" },
  { valor: "tarjeta", etiqueta: "Tarjeta" },
  { valor: "transferencia", etiqueta: "Transferencia" },
];

export const etiquetaPago = (v: string) => METODOS_PAGO.find((m) => m.valor === v)?.etiqueta ?? v;

/** Tablas de supabase/06_cuentas_abiertas.sql */
export interface Mesa {
  id: number;
  nombre: string;
  max_cuentas: number; // 2 = se puede dividir
}

export interface Cuenta {
  id: string;
  mesa_id: number;
  numero: number;
  nota: string | null;
  empleado_id: number;
  abierta_en: string;
  empleado: { nombre: string } | null;
  cuenta_producto: {
    id: number;
    producto_id: number;
    cantidad: number;
    precio: number;
    producto: { nombre: string } | null;
  }[];
}

export type Servicio = "mesa" | "llevar";

export interface ItemCarrito {
  producto_id: number;
  nombre: string;
  precio: number; // editable por venta
  precio_catalogo: number;
  cantidad: number;
}

/** Respuesta de cobrar_venta (supabase/03_unificar_apps.sql) */
export interface VentaCobrada {
  venta_id: number;
  total: number;
  efectivo_recibido: number | null;
  repetida: boolean; // el pedido ya se había registrado antes
}

export interface FilaReporteDia {
  dia: string; // YYYY-MM-DD
  total: number;
  num_ventas: number;
  costo: number;
  ganancia: number;
}

export interface FilaReporteProducto {
  producto_id: number;
  nombre: string;
  cantidad: number;
  importe: number;
}

/** Respuesta de reporte_metodos_pago (supabase/03_unificar_apps.sql) */
export interface FilaReporteMetodo {
  metodo_pago: string;
  num_ventas: number;
  total: number;
}

/** Respuesta de reporte_categorias (supabase/03_unificar_apps.sql) */
export interface FilaReporteCategoria {
  categoria_id: number;
  nombre: string;
  cantidad: number;
  importe: number;
}

export interface VentaConDetalle {
  id: number;
  fecha: string;
  total: number;
  metodo_pago: MetodoPago;
  cancelada: boolean;
  empleado: { nombre: string } | null;
  detalle_venta: {
    id: number;
    cantidad: number;
    subtotal: number;
    producto: { nombre: string } | null;
  }[];
}

/** Fila del historial. servicio y mesa vienen vacíos en ventas anteriores a la migración 03. */
export interface VentaHistorial {
  id: number;
  fecha: string;
  total: number;
  metodo_pago: MetodoPago;
  cancelada: boolean;
  servicio: Servicio | null;
  mesa: number | null;
  empleado: { nombre: string } | null;
  detalle_venta: { cantidad: number }[];
}

export interface VentaTicket extends Omit<VentaHistorial, "detalle_venta"> {
  cancelada_en: string | null;
  nota: string | null;
  efectivo_recibido: number | null;
  detalle_venta: { id: number; cantidad: number; subtotal: number; producto: { nombre: string } | null }[];
}

/** `mesas` puede ser null mientras carga: se ve el número en lugar del nombre. */
export const etiquetaServicio = (v: { servicio: Servicio | null; mesa: number | null }, mesas: Mesa[] | null) =>
  v.servicio === "mesa" ? (mesas?.find((m) => m.id === v.mesa)?.nombre ?? `Mesa ${v.mesa}`) : "Para llevar";

export interface Movimiento {
  id: number;
  tipo: "entrada" | "salida";
  cantidad: number;
  fecha: string;
  nota: string | null;
  venta_id: number | null;
}
