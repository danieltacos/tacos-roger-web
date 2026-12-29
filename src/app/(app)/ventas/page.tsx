"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShoppingCart } from "lucide-react";
import { mensajeError, supabase } from "@/lib/supabase";
import { dinero, numero } from "@/lib/formato";
import { centavos, nuevoPedidoId, rechazoSeguro, revisarInsumos, type InsumoReceta } from "@/lib/cobro";
import { CLAVE_CARRITO, agregarItem, cambiarItem } from "@/lib/cuentas";
import { useMenu } from "@/lib/usarMenu";
import { etiquetaPago, type ItemCarrito, type MetodoPago, type Producto, type VentaCobrada } from "@/lib/types";
import { Catalogo } from "@/components/Catalogo";
import { LineaPedido, ModalPrecio } from "@/components/LineaPedido";
import { Pago, calcularCambio } from "@/components/Pago";
import { Boton, Campo, Cargando, Modal, Opciones, Selector, useAvisos } from "@/components/ui";

/** Si no hay respuesta en este tiempo, se deja de esperar y se ofrece reintentar. */
const ESPERA_COBRO_MS = 15_000;

interface CarritoGuardado {
  /** Identifica al pedido en la base para no registrarlo dos veces. */
  pedidoId: string | null;
  /** Se envió a cobrar y no se supo si quedó registrado: no se edita hasta reintentar. */
  pendiente: boolean;
  items: ItemCarrito[];
  empleadoId: number | null;
  metodoPago: MetodoPago;
  nota: string;
  efectivo: string;
}

function leerCarrito(): Partial<CarritoGuardado> | null {
  try {
    const crudo = localStorage.getItem(CLAVE_CARRITO);
    return crudo ? (JSON.parse(crudo) as Partial<CarritoGuardado>) : null;
  } catch {
    return null;
  }
}

