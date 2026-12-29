import { hoy, diaDe } from "./formato";

/** Cuentas abiertas del modo demo, con las mismas reglas que supabase/06_cuentas_abiertas.sql. */

type Json = (datos: unknown, status?: number) => Response;
interface Dependencias {
  productos: { id: number; nombre: string; precio: number; activo: boolean }[];
  empleados: { id: number; nombre: string; activo: boolean }[];
  json: Json;
  /** Registra la venta (como cobrar_venta) y regresa su respuesta */
  cobrar: (c: {
    p_empleado_id: number;
    p_metodo_pago: string;
    p_items: { producto_id: number; cantidad: number; precio: number }[];
    p_servicio: string;
    p_pedido_id: string;
    p_nota: string | null;
    p_mesa: number;
    p_efectivo_recibido: number | null;
  }) => Response;
}

interface Renglon {
  id: number;
  cuenta_id: string;
  producto_id: number;
  cantidad: number;
  precio: number;
}
interface CuentaDemo {
  id: string;
  mesa_id: number;
  numero: number;
  estado: string;
  empleado_id: number;
  nota: string | null;
  abierta_en: string;
  venta?: { venta_id: number; total: number; efectivo_recibido: number | null };
}
type Pedido = { producto_id: number; cantidad: number; precio?: number }[];

class Rechazo extends Error {
  constructor(
    mensaje: string,
    readonly hint: string | null = null,
  ) {
    super(mensaje);
  }
}

