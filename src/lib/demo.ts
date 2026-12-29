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

let ultimaVenta = 0;
const cobradas = new Map<string, { venta_id: number; total: number; efectivo_recibido: number | null }>();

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
  p_metodo_pago: string;
  p_items: { producto_id: number; cantidad: number; precio: number }[];
  p_servicio: string;
  p_pedido_id: string;
  p_nota: string | null;
  p_mesa: number | null;
  p_efectivo_recibido: number | null;
}

/** Mismas reglas principales que cobrar_venta en supabase/03_unificar_apps.sql */
function cobrarVenta(c: CuerpoCobro) {
  const total = c.p_items.reduce((s, i) => s + i.cantidad * i.precio, 0);
  const yaCobrada = cobradas.get(c.p_pedido_id);
  if (yaCobrada) return json({ ...yaCobrada, repetida: true });
  if (c.p_items.length === 0) return rechazar("El carrito está vacío");
  if (c.p_servicio === "mesa" && !((c.p_mesa ?? 0) > 0)) return rechazar("Escribe el número de mesa");
  if (c.p_efectivo_recibido !== null && c.p_metodo_pago !== "efectivo")
    return rechazar("El efectivo recibido solo aplica en pagos en efectivo");
  if (c.p_efectivo_recibido !== null && c.p_efectivo_recibido < total)
    return rechazar("El efectivo recibido no alcanza para cubrir el total");

  for (const i of c.p_items)
    for (const r of recetas.filter((x) => x.producto_id === i.producto_id)) {
      const insumo = insumos.find((x) => x.id === r.insumo_id)!;
      insumo.stock_actual = Math.round((insumo.stock_actual - r.cantidad_usada * i.cantidad) * 100) / 100;
    }
  const venta = { venta_id: ++ultimaVenta, total, efectivo_recibido: c.p_efectivo_recibido };
  cobradas.set(c.p_pedido_id, venta);
  // Para probar una falla de conexión: la venta se registra, pero la respuesta nunca llega
  if (c.p_nota?.toLowerCase().includes("sin internet")) throw new TypeError("Failed to fetch");
  return json({ ...venta, repetida: false });
}

export async function fetchDemo(entrada: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
  const metodo = init?.method ?? "GET";
  const cuerpo = typeof init?.body === "string" ? JSON.parse(init.body) : {};
  const ruta = url.pathname;

  if (ruta === "/auth/v1/token") return iniciarSesion(cuerpo.email ?? "");
  if (ruta === "/auth/v1/logout") return new Response(null, { status: 204 });
  if (ruta === "/rest/v1/rpc/cobrar_venta") return cobrarVenta(cuerpo);
  if (ruta.startsWith("/rest/v1/rpc/reporte_") || ruta === "/rest/v1/rpc/ventas_del_dia") return json([]);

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