export default function Ventas() {
  const { avisar } = useAvisos();
  const router = useRouter();
  const menu = useMenu();
  const [recetas, setRecetas] = useState<InsumoReceta[]>([]);

  const [items, setItems] = useState<ItemCarrito[]>([]);
  const [empleadoId, setEmpleadoId] = useState<number | null>(null);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>("efectivo");
  const [pedidoId, setPedidoId] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState(false);
  const [nota, setNota] = useState("");
  const [efectivo, setEfectivo] = useState("");
  const [carritoListo, setCarritoListo] = useState(false);

  const [enviando, setEnviando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const abiertaEn = useRef(0);
  const [ultimaVenta, setUltimaVenta] = useState<{ id: number; total: number; cambio: number | null } | null>(null);
  const [carritoMovil, setCarritoMovil] = useState(false);
  const [editandoPrecio, setEditandoPrecio] = useState<ItemCarrito | null>(null);

  /* --- Recetas y stock, solo para el aviso de insumos: si falla, se cobra igual --- */
  const cargarRecetas = useCallback(async () => {
    const { data } = await supabase
      .from("producto_insumo")
      .select("producto_id, insumo_id, cantidad_usada, insumo(nombre, unidad_medida, stock_actual)");
    if (data) setRecetas(data as unknown as InsumoReceta[]);
  }, []);

  useEffect(() => {
    cargarRecetas();
  }, [cargarRecetas]);

  /* --- Carrito guardado en el navegador (por si se recarga la página) --- */
  useEffect(() => {
    const g = leerCarrito();
    if (g) {
      const guardados = g.items ?? [];
      setItems(guardados);
      setPedidoId(g.pedidoId ?? (guardados.length > 0 ? nuevoPedidoId() : null));
      setPendiente(g.pendiente ?? false);
      setEmpleadoId(g.empleadoId ?? null);
      setMetodoPago(g.metodoPago ?? "efectivo");
      setNota(g.nota ?? "");
      setEfectivo(g.efectivo ?? "");
    }
    setCarritoListo(true);
  }, []);

  useEffect(() => {
    if (!carritoListo) return;
    try {
      localStorage.setItem(
        CLAVE_CARRITO,
        JSON.stringify({ pedidoId, pendiente, items, empleadoId, metodoPago, nota, efectivo }),
      );
    } catch {
      /* sin almacenamiento disponible: el carrito solo vive en memoria */
    }
  }, [pedidoId, pendiente, items, empleadoId, metodoPago, nota, efectivo, carritoListo]);

  /* --- Derivados --- */
  const total = centavos(items.reduce((s, i) => s + i.precio * i.cantidad, 0));
  const piezas = items.reduce((s, i) => s + i.cantidad, 0);

  const { recibido, cambio } = calcularCambio(metodoPago, efectivo, total);
  const avisoInsumos = useMemo(() => revisarInsumos(items, recetas), [items, recetas]);

  /* --- Acciones del carrito --- */
  function agregar(p: Producto) {
    if (pendiente) return avisar("Primero reintenta el cobro pendiente", "error");
    setUltimaVenta(null);
    if (items.length === 0) setPedidoId(nuevoPedidoId()); // empieza un pedido nuevo
    setItems((actual) => agregarItem(actual, p));
  }

  function limpiarPedido() {
    setItems([]);
    setPedidoId(null);
    setPendiente(false);
    setNota("");
    setEfectivo("");
  }

  /** Primer toque: revisa los datos y abre la confirmación. */
  function pedirConfirmacion(e: MouseEvent) {
    if (items.length === 0) return avisar("Agrega al menos un producto", "error");
    if (empleadoId === null) return avisar("Selecciona qué empleado hizo la venta", "error");
    if (Number.isNaN(recibido)) return avisar("Revisa con cuánto paga el cliente", "error");
    if (cambio !== null && cambio < 0) return avisar(`Faltan ${dinero(-cambio)} para cubrir el total`, "error");
    abiertaEn.current = e.timeStamp;
    setConfirmando(true);
  }

  /** Segundo y último toque: registra la venta. */
  async function cobrar(e: MouseEvent) {
    // «Confirmar» aparece donde estaba «Cobrar»: un doble toque accidental no debe registrar la venta
    if (e.timeStamp - abiertaEn.current < 400) return;
    setEnviando(true);
    const corte = new AbortController();
    const reloj = setTimeout(() => corte.abort(), ESPERA_COBRO_MS);
    const { data, error } = await supabase
      .rpc("cobrar_venta", {
        p_empleado_id: empleadoId,
        p_metodo_pago: metodoPago,
        p_items: items.map((i) => ({ producto_id: i.producto_id, cantidad: i.cantidad, precio: i.precio })),
        p_servicio: "llevar",
        p_pedido_id: pedidoId,
        p_nota: nota.trim() || null,
        p_efectivo_recibido: recibido,
      })
      .abortSignal(corte.signal);
    clearTimeout(reloj);
    setEnviando(false);

    if (error) {
      if (!rechazoSeguro(error.code, pendiente)) return setPendiente(true);
      setPendiente(false);
      return avisar(mensajeError(error), "error");
    }

    const venta = data as VentaCobrada;
    // Raro (p. ej. el mismo carrito en dos pestañas): el pedido ya se había cobrado y luego se modificó
    if (venta.repetida && Number(venta.total) !== total) {
      setPedidoId(nuevoPedidoId());
      setPendiente(false);
      setConfirmando(false);
      return avisar(
        `Este pedido ya se había cobrado como venta #${venta.venta_id} por ${dinero(venta.total)}. Quita lo ya cobrado antes de volver a cobrar.`,
        "error",
      );
    }

    const pago = venta.efectivo_recibido;
    setUltimaVenta({
      id: venta.venta_id,
      total: Number(venta.total),
      cambio: pago === null ? null : centavos(Number(pago) - Number(venta.total)),
    });
    limpiarPedido();
    setConfirmando(false);
    setCarritoMovil(false);
    cargarRecetas();
  }

  if (!menu) return <Cargando />;

  /* --- Orden: contenido y pie (se usan en escritorio y en la hoja del celular) --- */
  const avisoPendiente = pendiente && (
    <p className="rounded-lg bg-maiz/20 p-3 text-sm text-tinta">
      <b>Se cortó la conexión al cobrar.</b> No sabemos si la venta quedó registrada. Reintenta: si ya estaba, no se
      cobra dos veces.
    </p>
  );

  const contenidoOrden = (
    <fieldset disabled={pendiente} className={`min-w-0 space-y-4 ${pendiente ? "opacity-60" : ""}`}>
      <div className="space-y-2">
        {items.length === 0 ? (
          <div className="py-8 text-center text-sm text-tinta-suave">
            {ultimaVenta && (
              <div className="mb-4 rounded-lg bg-cilantro-suave p-3 text-cilantro">
                <div className="font-semibold">
                  Venta #{ultimaVenta.id} registrada · {dinero(ultimaVenta.total)}
                </div>
                {ultimaVenta.cambio !== null && (
                  <div className="cifras font-display text-xl font-bold">Cambio {dinero(ultimaVenta.cambio)}</div>
                )}
                <Link href={`/historial/ticket/?id=${ultimaVenta.id}`} className="mt-1 inline-block font-semibold underline">
                  Ver ticket
                </Link>
              </div>
            )}
            Toca un producto para agregarlo.
          </div>
        ) : (
          items.map((i) => (
            <LineaPedido
              key={i.producto_id}
              item={i}
              onPrecio={() => setEditandoPrecio(i)}
              onCambiar={(delta) => setItems((a) => cambiarItem(a, i.producto_id, delta))}
              onQuitar={() => setItems((a) => a.filter((x) => x.producto_id !== i.producto_id))}
            />
          ))
        )}
      </div>

      {items.length > 0 && (
        <>
          {(avisoInsumos.faltaConteo.length > 0 || avisoInsumos.noAlcanza.length > 0) && (
            <div className="space-y-0.5 text-xs text-tinta-suave">
              {avisoInsumos.faltaConteo.length > 0 && <p>Falta conteo: {avisoInsumos.faltaConteo.join(", ")}</p>}
              {avisoInsumos.noAlcanza.map((a) => (
                <p key={a.nombre}>
                  No alcanza: {a.nombre} (hay {numero(a.hay)} {a.unidad}, se usan {numero(a.usa)})
                </p>
              ))}
            </div>
          )}

          <Opciones
            etiqueta="Servicio"
            valor="llevar"
            opciones={[
              { valor: "llevar", etiqueta: "Para llevar" },
              { valor: "mesa", etiqueta: "Mesa" },
            ]}
            onCambiar={(v) => v === "mesa" && router.push("/mesas/?asignar=ventas")}
          />

          <Campo
            etiqueta="Nota (opcional)"
            placeholder="Sin cebolla, salsa aparte…"
            maxLength={140}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
          />

          <Selector
            etiqueta="Empleado"
            value={empleadoId ?? ""}
            onChange={(e) => setEmpleadoId(e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">Selecciona…</option>
            {menu.empleados.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
              </option>
            ))}
          </Selector>

          <Pago total={total} metodo={metodoPago} onMetodo={setMetodoPago} efectivo={efectivo} onEfectivo={setEfectivo} />

          <button onClick={limpiarPedido} className="w-full text-center text-xs font-semibold text-tinta-suave hover:text-salsa">
            Vaciar carrito
          </button>
        </>
      )}
    </fieldset>
  );

  const pieOrden = (
    <div className="w-full space-y-2">
      {avisoPendiente}
      <div className="flex items-baseline justify-between">
        <span className="text-sm text-tinta-suave">
          Total · {piezas} {piezas === 1 ? "pieza" : "piezas"}
        </span>
        <span className="cifras font-display text-3xl font-bold text-tinta">{dinero(total)}</span>
      </div>
      {items.length > 0 && cambio !== null && (
        <div className={`flex items-baseline justify-between font-bold ${cambio < 0 ? "text-salsa" : "text-cilantro"}`}>
          <span className="text-sm">{cambio < 0 ? "Faltan" : "Cambio"}</span>
          <span className="cifras font-display text-xl">{dinero(Math.abs(cambio))}</span>
        </div>
      )}
      <Boton tamano="grande" className="w-full" onClick={pedirConfirmacion} disabled={enviando || items.length === 0}>
        {pendiente ? "Reintentar cobro" : "Cobrar"}
      </Boton>
    </div>
  );

  return (
    <div className="lg:flex lg:gap-6">
      {/* Catálogo */}
      <section className="min-w-0 flex-1">
        <Catalogo menu={menu} enPedido={(id) => items.find((i) => i.producto_id === id)?.cantidad ?? 0} onElegir={agregar} />
      </section>

      {/* Carrito: columna fija en pantallas grandes */}
      <aside className="hidden w-80 shrink-0 lg:block">
        <div className="sticky top-8 flex h-[calc(100dvh-4rem)] flex-col rounded-xl border border-borde bg-white p-4">
          <h2 className="mb-3 flex items-center gap-2 font-display text-lg font-bold">
            <ShoppingCart size={18} className="text-salsa" /> Orden
          </h2>
          <div className="-mx-4 flex-1 overflow-y-auto px-4">{contenidoOrden}</div>
          <div className="mt-3 border-t border-borde pt-3">{pieOrden}</div>
        </div>
      </aside>

      {/* Carrito: botón flotante + hoja en pantallas chicas */}
      <button
        onClick={() => setCarritoMovil(true)}
        className="fixed inset-x-4 bottom-20 z-30 flex items-center justify-between rounded-xl bg-salsa px-4 py-3 text-white shadow-lg md:bottom-6 md:left-auto md:right-8 md:w-80 lg:hidden"
      >
        <span className="flex items-center gap-2 font-semibold">
          <ShoppingCart size={18} />
          {ultimaVenta ? `Venta #${ultimaVenta.id} registrada` : `Ver orden ${piezas > 0 ? `(${piezas})` : ""}`}
        </span>
        <span className="cifras font-bold">
          {!ultimaVenta ? dinero(total) : ultimaVenta.cambio !== null ? `Cambio ${dinero(ultimaVenta.cambio)}` : dinero(ultimaVenta.total)}
        </span>
      </button>

      <Modal abierto={carritoMovil} titulo="Orden" onCerrar={() => setCarritoMovil(false)} pie={pieOrden}>
        {contenidoOrden}
      </Modal>

      <Modal
        abierto={confirmando}
        titulo="Confirmar venta"
        onCerrar={() => !enviando && setConfirmando(false)}
        pie={
          <>
            <Boton variante="secundario" tamano="grande" onClick={() => setConfirmando(false)} disabled={enviando}>
              Volver
            </Boton>
            <Boton tamano="grande" className="flex-1" onClick={cobrar} disabled={enviando}>
              {enviando ? "Registrando…" : `${pendiente ? "Reintentar" : "Confirmar"} ${dinero(total)}`}
            </Boton>
          </>
        }
      >
        {pendiente && <div className="mb-3">{avisoPendiente}</div>}
        <dl className="space-y-2 text-sm">
          <Renglon titulo="Servicio">Para llevar</Renglon>
          <Renglon titulo="Pago">{etiquetaPago(metodoPago)}</Renglon>
          {nota.trim() && <Renglon titulo="Nota">{nota.trim()}</Renglon>}
          <Renglon titulo={`Total · ${piezas} ${piezas === 1 ? "pieza" : "piezas"}`}>{dinero(total)}</Renglon>
          {cambio !== null && (
            <>
              <Renglon titulo="Paga con">{dinero(recibido)}</Renglon>
              <div className="flex items-baseline justify-between rounded-lg bg-cilantro-suave px-3 py-2 text-cilantro">
                <dt className="font-semibold">Cambio</dt>
                <dd className="cifras font-display text-3xl font-bold">{dinero(cambio)}</dd>
              </div>
            </>
          )}
        </dl>
      </Modal>

      {editandoPrecio && (
        <ModalPrecio
          item={editandoPrecio}
          onCerrar={() => setEditandoPrecio(null)}
          onGuardar={(precio) => {
            setItems((a) => a.map((i) => (i.producto_id === editandoPrecio.producto_id ? { ...i, precio } : i)));
            setEditandoPrecio(null);
          }}
        />
      )}
    </div>
  );
}

function Renglon({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="shrink-0 text-tinta-suave">{titulo}</dt>
      <dd className="cifras min-w-0 break-words text-right font-semibold">{children}</dd>
    </div>
  );
}
