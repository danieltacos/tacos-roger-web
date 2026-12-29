import { diaDe, hoy } from "./formato";

/**
 * Modo demo (npm run demo): datos inventados que viven en memoria.
 * `fetchDemo` reemplaza al fetch de Supabase y NUNCA usa la red, así que es
 * imposible registrar una venta real. Al recargar la página, todo se reinicia.
 */

const categorias = [
  { id: 1, nombre: "Bebidas", activo: true },
  { id: 2, nombre: "Tacos", activo: true },
];
const productos = [
  { id: 1, nombre: "Taco de bistec", precio: 17, categoria_id: 2 },
  { id: 2, nombre: "Taco de adobada", precio: 17, categoria_id: 2 },
  { id: 3, nombre: "Quesadilla", precio: 25, categoria_id: 2 },
  { id: 4, nombre: "Refresco 355 ml", precio: 25, categoria_id: 1 },
].map((p) => ({ ...p, imagen_url: null, activo: true, categoria: { nombre: p.categoria_id === 1 ? "Bebidas" : "Tacos" } }));
const empleados = [
  { id: 1, nombre: "Empleado de prueba 1", activo: true },
  { id: 2, nombre: "Empleado de prueba 2", activo: true },
];
// Uno en negativo, uno en cero, uno que se acaba pronto y uno de sobra
const insumos = [
  { id: 1, nombre: "Bistec", unidad_medida: "kg", stock_actual: -4.5, stock_minimo: 3, costo_unitario: 180, activo: true },
  { id: 2, nombre: "Adobada", unidad_medida: "kg", stock_actual: 0, stock_minimo: 3, costo_unitario: 150, activo: true },
  { id: 3, nombre: "Queso", unidad_medida: "kg", stock_actual: 0.1, stock_minimo: 1, costo_unitario: 160, activo: true },
  { id: 4, nombre: "Tortilla", unidad_medida: "kg", stock_actual: 50, stock_minimo: 5, costo_unitario: 25, activo: true },
];
const recetas = [
  { producto_id: 1, insumo_id: 1, cantidad_usada: 0.03 },
  { producto_id: 1, insumo_id: 4, cantidad_usada: 0.05 },
  { producto_id: 2, insumo_id: 2, cantidad_usada: 0.03 },
  { producto_id: 2, insumo_id: 4, cantidad_usada: 0.05 },
  { producto_id: 3, insumo_id: 3, cantidad_usada: 0.04 },
];
const perfiles = [
  { id: "00000000-0000-4000-8000-000000000001", email: "admin@demo.mx", nombre: "Admin de prueba", rol: "admin" },
  { id: "00000000-0000-4000-8000-000000000002", email: "cajero@demo.mx", nombre: "Cajero de prueba", rol: "cajero" },
];

interface VentaDemo {
  id: number;
  fecha: string;
  total: number;
  metodo_pago: string;
  cancelada: boolean;
  cancelada_en: string | null;
  servicio: string | null;
  mesa: number | null;
  nota: string | null;
  efectivo_recibido: number | null;
  pedido_id: string | null;
  empleado: { nombre: string };
  detalle_venta: { id: number; cantidad: number; subtotal: number; producto: { nombre: string }; producto_id: number }[];
}

const ventas: VentaDemo[] = [];

function agregarVenta(items: CuerpoCobro["p_items"], datos: Partial<VentaDemo>): VentaDemo {
  const venta: VentaDemo = {
    id: ventas.length + 1,
    fecha: new Date().toISOString(),
    total: items.reduce((s, i) => s + i.cantidad * i.precio, 0),
    metodo_pago: "efectivo",
    cancelada: false,
    cancelada_en: null,
    servicio: null,
    mesa: null,
    nota: null,
    efectivo_recibido: null,
    pedido_id: null,
    empleado: { nombre: empleados[0].nombre },
    detalle_venta: items.map((i, n) => ({
      id: n + 1,
      cantidad: i.cantidad,
      subtotal: i.cantidad * i.precio,
      producto_id: i.producto_id,
      producto: { nombre: productos.find((p) => p.id === i.producto_id)?.nombre ?? "" },
    })),
    ...datos,
  };
  ventas.push(venta);
  return venta;
}

// 60 ventas de días anteriores (sin servicio, como las de antes de la migración 03) y 3 de hoy
const haceMinutos = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
for (let n = 60; n > 0; n--)
  agregarVenta([{ producto_id: (n % 4) + 1, cantidad: (n % 3) + 1, precio: productos[n % 4].precio }], {
    fecha: haceMinutos(60 * 24 + n * 200),
    metodo_pago: ["efectivo", "tarjeta", "transferencia"][n % 3],
  });