export function crearCuentasDemo({ productos, empleados, json, cobrar }: Dependencias) {
  const mesas = [
    { id: 1, nombre: "Ventana", max_cuentas: 1 },
    { id: 2, nombre: "Refri", max_cuentas: 1 },
    { id: 3, nombre: "Puerta negra", max_cuentas: 2 },
    { id: 4, nombre: "Puerta blanca", max_cuentas: 2 },
  ];
  const cuentas: CuentaDemo[] = [];
  let renglones: Renglon[] = [];
  const registro: Record<string, unknown>[] = [];
  const operaciones = new Map<string, string>();
  let folio = 0;
  let quien = "Cajero de prueba";
  let cuando = () => new Date().toISOString();

  const de = (id: string) => renglones.filter((r) => r.cuenta_id === id);
  const producto = (id: number) => productos.find((p) => p.id === id);
  const mesaDe = (id: number) => mesas.find((m) => m.id === id)!;
  const ocupada = (mesa: number, numero: number) =>
    cuentas.some((c) => c.mesa_id === mesa && c.numero === numero && c.estado === "abierta");

  function anotar(cuenta_id: string, accion: string, detalle: string | null = null, r?: Omit<Renglon, "id" | "cuenta_id">) {
    registro.push({
      id: registro.length + 1,
      cuenta_id,
      accion,
      detalle,
      producto: r ? producto(r.producto_id)?.nombre : null,
      cantidad: r?.cantidad ?? null,
      precio: r?.precio ?? null,
      usuario_nombre: quien,
      fecha: cuando(),
    });
  }
  function abiertaDe(id: string): CuentaDemo {
    const c = cuentas.find((x) => x.id === id);
    if (!c) throw new Rechazo("Esa cuenta no existe", "cuenta_cerrada");
    if (c.estado === "cobrada") throw new Rechazo(`Esa cuenta ya se cobró (venta #${c.venta!.venta_id})`, "cuenta_cerrada");
    if (c.estado !== "abierta") throw new Rechazo("Esa cuenta ya se cerró", "cuenta_cerrada");
    return c;
  }
  function meter(cuenta_id: string, items: Pedido) {
    if (!items?.length) throw new Rechazo("Agrega al menos un producto");
    for (const i of items) {
      const p = producto(i.producto_id);
      if (!p?.activo) throw new Rechazo(`${p?.nombre ?? "Un producto"} ya no está a la venta`);
    }
    for (const i of items) {
      const p = producto(i.producto_id)!;
      const r = { producto_id: p.id, cantidad: i.cantidad, precio: i.precio ?? p.precio };
      renglones.push({ id: ++folio, cuenta_id, ...r });
      anotar(cuenta_id, "agregar", r.precio !== p.precio ? `Precio especial; en el menú: $${p.precio}` : null, r);
    }
  }
  function elegidos(cuenta_id: string, pedidos: { id: number; cantidad: number }[]) {
    return pedidos.map((x) => {
      const r = renglones.find((y) => y.id === x.id && y.cuenta_id === cuenta_id);
      if (!r || r.cantidad < x.cantidad)
        throw new Rechazo("La cuenta cambió en otro celular. Revísala e intenta de nuevo.", "cuenta_cambio");
      return { r, n: x.cantidad };
    });
  }
  function restar(r: Renglon, n: number) {
    r.cantidad -= n;
    renglones = renglones.filter((x) => x.cantidad > 0);
  }
  function abrir(id: string, mesa_id: number, numero: number, empleado_id: number, nota: string | null, detalle: string) {
    cuentas.push({ id, mesa_id, numero, estado: "abierta", empleado_id, nota, abierta_en: cuando() });
    anotar(id, "abrir", detalle);
  }
  function ponerNota(c: CuentaDemo, texto: string | null) {
    const nueva = texto?.trim() || null;
    if (nueva === c.nota) return;
    anotar(c.id, "nota", `Antes: ${c.nota ?? "(sin nota)"}. Ahora: ${nueva ?? "(sin nota)"}`);
    c.nota = nueva;
  }
  function juntar(origen: CuentaDemo, destino: CuentaDemo) {
    for (const r of de(origen.id)) r.cuenta_id = destino.id;
    destino.nota = [destino.nota, origen.nota].filter(Boolean).join(" / ").slice(0, 140) || null;
    origen.estado = "juntada";
    anotar(origen.id, "juntar", `Se juntó con la cuenta ${destino.numero}`);
    anotar(destino.id, "juntar", `Recibió los productos de la cuenta ${origen.numero}`);
  }
  const resumen = (id: string, repetida: boolean) => {
    const c = cuentas.find((x) => x.id === id)!;
    return { id, estado: c.estado, total: de(id).reduce((s, r) => s + r.cantidad * r.precio, 0), repetida };
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const funciones: Record<string, (a: any) => string> = {
    abrir_cuenta(a) {
      const m = mesaDe(a.p_mesa_id);
      if (ocupada(m.id, a.p_numero))
        throw new Rechazo(`${m.nombre} ya tiene una cuenta abierta. Entra a la cuenta para agregarle.`, "mesa_ocupada");
      abrir(a.p_cuenta_id, m.id, a.p_numero, a.p_empleado_id, a.p_nota, `${m.nombre}, cuenta ${a.p_numero}`);
      meter(a.p_cuenta_id, a.p_items);
      return a.p_cuenta_id;
    },
    agregar_a_cuenta(a) {
      const c = abiertaDe(a.p_cuenta_id);
      meter(c.id, a.p_items);
      if (a.p_nota !== null) ponerNota(c, a.p_nota);
      return c.id;
    },
    cambiar_nota_cuenta(a) {
      const c = abiertaDe(a.p_cuenta_id);
      ponerNota(c, a.p_nota);
      return c.id;
    },
    quitar_de_cuenta(a) {
      const c = abiertaDe(a.p_cuenta_id);
      for (const { r, n } of elegidos(c.id, a.p_renglones)) {
        anotar(c.id, "quitar", null, { ...r, cantidad: n });
        restar(r, n);
      }
      if (de(c.id).length === 0) {
        c.estado = "vacia";
        anotar(c.id, "vacia", "Se quitaron todos los productos");
      }
      return c.id;
    },
    pasar_productos(a) {
      const c = abiertaDe(a.p_origen);
      const lista = elegidos(c.id, a.p_renglones);
      const numero = 3 - c.numero;
      const nueva = !cuentas.some((x) => x.id === a.p_destino);
      if (nueva) {
        const m = mesaDe(c.mesa_id);
        if (ocupada(c.mesa_id, numero)) throw new Rechazo(`${m.nombre} ya tiene sus 2 cuentas abiertas`, "mesa_ocupada");
        if (lista.reduce((s, x) => s + x.n, 0) === de(c.id).reduce((s, r) => s + r.cantidad, 0))
          throw new Rechazo("Deja al menos un producto en esta cuenta");
        abrir(a.p_destino, c.mesa_id, numero, c.empleado_id, null, `${m.nombre}, al dividir la cuenta ${c.numero}`);
      }
      const d = abiertaDe(a.p_destino);
      for (const { r, n } of lista) {
        renglones.push({ ...r, id: ++folio, cuenta_id: d.id, cantidad: n });
        anotar(c.id, "pasar", `A la cuenta ${d.numero}`, { ...r, cantidad: n });
        anotar(d.id, "pasar", `De la cuenta ${c.numero}`, { ...r, cantidad: n });
        restar(r, n);
      }
      if (de(c.id).length === 0) juntar(c, d);
      return c.id;
    },
    juntar_cuentas(a) {
      juntar(abiertaDe(a.p_origen), abiertaDe(a.p_destino));
      return a.p_destino;
    },
    cambiar_mesa(a) {
      const c = abiertaDe(a.p_cuenta_id);
      const [antes, m] = [mesaDe(c.mesa_id), mesaDe(a.p_mesa_id)];
      const numero = [1, 2].find((n) => n <= m.max_cuentas && !ocupada(m.id, n));
      if (!numero) throw new Rechazo(`${m.nombre} está ocupada. La cuenta sigue en ${antes.nombre}.`, "mesa_ocupada");
      Object.assign(c, { mesa_id: m.id, numero });
      anotar(c.id, "cambiar_mesa", `De ${antes.nombre} a ${m.nombre}`);
      return c.id;
    },
    cancelar_cuenta(a) {
      const c = abiertaDe(a.p_cuenta_id);
      c.estado = "cancelada";
      anotar(c.id, "cancelar", a.p_motivo);
      return c.id;
    },
  };

  async function cobrarCuenta(a: {
    p_cuenta_id: string;
    p_productos: { producto_id: number; cantidad: number; precio: number }[];
    p_metodo_pago: string;
    p_efectivo_recibido: number | null;
    p_empleado_id: number | null;
  }) {
    const ya = cuentas.find((c) => c.id === a.p_cuenta_id && c.estado === "cobrada");
    if (ya) return json({ ...ya.venta, repetida: true });
    const c = abiertaDe(a.p_cuenta_id);
    const contar = (l: { producto_id: number; cantidad: number; precio: number }[]) => {
      const m = new Map<string, number>();
      for (const r of l) m.set(`${r.producto_id}@${r.precio}`, (m.get(`${r.producto_id}@${r.precio}`) ?? 0) + r.cantidad);
      return m;
    };
    const real = contar(de(c.id));
    if (JSON.stringify([...real].sort()) !== JSON.stringify([...contar(a.p_productos)].sort()))
      throw new Rechazo("La cuenta cambió en otro celular. Revísala antes de cobrar.", "cuenta_cambio");
    const r = cobrar({
      p_empleado_id: a.p_empleado_id ?? c.empleado_id,
      p_metodo_pago: a.p_metodo_pago,
      p_items: [...real].map(([k, cantidad]) => ({ producto_id: +k.split("@")[0], precio: +k.split("@")[1], cantidad })),
      p_servicio: "mesa",
      p_pedido_id: c.id,
      p_mesa: c.mesa_id,
      p_nota: c.nota,
      p_efectivo_recibido: a.p_efectivo_recibido,
    });
    if (r.ok) {
      c.venta = await r.clone().json();
      c.estado = "cobrada";
      anotar(c.id, "cobrar", `Venta #${c.venta!.venta_id}`);
    }
    return r;
  }

  /** Respuesta de una función de cuentas, o null si no es una. */
  async function llamar(fn: string, a: Record<string, unknown>, usuario: { nombre: string; admin: boolean }): Promise<Response | null> {
    if (fn !== "cobrar_cuenta" && !(fn in funciones)) return null;
    quien = usuario.nombre;
    try {
      if (fn === "cobrar_cuenta") return await cobrarCuenta(a as Parameters<typeof cobrarCuenta>[0]);
      if (fn === "cancelar_cuenta" && !usuario.admin) throw new Rechazo("Solo un administrador puede cancelar una cuenta");
      const op = String(a.p_operacion ?? a.p_cuenta_id);
      const antes = operaciones.get(op);
      if (antes) return json(resumen(antes, true));
      const id = funciones[fn](a);
      operaciones.set(op, id);
      return json(resumen(id, false));
    } catch (e) {
      if (!(e instanceof Rechazo)) throw e;
      return json({ code: "P0001", message: e.message, details: null, hint: e.hint }, 400);
    }
  }

  function leer(tabla: string, admin: boolean): object[] | null {
    const conProductos = (c: CuentaDemo) => ({
      ...c,
      empleado: empleados.find((e) => e.id === c.empleado_id) ?? null,
      // Copias: lo que ya leyó la pantalla no debe cambiar solo
      cuenta_producto: de(c.id).map((r) => ({ ...r, producto: { nombre: producto(r.producto_id)?.nombre } })),
    });
    if (tabla === "mesa") return mesas;
    if (tabla === "cuenta") return cuentas.filter((c) => admin || c.estado === "abierta").map(conProductos);
    if (tabla === "cuenta_registro")
      return admin ? registro.map((r) => ({ ...r, cuenta: conProductos(cuentas.find((c) => c.id === r.cuenta_id)!) })) : [];
    return null;
  }

  /** Como si alguien más agregara un refresco en esa cuenta (o en la primera abierta). */
  function otroCelular(id?: string): boolean {
    const c = cuentas.find((x) => x.estado === "abierta" && (!id || x.id === id));
    const p = productos.find((x) => x.nombre.startsWith("Refresco") && x.activo) ?? productos.find((x) => x.activo);
    if (!c || !p) return false;
    quien = "Otro celular";
    meter(c.id, [{ producto_id: p.id, cantidad: 1 }]);
    return true;
  }

  // Ejemplos: una que quedó de ayer y una mesa dividida, con algo que se quitó
  const hace = (min: number) => () => new Date(Date.now() - min * 60_000).toISOString();
  const [ayer, negra1, negra2] = [1, 2, 3].map((n) => `00000000-0000-4000-9000-00000000000${n}`);
  let minutos = 60 * 20;
  while (diaDe(hace(minutos)()) === hoy()) minutos += 60;
  cuando = hace(minutos);
  abrir(ayer, 1, 1, 2, null, "Ventana, cuenta 1");
  meter(ayer, [{ producto_id: 1, cantidad: 2 }]);
  cuando = hace(75);
  abrir(negra1, 3, 1, 1, "Uno sin cebolla", "Puerta negra, cuenta 1");
  meter(negra1, [
    { producto_id: 1, cantidad: 5 },
    { producto_id: 4, cantidad: 3 },
    { producto_id: 3, cantidad: 1, precio: 20 },
  ]);
  cuando = hace(40);
  funciones.quitar_de_cuenta({ p_cuenta_id: negra1, p_renglones: [{ id: 3, cantidad: 1 }] });
  cuando = hace(35);
  funciones.pasar_productos({ p_origen: negra1, p_destino: negra2, p_renglones: [{ id: 2, cantidad: 2 }, { id: 3, cantidad: 1 }] });
  cuando = () => new Date().toISOString();

  return {
    llamar,
    leer,
    otroCelular,
    usa: (campo: "producto_id" | "empleado_id", id: unknown) =>
      campo === "producto_id" ? renglones.some((r) => r.producto_id === id) : cuentas.some((c) => c.empleado_id === id),
  };
}
