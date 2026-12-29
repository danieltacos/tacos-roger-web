"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import Link from "next/link";
import { Minus, Pencil, Plus, Search, ShoppingCart, Trash2 } from "lucide-react";
import { mensajeError, supabase } from "@/lib/supabase";
import { dinero, numero } from "@/lib/formato";
import {
  billetesPara,
  centavos,
  leerMonto,
  nuevoPedidoId,
  rechazoSeguro,
  revisarInsumos,
  type InsumoReceta,
} from "@/lib/cobro";
import {
  METODOS_PAGO,
  etiquetaPago,
  type Categoria,
  type Empleado,
  type ItemCarrito,
  type MetodoPago,
  type Producto,
  type Servicio,
  type VentaCobrada,
} from "@/lib/types";
import { Boton, BotonIcono, Campo, Cargando, Modal, Selector, Vacio, useAvisos } from "@/components/ui";

const CLAVE_CARRITO = "tacos-roger:carrito";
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
  servicio: Servicio;
  mesa: string;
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
  const [cargando, setCargando] = useState(true);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [empleados, setEmpleados] = useState<Empleado[]>([]);
  const [recetas, setRecetas] = useState<InsumoReceta[]>([]);

  const [filtroCategoria, setFiltroCategoria] = useState<number | null>(null);
  const [busqueda, setBusqueda] = useState("");

  const [items, setItems] = useState<ItemCarrito[]>([]);
  const [empleadoId, setEmpleadoId] = useState<number | null>(null);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>("efectivo");
  const [pedidoId, setPedidoId] = useState<string | null>(null);
  const [pendiente, setPendiente] = useState(false);
  const [servicio, setServicio] = useState<Servicio>("llevar");
  const [mesa, setMesa] = useState("");
  const [nota, setNota] = useState("");
  const [efectivo, setEfectivo] = useState("");
  const [carritoListo, setCarritoListo] = useState(false);

  const [enviando, setEnviando] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const abiertaEn = useRef(0);
  const [ultimaVenta, setUltimaVenta] = useState<{ id: number; total: number; cambio: number | null } | null>(null);
  const [carritoMovil, setCarritoMovil] = useState(false);
  const [editandoPrecio, setEditandoPrecio] = useState<ItemCarrito | null>(null);
  const [precioTexto, setPrecioTexto] = useState("");

  /* --- Carga inicial --- */
  useEffect(() => {
    (async () => {
      const [p, c, e] = await Promise.all([
        supabase
          .from("producto")
          .select("id, nombre, precio, categoria_id, imagen_url, activo, categoria(nombre)")
          .eq("activo", true)
          .order("nombre"),
        supabase.from("categoria").select("id, nombre, activo").eq("activo", true).order("nombre"),
        supabase.from("empleado").select("id, nombre, activo").eq("activo", true).order("nombre"),
      ]);
      const error = p.error ?? c.error ?? e.error;
      if (error) avisar(mensajeError(error), "error");
      setProductos((p.data ?? []) as unknown as Producto[]);
      setCategorias((c.data ?? []) as Categoria[]);
      setEmpleados((e.data ?? []) as Empleado[]);
      setCargando(false);
    })();
  }, [avisar]);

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
      setServicio(g.servicio ?? "llevar");
      setMesa(g.mesa ?? "");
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
        JSON.stringify({ pedidoId, pendiente, items, empleadoId, metodoPago, servicio, mesa, nota, efectivo }),
      );
    } catch {
      /* sin almacenamiento disponible: el carrito solo vive en memoria */
    }
  }, [pedidoId, pendiente, items, empleadoId, metodoPago, servicio, mesa, nota, efectivo, carritoListo]);

  /* --- Derivados --- */
  const visibles = useMemo(() => {
    const b = busqueda.trim().toLowerCase();
    return productos.filter(
      (p) => (filtroCategoria === null || p.categoria_id === filtroCategoria) && (!b || p.nombre.toLowerCase().includes(b)),
    );
  }, [productos, filtroCategoria, busqueda]);

  const total = centavos(items.reduce((s, i) => s + i.precio * i.cantidad, 0));
  const piezas = items.reduce((s, i) => s + i.cantidad, 0);

  // null = no se capturó con cuánto paga (es opcional)
  const recibido = metodoPago === "efectivo" ? leerMonto(efectivo) : null;
  const cambio = recibido === null || Number.isNaN(recibido) ? null : centavos(recibido - total);
  const avisoInsumos = useMemo(() => revisarInsumos(items, recetas), [items, recetas]);

  /* --- Acciones del carrito --- */
  function agregar(p: Producto) {
    if (pendiente) return avisar("Primero reintenta el cobro pendiente", "error");
    setUltimaVenta(null);
    if (items.length === 0) setPedidoId(nuevoPedidoId()); // empieza un pedido nuevo
    setItems((actual) => {
      const ya = actual.find((i) => i.producto_id === p.id);
      if (ya) return actual.map((i) => (i === ya ? { ...i, cantidad: i.cantidad + 1 } : i));
      const precio = Number(p.precio);
      return [...actual, { producto_id: p.id, nombre: p.nombre, precio, precio_catalogo: precio, cantidad: 1 }];
    });
  }

  const cambiarCantidad = (id: number, delta: number) =>
    setItems((a) =>
      a.map((i) => (i.producto_id === id ? { ...i, cantidad: i.cantidad + delta } : i)).filter((i) => i.cantidad > 0),
    );

  const quitar = (id: number) => setItems((a) => a.filter((i) => i.producto_id !== id));

  function abrirEditarPrecio(item: ItemCarrito) {
    setEditandoPrecio(item);
    setPrecioTexto(String(item.precio));
  }

  function guardarPrecio() {
    const valor = leerMonto(precioTexto); // null si está vacío: no se toma como $0
    if (!editandoPrecio || valor === null || Number.isNaN(valor)) {
      avisar("Escribe un precio válido (hasta 2 decimales)", "error");
      return;
    }
    setItems((a) => a.map((i) => (i.producto_id === editandoPrecio.producto_id ? { ...i, precio: valor } : i)));
    setEditandoPrecio(null);
  }

  function limpiarPedido() {
    setItems([]);
    setPedidoId(null);
    setPendiente(false);
    setMesa("");
    setNota("");
    setEfectivo("");
  }

  /** Primer toque: revisa los datos y abre la confirmación. */
  function pedirConfirmacion(e: MouseEvent) {
    if (items.length === 0) return avisar("Agrega al menos un producto", "error");
    if (empleadoId === null) return avisar("Selecciona qué empleado hizo la venta", "error");
    if (servicio === "mesa" && !(Number(mesa) > 0)) return avisar("Escribe el número de mesa", "error");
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
        p_servicio: servicio,
        p_pedido_id: pedidoId,
        p_mesa: servicio === "mesa" ? Number(mesa) : null,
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

  if (cargando) return <Cargando />;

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
            <div key={i.producto_id} className="rounded-lg border border-borde bg-papel p-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold">{i.nombre}</div>
                  <button
                    onClick={() => abrirEditarPrecio(i)}
                    className="cifras inline-flex items-center gap-1 text-xs text-tinta-suave hover:text-salsa"
                  >
                    {dinero(i.precio)} c/u
                    {i.precio !== i.precio_catalogo && <span className="font-semibold text-maiz">· especial</span>}
                    <Pencil size={11} />
                  </button>
                </div>
                <BotonIcono etiqueta={`Quitar ${i.nombre}`} onClick={() => quitar(i.producto_id)} className="size-7">
                  <Trash2 size={15} />
                </BotonIcono>
              </div>
              <div className="mt-2 flex items-center justify-between">
                <div className="flex items-center rounded-lg border border-borde bg-white">
                  <BotonIcono etiqueta="Uno menos" onClick={() => cambiarCantidad(i.producto_id, -1)} className="size-8">
                    <Minus size={15} />
                  </BotonIcono>
                  <span className="cifras w-8 text-center text-sm font-bold">{i.cantidad}</span>
                  <BotonIcono etiqueta="Uno más" onClick={() => cambiarCantidad(i.producto_id, 1)} className="size-8">
                    <Plus size={15} />
                  </BotonIcono>
                </div>
                <span className="cifras text-sm font-bold">{dinero(i.precio * i.cantidad)}</span>
              </div>
            </div>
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

          <div>
            <Opciones
              etiqueta="Servicio"
              valor={servicio}
              opciones={[
                { valor: "llevar", etiqueta: "Para llevar" },
                { valor: "mesa", etiqueta: "Mesa" },
              ]}
              onCambiar={setServicio}
            />
            {servicio === "mesa" && (
              <Campo
                className="mt-2"
                etiqueta="Número de mesa"
                inputMode="numeric"
                maxLength={4}
                value={mesa}
                onChange={(e) => setMesa(e.target.value.replace(/\D/g, ""))}
              />
            )}
          </div>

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
            {empleados.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre}
              </option>
            ))}
          </Selector>

          <Opciones
            etiqueta="Método de pago"
            valor={metodoPago}
            opciones={METODOS_PAGO}
            onCambiar={(m) => {
              setMetodoPago(m);
              if (m !== "efectivo") setEfectivo("");
            }}
          />

          {metodoPago === "efectivo" && (
            <div>
              <Campo
                etiqueta="Paga con (opcional)"
                inputMode="decimal"
                placeholder="0.00"
                value={efectivo}
                onChange={(e) => setEfectivo(e.target.value)}
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Chip activo={cambio === 0} onClick={() => setEfectivo(String(total))}>
                  Exacto
                </Chip>
                {billetesPara(total).map((b) => (
                  <Chip key={b} activo={recibido === b} onClick={() => setEfectivo(String(b))}>
                    ${b}
                  </Chip>
                ))}
              </div>
            </div>
          )}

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
        <div className="mb-4 flex flex-col gap-3">
          <div className="relative">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-tinta-suave" />
            <input
              type="search"
              placeholder="Buscar producto…"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              className="h-11 w-full rounded-xl border border-borde bg-white pl-9 pr-3 text-sm outline-none focus:border-salsa focus:ring-2 focus:ring-salsa/20"
            />
          </div>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
            <Chip activo={filtroCategoria === null} onClick={() => setFiltroCategoria(null)}>
              Todo
            </Chip>
            {categorias.map((c) => (
              <Chip key={c.id} activo={filtroCategoria === c.id} onClick={() => setFiltroCategoria(c.id)}>
                {c.nombre}
              </Chip>
            ))}
          </div>
        </div>

        {visibles.length === 0 ? (
          <Vacio>{productos.length === 0 ? "No hay productos activos. Agrégalos en Productos." : "Nada coincide con la búsqueda."}</Vacio>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {visibles.map((p) => {
              const enCarrito = items.find((i) => i.producto_id === p.id)?.cantidad ?? 0;
              return (
                <button
                  key={p.id}
                  onClick={() => agregar(p)}
                  className={`group relative overflow-hidden rounded-xl border bg-white text-left transition active:scale-[0.98] ${
                    enCarrito ? "border-salsa ring-2 ring-salsa/20" : "border-borde hover:border-salsa/50"
                  }`}
                >
                  <div className="aspect-[16/10] w-full bg-crema">
                    {p.imagen_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.imagen_url} alt="" className="size-full object-cover" loading="lazy" />
                    ) : (
                      <div className="flex size-full items-center justify-center font-display text-4xl font-bold text-salsa/25">
                        {p.nombre.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>
                  <div className="p-2.5">
                    <div className="line-clamp-2 text-sm font-semibold leading-tight">{p.nombre}</div>
                    <div className="cifras mt-1 text-sm font-bold text-salsa">{dinero(p.precio)}</div>
                  </div>
                  {enCarrito > 0 && (
                    <span className="cifras absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-salsa text-sm font-bold text-white shadow">
                      {enCarrito}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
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
          <Renglon titulo="Servicio">{servicio === "mesa" ? `Mesa ${Number(mesa)}` : "Para llevar"}</Renglon>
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

      <Modal
        abierto={!!editandoPrecio}
        titulo={`Precio especial: ${editandoPrecio?.nombre ?? ""}`}
        onCerrar={() => setEditandoPrecio(null)}
        pie={
          <>
            <Boton variante="secundario" onClick={() => setEditandoPrecio(null)}>
              Cancelar
            </Boton>
            <Boton onClick={guardarPrecio}>Guardar</Boton>
          </>
        }
      >
        <p className="mb-3 text-sm text-tinta-suave">
          Solo cambia el precio en esta venta. El de catálogo es {dinero(editandoPrecio?.precio_catalogo)}.
        </p>
        <input
          autoFocus
          inputMode="decimal"
          value={precioTexto}
          onChange={(e) => setPrecioTexto(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && guardarPrecio()}
          className="h-12 w-full rounded-lg border border-borde px-3 text-lg outline-none focus:border-salsa focus:ring-2 focus:ring-salsa/20"
        />
      </Modal>
    </div>
  );
}

function Chip({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-semibold transition ${
        activo ? "border-salsa bg-salsa text-white" : "border-borde bg-white text-tinta-suave hover:text-tinta"
      }`}
    >
      {children}
    </button>
  );
}

function Opciones<T extends string>({
  etiqueta,
  valor,
  opciones,
  onCambiar,
}: {
  etiqueta: string;
  valor: T;
  opciones: { valor: T; etiqueta: string }[];
  onCambiar: (valor: T) => void;
}) {
  return (
    <div role="group" aria-label={etiqueta}>
      <span className="text-xs font-semibold text-tinta-suave">{etiqueta}</span>
      <div className="mt-1 flex gap-1 rounded-lg bg-crema p-1">
        {opciones.map((o) => (
          <button
            key={o.valor}
            aria-pressed={valor === o.valor}
            onClick={() => onCambiar(o.valor)}
            className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition ${
              valor === o.valor ? "bg-white text-salsa shadow-sm" : "text-tinta-suave"
            }`}
          >
            {o.etiqueta}
          </button>
        ))}
      </div>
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