agregarVenta([{ producto_id: 1, cantidad: 4, precio: 17 }, { producto_id: 4, cantidad: 2, precio: 25 }], {
  fecha: haceMinutos(3),
  servicio: "mesa",
  mesa: 2,
  nota: "Uno sin cebolla",
  efectivo_recibido: 200,
});
agregarVenta([{ producto_id: 3, cantidad: 1, precio: 25 }], {
  fecha: haceMinutos(2),
  servicio: "llevar",
  cancelada: true,
  cancelada_en: haceMinutos(1),
});
agregarVenta([{ producto_id: 2, cantidad: 3, precio: 17 }], { fecha: haceMinutos(1), servicio: "llevar", metodo_pago: "tarjeta" });

const json = (datos: unknown, status = 200) =>
  new Response(JSON.stringify(datos), { status, headers: { "Content-Type": "application/json" } });
const rechazar = (message: string) => json({ code: "P0001", message, details: null, hint: null }, 400);

function iniciarSesion(email: string) {
  // Un correo con "cajero" entra como cajero; cualquier otro, como admin
  const perfil = perfiles[email.toLowerCase().includes("cajero") ? 1 : 0];
  const segundos = 60 * 60 * 24 * 365;
  const exp = Math.floor(Date.now() / 1000) + segundos;
  const token = [{ alg: "none" }, { sub: perfil.id, exp }, "demo"].map((p) => btoa(JSON.stringify(p))).join(".");
  return json({
    access_token: token,
    refresh_token: "demo",
    token_type: "bearer",
    expires_in: segundos,
    expires_at: exp,
    user: { id: perfil.id, email: perfil.email, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "" },
  });
}

interface CuerpoCobro {
  p_empleado_id: number;
  p_metodo_pago: string;
  p_items: { producto_id: number; cantidad: number; precio: number }[];
  p_servicio: string;
  p_pedido_id: string;
  p_nota: string | null;
  p_mesa: number | null;
  p_efectivo_recibido: number | null;
}

/** ¿La petición la hace el administrador? (según el token que dio iniciarSesion) */
function esAdmin(init?: RequestInit): boolean {
  const token = new Headers(init?.headers).get("Authorization")?.split(".")[1];
  return !!token && JSON.parse(atob(token)).sub === perfiles[0].id;
}

/** Ventas que se pueden leer, igual que en supabase/04_permisos_cajero.sql */
const ventasLegibles = (admin: boolean) =>
  admin ? ventas : ventas.filter((v) => !v.cancelada && diaDe(v.fecha) === hoy());

function enRango(filas: VentaDemo[], desde: string, hasta: string) {
  return filas.filter((v) => !v.cancelada && diaDe(v.fecha) >= desde && diaDe(v.fecha) <= hasta);
}

function reporteVentasPorDia(filas: VentaDemo[]) {
  const costoDe = (producto: number) =>
    recetas
      .filter((r) => r.producto_id === producto)
      .reduce((s, r) => s + r.cantidad_usada * insumos.find((i) => i.id === r.insumo_id)!.costo_unitario, 0);
  const dias = [...new Set(filas.map((v) => diaDe(v.fecha)))].sort().reverse();
  return json(
    dias.map((dia) => {
      const delDia = filas.filter((v) => diaDe(v.fecha) === dia);
      const total = delDia.reduce((s, v) => s + v.total, 0);
      const costo = delDia.flatMap((v) => v.detalle_venta).reduce((s, d) => s + d.cantidad * costoDe(d.producto_id), 0);
      return { dia, total, num_ventas: delDia.length, costo, ganancia: total - costo };
    }),
  );
}

function reporteProductos(filas: VentaDemo[]) {
  const detalle = filas.flatMap((v) => v.detalle_venta);
  return json(
    productos
      .map((p) => {
        const suyos = detalle.filter((d) => d.producto_id === p.id);
        return {
          producto_id: p.id,
          nombre: p.nombre,
          cantidad: suyos.reduce((s, d) => s + d.cantidad, 0),
          importe: suyos.reduce((s, d) => s + d.subtotal, 0),
        };
      })
      .filter((p) => p.cantidad > 0)
      .sort((a, b) => b.cantidad - a.cantidad),
  );
}

function moverStock(items: { producto_id: number; cantidad: number }[], signo: 1 | -1) {
  for (const i of items)
    for (const r of recetas.filter((x) => x.producto_id === i.producto_id)) {
      const insumo = insumos.find((x) => x.id === r.insumo_id)!;
      insumo.stock_actual = Math.round((insumo.stock_actual + signo * r.cantidad_usada * i.cantidad) * 100) / 100;
    }
}

function cancelarVenta(id: number) {
  const venta = ventas.find((v) => v.id === id);
  if (!venta || venta.cancelada) return rechazar("La venta no existe o ya estaba cancelada");
  venta.cancelada = true;
  venta.cancelada_en = new Date().toISOString();
  moverStock(venta.detalle_venta, 1);
  return json(null);
}

