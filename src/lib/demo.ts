import { centavos } from "./cobro";
import { crearCuentasDemo } from "./demoCuentas";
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
].map((p) => ({ ...p, imagen_url: null, activo: true }));
const empleados = [
  { id: 1, nombre: "Empleado de prueba 1", rol: "Taquero", activo: true },
  { id: 2, nombre: "Empleado de prueba 2", rol: "Mesero", activo: true },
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
const movimientos: {
  id: number;
  insumo_id: number;
  tipo: "entrada" | "salida";
  cantidad: number;
  fecha: string;
  nota: string | null;
  venta_id: number | null;
}[] = [];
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
  empleado_id: number;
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
    empleado_id: 1,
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
const rechazar = (message: string, code = "P0001") => json({ code, message, details: null, hint: null }, 400);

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

function reporteMetodosPago(filas: VentaDemo[]) {
  const metodos = [...new Set(filas.map((v) => v.metodo_pago))];
  return json(
    metodos
      .map((metodo_pago) => {
        const suyas = filas.filter((v) => v.metodo_pago === metodo_pago);
        return { metodo_pago, num_ventas: suyas.length, total: suyas.reduce((s, v) => s + v.total, 0) };
      })
      .sort((a, b) => b.total - a.total),
  );
}

function reporteCategorias(filas: VentaDemo[]) {
  const detalle = filas.flatMap((v) => v.detalle_venta);
  return json(
    categorias
      .map((c) => {
        const suyos = detalle.filter((d) => productos.find((p) => p.id === d.producto_id)?.categoria_id === c.id);
        return {
          categoria_id: c.id,
          nombre: c.nombre,
          cantidad: suyos.reduce((s, d) => s + d.cantidad, 0),
          importe: suyos.reduce((s, d) => s + d.subtotal, 0),
        };
      })
      .filter((c) => c.cantidad > 0)
      .sort((a, b) => b.importe - a.importe),
  );
}

function moverInsumo(insumo_id: number, cambio: number, nota: string | null, venta_id: number | null = null) {
  const insumo = insumos.find((i) => i.id === insumo_id)!;
  insumo.stock_actual = centavos(insumo.stock_actual + cambio);
  movimientos.push({
    id: movimientos.length + 1,
    insumo_id,
    tipo: cambio > 0 ? "entrada" : "salida",
    cantidad: centavos(Math.abs(cambio)),
    fecha: new Date().toISOString(),
    nota,
    venta_id,
  });
}

/** signo -1: descuenta una venta; 1: la regresa al cancelarla */
function moverStock(venta: VentaDemo, signo: 1 | -1) {
  const uso = new Map<number, number>();
  for (const d of venta.detalle_venta)
    for (const r of recetas.filter((x) => x.producto_id === d.producto_id))
      uso.set(r.insumo_id, (uso.get(r.insumo_id) ?? 0) + r.cantidad_usada * d.cantidad);
  for (const [id, cantidad] of uso)
    moverInsumo(id, signo * centavos(cantidad), signo === 1 ? "Cancelación de venta" : null, venta.id);
}

/** Mismas reglas que registrar_entrada en supabase/05_costos_y_reportes.sql */
function registrarEntrada(
  c: { p_insumo_id: number; p_cantidad: number; p_costo_unitario: number | null; p_nota: string | null },
  admin: boolean,
) {
  if (c.p_costo_unitario !== null && !admin) return rechazar("Solo un administrador puede cambiar el costo");
  if (!(c.p_cantidad > 0)) return rechazar("La cantidad debe ser mayor que cero");
  if (c.p_costo_unitario !== null) insumos.find((i) => i.id === c.p_insumo_id)!.costo_unitario = c.p_costo_unitario;
  moverInsumo(c.p_insumo_id, c.p_cantidad, c.p_nota ? `Compra: ${c.p_nota}` : "Compra");
  return json(null);
}

/** Mismas reglas que ajustar_inventario en supabase/03_unificar_apps.sql */
function ajustarInventario(c: { p_insumo_id: number; p_stock_nuevo: number; p_motivo: string }, admin: boolean) {
  if (!admin) return rechazar("Solo un administrador puede ajustar el inventario");
  if (!(c.p_stock_nuevo >= 0)) return rechazar("La cantidad contada debe ser cero o mayor");
  if (!c.p_motivo.trim()) return rechazar("Escribe el motivo del ajuste");
  const diferencia = centavos(c.p_stock_nuevo - insumos.find((i) => i.id === c.p_insumo_id)!.stock_actual);
  if (diferencia !== 0) moverInsumo(c.p_insumo_id, diferencia, `Ajuste: ${c.p_motivo.trim()}`);
  return json(diferencia);
}

function cancelarVenta(id: number) {
  const venta = ventas.find((v) => v.id === id);
  if (!venta || venta.cancelada) return rechazar("La venta no existe o ya estaba cancelada");
  venta.cancelada = true;
  venta.cancelada_en = new Date().toISOString();
  moverStock(venta, 1);
  return json(null);
}

type Fila = Record<string, unknown>;

/** Aplica los filtros de la URL que usa la web: columna=eq|lt|in, order y limit */
function filtrar<T extends object>(filas: T[], params: URLSearchParams): T[] {
  let lista = [...filas];
  for (const [columna, valor] of params) {
    if (["select", "order", "limit", "columns", "on_conflict"].includes(columna)) continue;
    const punto = valor.indexOf(".");
    const op = valor.slice(0, punto);
    const v = valor.slice(punto + 1);
    lista = lista.filter((f) => {
      const dato = (f as Fila)[columna];
      if (op === "lt") return Number(dato) < Number(v);
      if (op === "in") return v.slice(1, -1).split(",").includes(String(dato));
      return String(dato) === v;
    });
  }
  const orden = params.get("order")?.split(".");
  if (orden) {
    const signo = orden[1] === "desc" ? -1 : 1;
    const de = (f: T) => (f as Fila)[orden[0]];
    lista.sort((a, b) => {
      const [x, y] = [de(a), de(b)];
      return signo * (typeof x === "number" ? x - Number(y) : String(x).localeCompare(String(y), "es"));
    });
  }
  return lista.slice(0, Number(params.get("limit") ?? 1000));
}

/** Tablas que el administrador puede editar desde la web */
const editables: Record<string, Fila[]> = {
  categoria: categorias,
  producto: productos,
  insumo: insumos,
  producto_insumo: recetas,
  empleado: empleados,
};
const obligatorios: Record<string, string[]> = {
  categoria: ["nombre"],
  producto: ["nombre", "precio", "categoria_id"],
  insumo: ["nombre", "unidad_medida"],
  producto_insumo: ["producto_id", "insumo_id", "cantidad_usada"],
  empleado: ["nombre", "rol"],
};

/** ¿Otra tabla usa este registro? (en la base, la llave foránea impide borrarlo) */
function enUso(tabla: string, id: unknown): boolean {
  if (tabla === "categoria") return productos.some((p) => p.categoria_id === id);
  if (tabla === "empleado") return ventas.some((v) => v.empleado_id === id) || cuentas.usa("empleado_id", id);
  if (tabla === "insumo") return recetas.some((r) => r.insumo_id === id) || movimientos.some((m) => m.insumo_id === id);
  if (tabla === "producto")
    return (
      recetas.some((r) => r.producto_id === id) ||
      cuentas.usa("producto_id", id) ||
      ventas.some((v) => v.detalle_venta.some((d) => d.producto_id === id))
    );
  return false;
}

function escribir(tabla: string, metodo: string, cuerpo: Fila | Fila[], params: URLSearchParams, admin: boolean) {
  const filas = editables[tabla];
  if (metodo === "POST") {
    if (!admin) return rechazar("new row violates row-level security policy", "42501");
    const nuevas = [cuerpo].flat();
    for (const n of nuevas) {
      const falta = obligatorios[tabla].find((c) => n[c] === undefined || n[c] === null);
      if (falta) return rechazar(`null value in column "${falta}" of relation "${tabla}" violates not-null constraint`, "23502");
    }
    const guardadas = nuevas.map((n) => {
      const igual =
        tabla === "producto_insumo" && filas.find((f) => f.producto_id === n.producto_id && f.insumo_id === n.insumo_id);
      if (igual) return Object.assign(igual, n);
      const id = Math.max(0, ...filas.map((f) => Number(f.id))) + 1;
      const fila = tabla === "producto_insumo" ? n : { id, activo: true, ...n };
      filas.push(fila);
      return fila;
    });
    return json(guardadas[0], 201); // la web solo pide de vuelta una fila (.single())
  }
  // Como en la base: a un cajero no le marca error, pero no cambia nada
  const elegidas = admin ? filtrar(filas, params) : [];
  if (metodo === "DELETE") {
    if (elegidas.some((f) => enUso(tabla, f.id))) return rechazar("violates foreign key constraint", "23503");
    for (const f of elegidas) filas.splice(filas.indexOf(f), 1);
  } else {
    for (const f of elegidas) Object.assign(f, cuerpo);
  }
  return json([]);
}

/** Lo que devuelve cada tabla, con sus relaciones y con los límites de las migraciones 04 y 05 */
function leer(tabla: string, admin: boolean): object[] {
  const sinCosto = insumos.map((i) => ({ ...i, costo_unitario: undefined }));
  switch (tabla) {
    case "venta":
      return ventasLegibles(admin);
    case "producto":
      return productos.map((p) => ({ ...p, categoria: categorias.find((c) => c.id === p.categoria_id) ?? null }));
    case "insumo":
      return sinCosto;
    case "producto_insumo":
      return recetas.map((r) => ({
        ...r,
        insumo: sinCosto.find((i) => i.id === r.insumo_id),
        producto: productos.find((p) => p.id === r.producto_id),
      }));
    case "movimiento_inventario":
      return admin ? movimientos : [];
    case "perfil":
      return perfiles;
    default:
      return cuentas.leer(tabla, admin) ?? editables[tabla] ?? [];
  }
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

  const venta = agregarVenta(c.p_items, {
    metodo_pago: c.p_metodo_pago,
    servicio: c.p_servicio,
    mesa: c.p_mesa,
    nota: c.p_nota,
    efectivo_recibido: c.p_efectivo_recibido,
    pedido_id: c.p_pedido_id,
    empleado_id: c.p_empleado_id,
    empleado: { nombre: empleados.find((e) => e.id === c.p_empleado_id)?.nombre ?? "" },
  });
  moverStock(venta, -1);
  return respuesta(venta, false);
}

const cuentas = crearCuentasDemo({ productos, empleados, json, cobrar: cobrarVenta });

/* Botones del modo demo (src/components/ControlesDemo.tsx) */
export const otroCelular = cuentas.otroCelular;
let alCortar: (() => void) | null = null;
/** El próximo envío de una cuenta se aplica, pero su respuesta nunca llega. */
export function cortarSiguiente(alOcurrir: () => void) {
  alCortar = alOcurrir;
}

export async function fetchDemo(entrada: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
  const metodo = init?.method ?? "GET";
  const cuerpo = typeof init?.body === "string" ? JSON.parse(init.body) : {};
  const ruta = url.pathname;
  const admin = esAdmin(init);

  if (ruta === "/auth/v1/token") return iniciarSesion(cuerpo.email ?? "");
  if (ruta === "/auth/v1/logout") return new Response(null, { status: 204 });
  if (ruta.startsWith("/storage/")) return rechazar("Modo demo: las fotos no se guardan. Quita la foto para continuar.");

  const enRango = () =>
    ventas.filter((v) => admin && !v.cancelada && diaDe(v.fecha) >= cuerpo.p_desde && diaDe(v.fecha) <= cuerpo.p_hasta);
  const fn = ruta.replace("/rest/v1/rpc/", "");
  const deCuenta = await cuentas.llamar(fn, cuerpo, { nombre: perfiles[admin ? 0 : 1].nombre, admin });
  if (deCuenta) {
    if (!alCortar) return deCuenta;
    alCortar();
    alCortar = null;
    throw new TypeError("Failed to fetch");
  }
  switch (fn) {
    case "cobrar_venta": {
      const repetida = ventas.some((v) => v.pedido_id === cuerpo.p_pedido_id);
      const r = cobrarVenta(cuerpo);
      // Para probar una falla de conexión: la venta se registra, pero la respuesta nunca llega
      if (r.ok && !repetida && cuerpo.p_nota?.toLowerCase().includes("sin internet")) throw new TypeError("Failed to fetch");
      return r;
    }
    case "cancelar_venta":
      return admin ? cancelarVenta(cuerpo.p_venta_id) : rechazar("Solo un administrador puede cancelar ventas");
    case "ventas_del_dia":
      return json(filtrar(ventasLegibles(admin).filter((v) => diaDe(v.fecha) === cuerpo.p_dia), url.searchParams));
    case "registrar_entrada":
      return registrarEntrada(cuerpo, admin);
    case "ajustar_inventario":
      return ajustarInventario(cuerpo, admin);
    case "costos_insumos":
      return json(admin ? insumos.map((i) => ({ insumo_id: i.id, costo_unitario: i.costo_unitario })) : []);
    case "reporte_ventas_por_dia":
      return reporteVentasPorDia(enRango());
    case "reporte_productos":
      return reporteProductos(enRango());
    case "reporte_metodos_pago":
      return reporteMetodosPago(enRango());
    case "reporte_categorias":
      return reporteCategorias(enRango());
  }

  const tabla = ruta.replace("/rest/v1/", "");
  if (metodo === "GET") {
    if (tabla !== "venta" && url.searchParams.get("select")?.includes("costo_unitario"))
      return rechazar("permission denied for table insumo", "42501");
    return json(filtrar(leer(tabla, admin), url.searchParams));
  }
  if (tabla in editables) return escribir(tabla, metodo, cuerpo, url.searchParams, admin);
  return rechazar("Modo demo: esta pantalla todavía no guarda cambios");
}