/** Filtros de la URL que usan el historial y el ticket (id, cancelada, orden y límite) */
function filtrarVentas(filas: VentaDemo[], filtros: URLSearchParams) {
  const id = filtros.get("id");
  const lista = filas.filter(
    (v) =>
      (!id?.startsWith("eq.") || v.id === Number(id.slice(3))) &&
      (!id?.startsWith("lt.") || v.id < Number(id.slice(3))) &&
      (filtros.get("cancelada") !== "eq.false" || !v.cancelada),
  );
  if (filtros.get("order") === "id.desc") lista.reverse();
  return json(lista.slice(0, Number(filtros.get("limit") ?? 1000)));
}

/** Mismas reglas principales que cobrar_venta en supabase/03_unificar_apps.sql */
function cobrarVenta(c: CuerpoCobro) {
  const total = c.p_items.reduce((s, i) => s + i.cantidad * i.precio, 0);
  const respuesta = (v: VentaDemo, repetida: boolean) =>
    json({ venta_id: v.id, total: v.total, efectivo_recibido: v.efectivo_recibido, repetida });
  const yaCobrada = ventas.find((v) => v.pedido_id === c.p_pedido_id);
  if (yaCobrada) return respuesta(yaCobrada, true);
  if (c.p_items.length === 0) return rechazar("El carrito está vacío");
  if (c.p_servicio === "mesa" && !((c.p_mesa ?? 0) > 0)) return rechazar("Escribe el número de mesa");
  if (c.p_efectivo_recibido !== null && c.p_metodo_pago !== "efectivo")
    return rechazar("El efectivo recibido solo aplica en pagos en efectivo");
  if (c.p_efectivo_recibido !== null && c.p_efectivo_recibido < total)
    return rechazar("El efectivo recibido no alcanza para cubrir el total");

  moverStock(c.p_items, -1);
  const venta = agregarVenta(c.p_items, {
    metodo_pago: c.p_metodo_pago,
    servicio: c.p_servicio,
    mesa: c.p_mesa,
    nota: c.p_nota,
    efectivo_recibido: c.p_efectivo_recibido,
    pedido_id: c.p_pedido_id,
    empleado: { nombre: empleados.find((e) => e.id === c.p_empleado_id)?.nombre ?? "" },
  });
  // Para probar una falla de conexión: la venta se registra, pero la respuesta nunca llega
  if (c.p_nota?.toLowerCase().includes("sin internet")) throw new TypeError("Failed to fetch");
  return respuesta(venta, false);
}

export async function fetchDemo(entrada: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
  const metodo = init?.method ?? "GET";
  const cuerpo = typeof init?.body === "string" ? JSON.parse(init.body) : {};
  const ruta = url.pathname;
  const legibles = ventasLegibles(esAdmin(init));

  if (ruta === "/auth/v1/token") return iniciarSesion(cuerpo.email ?? "");
  if (ruta === "/auth/v1/logout") return new Response(null, { status: 204 });
  if (ruta === "/rest/v1/rpc/cobrar_venta") return cobrarVenta(cuerpo);
  if (ruta === "/rest/v1/rpc/cancelar_venta") 
    return esAdmin(init) ? cancelarVenta(cuerpo.p_venta_id) : rechazar("Solo un administrador puede cancelar ventas");
  if (ruta === "/rest/v1/rpc/ventas_del_dia")
    return filtrarVentas(legibles.filter((v) => diaDe(v.fecha) === cuerpo.p_dia), url.searchParams);
  if (ruta === "/rest/v1/venta" && metodo === "GET") return filtrarVentas(legibles, url.searchParams);
  if (ruta === "/rest/v1/rpc/reporte_ventas_por_dia")
    return reporteVentasPorDia(enRango(legibles, cuerpo.p_desde, cuerpo.p_hasta));
  if (ruta === "/rest/v1/rpc/reporte_productos")
    return reporteProductos(enRango(legibles, cuerpo.p_desde, cuerpo.p_hasta));

  if (metodo === "GET") {
    const tablas: Record<string, object[]> = {
      categoria: categorias,
      producto: productos,
      empleado: empleados,
      insumo: insumos,
      perfil: perfiles.filter((p) => !url.searchParams.has("id") || url.searchParams.get("id") === `eq.${p.id}`),
      producto_insumo: recetas.map((r) => ({ ...r, insumo: insumos.find((i) => i.id === r.insumo_id) })),
    };
    return json(tablas[ruta.replace("/rest/v1/", "")] ?? []);
  }
  return rechazar("Modo demo: esta pantalla todavía no guarda cambios");
}
