"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, CheckCircle2, CircleDashed, Minus, Pencil, Plus, WifiOff } from "lucide-react";
import { mensajeError } from "@/lib/supabase";
import { centavos, nuevoPedidoId } from "@/lib/cobro";
import { dinero } from "@/lib/formato";
import { useSesion } from "@/lib/sesion";
import {
  BORRADOR_VACIO,
  agregarItem,
  agrupar,
  cambiarItem,
  deOtroDia,
  elegirRenglones,
  firmaDe,
  guardarBorrador,
  leerBorrador,
  leerEmpleado,
  mandar,
  piezasDe,
  recordarEmpleado,
  sumarABorrador,
  tiempoAbierta,
  totalDe,
  type Borrador,
  type Envio,
  type Grupo,
} from "@/lib/cuentas";
import { useAvisoAlSalir } from "@/lib/usarAvisoAlSalir";
import type { Menu } from "@/lib/usarMenu";
import type { Cuenta, ItemCarrito, Mesa, MetodoPago, VentaCobrada } from "@/lib/types";
import { Catalogo } from "@/components/Catalogo";
import { ControlesDemo } from "@/components/ControlesDemo";
import { LineaPedido, ModalPrecio } from "@/components/LineaPedido";
import { Boton, BotonIcono, Campo, Selector, Tarjeta, Vacio, useAvisos } from "@/components/ui";
import { ModalCambiarMesa, ModalCancelar, ModalDividir, ModalNota, ModalQuitar } from "./Modales";
import { ModalCobro } from "./ModalCobro";

type Abierto = "cobro" | "nota" | "dividir" | "mesa" | "cancelar" | { quitar: Grupo } | { precio: ItemCarrito } | null;

/** Una cuenta de mesa: lo que falta guardar (de este celular) y lo ya guardado (de todos). */
export function PantallaCuenta({
  clave,
  nueva,
  cobrarAlEntrar,
  mesas,
  menu,
  cuentas,
  sinConexion,
  ahora,
  recargar,
}: {
  clave: string;
  /** Todavía no se abre: dónde quedaría */
  nueva: { mesa_id: number; numero: number } | null;
  cobrarAlEntrar: boolean;
  mesas: Mesa[];
  menu: Menu;
  cuentas: Cuenta[];
  sinConexion: boolean;
  ahora: number;
  recargar: () => Promise<Cuenta[] | null>;
}) {
  const router = useRouter();
  const { esAdmin } = useSesion();
  const { avisar, confirmar } = useAvisos();

  const cuenta = nueva ? null : (cuentas.find((c) => c.id === clave) ?? null);
  const [borrador, setBorrador] = useState<Borrador>(() => leerBorrador(clave));
  const { items, pendiente } = borrador;
  const [empleadoId, setEmpleadoId] = useState(leerEmpleado);
  const [vista, setVista] = useState<"cuenta" | "productos">(nueva && items.length === 0 ? "productos" : "cuenta");
  const [abierto, setAbierto] = useState<Abierto>(cobrarAlEntrar ? "cobro" : null);
  const [enviando, setEnviando] = useState(false);
  const [venta, setVenta] = useState<{ id: number; total: number; cambio: number | null } | null>(null);
  const cerrar = () => setAbierto(null);

  useEffect(() => guardarBorrador(clave, borrador), [clave, borrador]);

  // Si se recarga la página, no hay que volver a abrir el cobro
  useEffect(() => {
    if (cobrarAlEntrar) window.history.replaceState(null, "", `/mesas/cuenta/?id=${clave}`);
  }, [cobrarAlEntrar, clave]);

  /* --- Dónde está la cuenta --- */
  const lugar = cuenta ?? nueva;
  const mesa = mesas.find((m) => m.id === lugar?.mesa_id) ?? null;
  const vecinas = cuentas.filter((c) => c.mesa_id === mesa?.id && c.id !== cuenta?.id);
  const otra = vecinas.find((c) => c.numero !== lugar?.numero) ?? null;
  /** Otro celular abrió esta misma cuenta mientras aquí se capturaba */
  const adelantada = nueva ? (vecinas.find((c) => c.numero === nueva.numero) ?? null) : null;
  const divisible = mesa?.max_cuentas === 2;
  const nombre = mesa ? (divisible && (otra || lugar!.numero === 2) ? `${mesa.nombre} · Cuenta ${lugar!.numero}` : mesa.nombre) : "Cuenta";

  const irAAdelantada = adelantada && !pendiente && items.length === 0 && !enviando ? adelantada.id : null;
  useEffect(() => {
    if (irAAdelantada) router.replace(`/mesas/cuenta/?id=${irAAdelantada}`);
  }, [irAAdelantada, router]);

  const grupos = cuenta ? agrupar(cuenta) : [];
  const guardado = totalDe(grupos);
  const porGuardar = totalDe(items);
  const piezasNuevas = piezasDe(items);

  /* --- Cambios hechos en otro celular --- */
  const firma = cuenta && firmaDe(cuenta);
  const firmaVista = useRef(firma);
  const cambioAjeno = useRef<() => void>(() => {});
  useEffect(() => {
    cambioAjeno.current = () => {
      if (abierto === "cobro" || abierto === "dividir" || (abierto && typeof abierto === "object" && "quitar" in abierto)) {
        cerrar();
        avisar("La cuenta cambió en otro celular. Revísala antes de seguir.", "error");
      } else {
        avisar("La cuenta cambió en otro celular");
      }
    };
  });
  useEffect(() => {
    if (firma === firmaVista.current) return;
    const antes = firmaVista.current;
    firmaVista.current = firma;
    if (antes && firma && !enviando) cambioAjeno.current();
  }, [firma, enviando]);

  /* --- Salir con algo sin guardar --- */
  const sinGuardar = !venta && (items.length > 0 || !!pendiente || enviando);
  useAvisoAlSalir(sinGuardar, async () => {
    if (pendiente || enviando) {
      return confirmar({
        titulo: "Falta reintentar",
        mensaje: "No sabemos si el último cambio llegó a la cuenta. Si sales, no se pierde: queda en este celular para reintentar.",
        textoConfirmar: "Salir",
        textoCancelar: "Quedarme",
      });
    }
    const salir = await confirmar({
      titulo: "Hay productos sin guardar",
      mensaje: `${piezasNuevas} ${piezasNuevas === 1 ? "producto no se ha guardado" : "productos no se han guardado"} en la cuenta. Si sales, se descartan.`,
      textoConfirmar: "Salir sin guardar",
      textoCancelar: "Quedarme",
    });
    if (salir) {
      guardarBorrador(clave, BORRADOR_VACIO);
      setBorrador(BORRADOR_VACIO);
    }
    return salir;
  });

  /* --- Capturar --- */
  const editar = (f: (i: ItemCarrito[]) => ItemCarrito[]) =>
    setBorrador((b) => {
      const nuevos = f(b.items);
      return nuevos.length === 0 && cuenta ? BORRADOR_VACIO : { ...b, items: nuevos };
    });

  function elegirEmpleado(id: number | null) {
    setEmpleadoId(id);
    recordarEmpleado(id);
  }

  /* --- Mandar a la base --- */
  async function enviar(e: Envio) {
    const esReintento = !!pendiente;
    setEnviando(true);
    // Se guarda antes de mandar: si el celular se apaga a medio envío, al volver se puede reintentar
    guardarBorrador(clave, { ...borrador, pendiente: e });
    const r = await mandar(e, esReintento);
    if (r.tipo === "corte") {
      setBorrador((b) => ({ ...b, pendiente: e }));
      setAbierto(null);
      setEnviando(false);
      return;
    }
    if (r.tipo === "error") {
      setBorrador((b) => ({ ...b, pendiente: null }));
      guardarBorrador(clave, { ...borrador, pendiente: null });
      avisar(mensajeError(r.error), "error");
      if (r.error.hint) setAbierto(null); // la cuenta o la mesa ya no están como se veían
    } else {
      await terminar(e, r.data as { estado: string; total: number });
      if (e.fn === "abrir_cuenta") return; // ya va en camino a la cuenta: esta pantalla se cierra
    }
    // Este cambio es de este celular: no hay que avisar que "cambió en otro"
    const mia = (await recargar())?.find((c) => c.id === clave);
    firmaVista.current = mia ? firmaDe(mia) : null;
    setEnviando(false);
  }

  /** La base ya lo aplicó. */
  async function terminar(e: Envio, data: { estado: string; total: number }) {
    const guardaItems = e.fn === "abrir_cuenta" || e.fn === "agregar_a_cuenta";
    const queda = guardaItems ? BORRADOR_VACIO : { ...borrador, pendiente: null };
    guardarBorrador(clave, queda);
    setBorrador(queda);
    setAbierto(null);

    switch (e.fn) {
      case "abrir_cuenta":
        avisar("Cuenta abierta");
        await recargar();
        return router.replace(`/mesas/cuenta/?id=${e.args.p_cuenta_id}${e.luegoCobrar ? "&cobrar=1" : ""}`);
      case "agregar_a_cuenta": {
        const esperado = centavos(guardado + porGuardar);
        if (cuenta && Number(data.total) !== esperado)
          avisar(`Revisa la cuenta: quedó en ${dinero(data.total)}. Cambió un precio u otro celular la modificó.`, "error");
        else avisar("Guardado en la cuenta");
        setVista("cuenta");
        if (e.luegoCobrar) setAbierto("cobro");
        return;
      }
      case "quitar_de_cuenta":
        if (data.estado !== "vacia") return avisar("Producto quitado");
        avisar("La cuenta quedó vacía y se cerró");
        return router.push("/mesas/");
      case "cambiar_nota_cuenta":
        return avisar(e.args.p_nota ? "Nota guardada" : "Nota borrada");
      case "pasar_productos":
        return avisar("Productos pasados a la otra cuenta");
      case "juntar_cuentas":
        avisar("Cuentas juntas");
        if (e.args.p_destino !== clave) router.replace(`/mesas/cuenta/?id=${e.args.p_destino}`);
        return;
      case "cambiar_mesa":
        return avisar("Cuenta cambiada de mesa");
      case "cancelar_cuenta":
        avisar("Cuenta cancelada");
        return router.push("/mesas/");
      case "cobrar_cuenta": {
        const v = data as unknown as VentaCobrada;
        const pago = v.efectivo_recibido;
        setVenta({
          id: v.venta_id,
          total: Number(v.total),
          cambio: pago === null ? null : centavos(Number(pago) - Number(v.total)),
        });
      }
    }
  }

  function guardar(luegoCobrar: boolean) {
    if (items.length === 0) return;
    // Sin precio se usa el del menú; solo se manda cuando es especial
    const p_items = items.map((i) => ({
      producto_id: i.producto_id,
      cantidad: i.cantidad,
      ...(i.precio !== i.precio_catalogo && { precio: i.precio }),
    }));
    const nota = borrador.nota?.trim() ?? null;
    if (!nueva)
      return enviar({
        fn: "agregar_a_cuenta",
        args: { p_operacion: nuevoPedidoId(), p_cuenta_id: clave, p_items, p_nota: nota },
        titulo: "guardar en la cuenta",
        luegoCobrar,
      });
    if (!empleadoId || !menu.empleados.some((e) => e.id === empleadoId)) {
      setVista("cuenta");
      return avisar("Selecciona qué empleado atiende", "error");
    }
    return enviar({
      fn: "abrir_cuenta",
      args: {
        p_cuenta_id: nuevoPedidoId(),
        p_mesa_id: nueva.mesa_id,
        p_numero: nueva.numero,
        p_empleado_id: empleadoId,
        p_items,
        p_nota: nota || null,
      },
      titulo: "abrir la cuenta",
      luegoCobrar,
    });
  }

  function cobrar(metodo: MetodoPago, recibido: number | null, empleado: number) {
    recordarEmpleado(empleado);
    enviar({
      fn: "cobrar_cuenta",
      args: {
        p_cuenta_id: clave,
        p_productos: grupos.map(({ producto_id, cantidad, precio }) => ({ producto_id, cantidad, precio })),
        p_metodo_pago: metodo,
        p_efectivo_recibido: recibido,
        p_empleado_id: empleado,
      },
      titulo: `cobrar ${dinero(guardado)}`,
    });
  }

  async function juntar() {
    if (!cuenta || !otra) return;
    const [destino, origen] = cuenta.numero === 1 ? [cuenta, otra] : [otra, cuenta];
    if (leerBorrador(otra.id).items.length > 0 || leerBorrador(otra.id).pendiente)
      return avisar(`Primero guarda lo que falta en la cuenta ${otra.numero}`, "error");
    const ok = await confirmar({
      titulo: "¿Juntar las dos cuentas?",
      mensaje: `Quedará una sola cuenta de ${dinero(guardado + totalDe(otra.cuenta_producto))} en ${mesa?.nombre}.`,
      textoConfirmar: "Juntar",
    });
    if (ok)
      enviar({
        fn: "juntar_cuentas",
        args: { p_operacion: nuevoPedidoId(), p_origen: origen.id, p_destino: destino.id },
        titulo: "juntar las cuentas",
      });
  }

  /** Dividir, cambiar de mesa… trabajan con lo guardado: primero hay que guardar lo demás. */
  function conTodoGuardado(hacer: () => void) {
    if (items.length > 0) return avisar("Primero guarda los productos que faltan", "error");
    hacer();
  }

  /* ---------------------------------------------------------------- */
  if (venta) {
    return (
      <div className="mx-auto max-w-sm py-6 text-center">
        <div className="rounded-2xl bg-cilantro-suave p-6 text-cilantro">
          <CheckCircle2 size={40} className="mx-auto mb-2" />
          <h1 className="font-display text-xl font-bold">Venta #{venta.id} registrada</h1>
          <p className="cifras">{dinero(venta.total)}</p>
          {venta.cambio !== null && <p className="cifras mt-2 font-display text-3xl font-bold">Cambio {dinero(venta.cambio)}</p>}
        </div>
        <div className="mt-6 space-y-3">
          <Boton tamano="grande" className="w-full" onClick={() => router.push("/mesas/")}>
            Volver a Mesas
          </Boton>
          <Link href={`/historial/ticket/?id=${venta.id}`} className="block py-2 font-semibold text-salsa underline">
            Ver ticket
          </Link>
        </div>
      </div>
    );
  }

  if (irAAdelantada) return null;

  const cerrada = !nueva && !cuenta;
  const bloqueado = enviando || !!pendiente;

  return (
    <div className="mx-auto max-w-6xl pb-32 lg:pb-0">
      <div className="mb-3 flex items-center gap-1">
        <Link href="/mesas/" aria-label="Volver a Mesas" className="-ml-2 flex size-11 shrink-0 items-center justify-center rounded-lg text-tinta-suave">
          <ArrowLeft size={22} />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-xl font-bold leading-tight">{nombre}</h1>
          <p className={`truncate text-sm ${cuenta && deOtroDia(cuenta.abierta_en) ? "font-semibold text-salsa" : "text-tinta-suave"}`}>
            {cuenta
              ? `${tiempoAbierta(cuenta.abierta_en, ahora)}${cuenta.empleado ? ` · ${cuenta.empleado.nombre}` : ""}`
              : nueva
                ? "Cuenta nueva: se abre al guardar"
                : "Cerrada"}
          </p>
        </div>
      </div>

      {divisible && !cerrada && (
        <nav aria-label="Cuentas de la mesa" className="mb-3 flex gap-1 rounded-lg bg-white p-1 ring-1 ring-borde">
          {[1, 2].map((n) => {
            const c = cuentas.find((x) => x.mesa_id === mesa!.id && x.numero === n);
            const aqui = lugar!.numero === n;
            const estilo = `flex min-h-11 flex-1 items-center justify-center rounded-md px-2 text-sm font-semibold ${
              aqui ? "bg-salsa text-white" : "text-tinta-suave"
            }`;
            const texto = c ? `Cuenta ${n} · ${dinero(totalDe(c.cuenta_producto))}` : aqui ? `Cuenta ${n}` : `+ Cuenta ${n}`;
            return aqui ? (
              <span key={n} aria-current="page" className={estilo}>
                {texto}
              </span>
            ) : (
              <Link key={n} href={c ? `/mesas/cuenta/?id=${c.id}` : `/mesas/cuenta/?mesa=${mesa!.id}&numero=${n}`} replace className={estilo}>
                {texto}
              </Link>
            );
          })}
        </nav>
      )}

      <ControlesDemo cuentaId={cuenta?.id} onCambio={recargar} />

      {sinConexion && !pendiente && (
        <p className="mb-3 rounded-lg bg-maiz/20 px-3 py-2 text-sm">Sin conexión: lo que ves puede no estar al día.</p>
      )}

      {pendiente && (
        <div role="alert" className="mb-3 rounded-xl border-2 border-salsa bg-white p-4">
          <p className="flex items-center gap-2 font-bold text-salsa">
            <WifiOff size={18} /> Se cortó la conexión al {pendiente.titulo}
          </p>
          <p className="mt-1 text-sm text-tinta-suave">
            No sabemos si llegó. Reintenta: si ya estaba, no se repite ni se cobra dos veces.
          </p>
          <Boton tamano="grande" className="mt-3 w-full" disabled={enviando} onClick={() => enviar(pendiente)}>
            {enviando ? "Reintentando…" : "Reintentar"}
          </Boton>
        </div>
      )}

      {cerrada && !pendiente ? (
        <Vacio>
          <p className="font-semibold text-tinta">Esta cuenta ya no está abierta.</p>
          <p className="mb-4 mt-1">Se cobró, se juntó con otra o se cerró en otro celular.</p>
          {items.length > 0 && (
            <div className="mb-4 rounded-lg bg-maiz/20 p-3 text-left text-tinta">
              <p className="font-semibold">Te faltó guardar:</p>
              {items.map((i) => (
                <p key={i.producto_id}>
                  {i.cantidad}× {i.nombre}
                </p>
              ))}
              <Boton className="mt-3 w-full" onClick={() => router.push(`/mesas/?asignar=${clave}`)}>
                Ponerlos en otra mesa
              </Boton>
            </div>
          )}
          <Boton variante="secundario" onClick={() => router.push("/mesas/")}>
            Ver mesas
          </Boton>
        </Vacio>
      ) : (
        <div className="lg:flex lg:gap-6">
          <section aria-label="Agregar productos" className={`min-w-0 flex-1 ${vista === "productos" ? "" : "hidden"} lg:block`}>
            <fieldset disabled={bloqueado} className={`min-w-0 ${bloqueado ? "opacity-60" : ""}`}>
              <Catalogo
                menu={menu}
                enPedido={(id) => items.find((i) => i.producto_id === id)?.cantidad ?? 0}
                onElegir={(p) => editar((a) => agregarItem(a, p))}
              />
            </fieldset>
          </section>

          <fieldset
            disabled={bloqueado}
            className={`min-w-0 space-y-4 lg:block lg:w-96 lg:shrink-0 lg:pb-40 ${vista === "cuenta" ? "" : "hidden"} ${bloqueado ? "opacity-60" : ""}`}
          >
            {adelantada && items.length > 0 && !pendiente && (
              <div className="rounded-xl border-2 border-salsa bg-white p-4 text-sm">
                <p className="font-semibold">Otro celular ya abrió esta cuenta.</p>
                <Boton
                  className="mt-3 w-full"
                  onClick={() => {
                    sumarABorrador(adelantada.id, items, borrador.nota, adelantada.nota);
                    guardarBorrador(clave, BORRADOR_VACIO);
                    setBorrador(BORRADOR_VACIO);
                    router.replace(`/mesas/cuenta/?id=${adelantada.id}`);
                  }}
                >
                  Llevar aquí lo que capturé
                </Boton>
              </div>
            )}

            {(nueva || items.length > 0) && (
              <section aria-label="Por guardar" className="rounded-xl border-2 border-dashed border-maiz bg-maiz/15 p-3">
                <h2 className="mb-2 flex items-center gap-2 font-bold">
                  <CircleDashed size={18} className="text-[#8a5a00]" /> Por guardar
                  <span className="cifras ml-auto">{dinero(porGuardar)}</span>
                </h2>
                {items.length === 0 ? (
                  <p className="py-3 text-center text-sm text-tinta-suave">Todavía no agregas productos.</p>
                ) : (
                  <div className="space-y-2">
                    {items.map((i) => (
                      <LineaPedido
                        key={i.producto_id}
                        item={i}
                        onPrecio={() => setAbierto({ precio: i })}
                        onCambiar={(delta) => editar((a) => cambiarItem(a, i.producto_id, delta))}
                        onQuitar={() => editar((a) => a.filter((x) => x.producto_id !== i.producto_id))}
                      />
                    ))}
                    {/* En una cuenta abierta la nota se edita abajo; aquí solo si vino de otra pantalla */}
                    {(nueva || borrador.nota !== null) && (
                      <Campo
                        etiqueta="Nota de la cuenta (opcional)"
                        placeholder="Sin cebolla, salsa aparte…"
                        maxLength={140}
                        value={borrador.nota ?? ""}
                        onChange={(e) => setBorrador((b) => ({ ...b, nota: e.target.value }))}
                      />
                    )}
                  </div>
                )}
                {nueva && (
                  <Selector
                    className="mt-2"
                    etiqueta="Empleado"
                    value={empleadoId ?? ""}
                    onChange={(e) => elegirEmpleado(e.target.value ? Number(e.target.value) : null)}
                  >
                    <option value="">Selecciona…</option>
                    {menu.empleados.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.nombre}
                      </option>
                    ))}
                  </Selector>
                )}
              </section>
            )}

            {cuenta && (
              <section aria-label="Guardado en la cuenta">
                <h2 className="mb-2 flex items-center gap-2 font-bold">
                  <Check size={18} className="text-cilantro" /> Guardado en la cuenta
                  <span className="cifras ml-auto">{dinero(guardado)}</span>
                </h2>
                <Tarjeta className="divide-y divide-borde">
                  {grupos.map((g) => (
                    <div key={g.clave} className="flex min-h-14 items-center gap-2 py-1.5 pl-3 pr-1.5">
                      <span className="cifras w-8 shrink-0 text-lg font-bold">{g.cantidad}×</span>
                      <span className="min-w-0 flex-1">
                        <span className="block break-words text-sm font-semibold leading-tight">{g.nombre}</span>
                        <span className="cifras text-xs text-tinta-suave">{dinero(g.precio)} c/u</span>
                      </span>
                      <span className="cifras text-sm font-bold">{dinero(g.precio * g.cantidad)}</span>
                      <BotonIcono etiqueta={`Quitar ${g.nombre}`} className="size-11" onClick={() => setAbierto({ quitar: g })}>
                        <Minus size={18} />
                      </BotonIcono>
                      <BotonIcono
                        etiqueta={`Otro ${g.nombre}`}
                        className="-ml-2 size-11"
                        onClick={() => {
                          const p = menu.productos.find((x) => x.id === g.producto_id);
                          if (!p) return avisar(`${g.nombre} ya no está a la venta`, "error");
                          editar((a) => agregarItem(a, p));
                        }}
                      >
                        <Plus size={18} />
                      </BotonIcono>
                    </div>
                  ))}
                  <button
                    onClick={() => setAbierto("nota")}
                    className="flex min-h-12 w-full items-center gap-2 px-3 py-2 text-left text-sm transition active:bg-crema"
                  >
                    <span className="min-w-0 flex-1 break-words">
                      {cuenta.nota ? (
                        <>
                          <b>Nota:</b> {cuenta.nota}
                        </>
                      ) : (
                        <span className="text-tinta-suave">Agregar nota</span>
                      )}
                    </span>
                    <Pencil size={16} className="shrink-0 text-tinta-suave" />
                  </button>
                </Tarjeta>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Accion onClick={() => conTodoGuardado(() => router.push(`/mesas/ver/?id=${cuenta.id}`))}>Ver cuenta</Accion>
                  {divisible && (
                    <Accion onClick={() => conTodoGuardado(() => setAbierto("dividir"))}>
                      {otra ? `Pasar a la cuenta ${otra.numero}` : "Dividir"}
                    </Accion>
                  )}
                  {otra && <Accion onClick={() => conTodoGuardado(juntar)}>Juntar cuentas</Accion>}
                  <Accion onClick={() => conTodoGuardado(() => setAbierto("mesa"))}>Cambiar de mesa</Accion>
                  {esAdmin && (
                    <>
                      <Accion onClick={() => conTodoGuardado(() => router.push(`/mesas/registro/?cuenta=${cuenta.id}`))}>Registro</Accion>
                      <Accion peligro onClick={() => conTodoGuardado(() => setAbierto("cancelar"))}>
                        Cancelar cuenta
                      </Accion>
                    </>
                  )}
                </div>
              </section>
            )}
          </fieldset>
        </div>
      )}

      {/* Barra al alcance del pulgar */}
      {!cerrada && !pendiente && (
        <div className="fixed inset-x-0 bottom-[calc(3.4rem+env(safe-area-inset-bottom))] z-30 border-t border-borde bg-white px-4 pb-3.5 pt-2.5 shadow-[0_-4px_12px_rgb(0_0_0/0.06)] md:bottom-0 md:left-56 lg:left-auto lg:right-8 lg:w-96 lg:rounded-t-xl lg:border">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <span className="text-sm text-tinta-suave">
              {piezasNuevas > 0 ? (
                <b className="text-[#8a5a00]">
                  {piezasNuevas} sin guardar
                </b>
              ) : (
                "Total"
              )}
            </span>
            <span className="cifras font-display text-2xl font-bold">{dinero(centavos(guardado + porGuardar))}</span>
          </div>
          <div className="flex gap-2">
            {vista === "productos" ? (
              <Boton variante="secundario" tamano="grande" className="flex-1 !px-2 lg:hidden" onClick={() => setVista("cuenta")}>
                Ver pedido
              </Boton>
            ) : (
              <Boton variante="secundario" tamano="grande" className="flex-1 !px-2 lg:hidden" onClick={() => setVista("productos")} disabled={enviando}>
                <Plus size={18} /> Agregar
              </Boton>
            )}
            {items.length > 0 ? (
              <>
                {vista === "cuenta" && (
                  <Boton variante="secundario" tamano="grande" className="flex-1 !px-2 !text-sm" disabled={enviando} onClick={() => guardar(true)}>
                    Guardar y cobrar
                  </Boton>
                )}
                <Boton tamano="grande" className="flex-[1.3] !px-2" disabled={enviando} onClick={() => guardar(false)}>
                  {enviando ? "Guardando…" : "Guardar"}
                </Boton>
              </>
            ) : (
              <Boton tamano="grande" className="flex-[1.3]" disabled={enviando || !cuenta} onClick={() => setAbierto("cobro")}>
                Cobrar
              </Boton>
            )}
          </div>
        </div>
      )}

      {abierto === "cobro" && cuenta && (
        <ModalCobro
          titulo={`Cobrar ${nombre}`}
          total={guardado}
          grupos={grupos}
          empleados={menu.empleados}
          empleadoInicial={cuenta.empleado_id}
          enviando={enviando}
          onCerrar={cerrar}
          onCobrar={cobrar}
        />
      )}
      {abierto === "nota" && cuenta && (
        <ModalNota
          nota={cuenta.nota ?? ""}
          enviando={enviando}
          onCerrar={cerrar}
          onGuardar={(nota) =>
            enviar({
              fn: "cambiar_nota_cuenta",
              args: { p_operacion: nuevoPedidoId(), p_cuenta_id: cuenta.id, p_nota: nota },
              titulo: nota ? "guardar la nota" : "borrar la nota",
            })
          }
        />
      )}
      {abierto === "dividir" && cuenta && (
        <ModalDividir
          grupos={grupos}
          destino={otra ? otra.numero : 3 - cuenta.numero}
          abreCuenta={!otra}
          enviando={enviando}
          onCerrar={cerrar}
          onPasar={(elegidos) =>
            enviar({
              fn: "pasar_productos",
              args: {
                p_operacion: nuevoPedidoId(),
                p_origen: cuenta.id,
                p_destino: otra?.id ?? nuevoPedidoId(),
                p_renglones: elegidos,
              },
              titulo: "pasar los productos",
            })
          }
        />
      )}
      {abierto === "mesa" && cuenta && (
        <ModalCambiarMesa
          mesas={mesas.filter((m) => m.id !== cuenta.mesa_id)}
          cuentas={cuentas}
          enviando={enviando}
          onCerrar={cerrar}
          onElegir={(m) =>
            enviar({
              fn: "cambiar_mesa",
              args: { p_operacion: nuevoPedidoId(), p_cuenta_id: cuenta.id, p_mesa_id: m.id },
              titulo: "cambiar de mesa",
            })
          }
        />
      )}
      {abierto === "cancelar" && cuenta && (
        <ModalCancelar
          nombre={nombre}
          total={guardado}
          enviando={enviando}
          onCerrar={cerrar}
          onCancelar={(motivo) =>
            enviar({
              fn: "cancelar_cuenta",
              args: { p_operacion: nuevoPedidoId(), p_cuenta_id: cuenta.id, p_motivo: motivo },
              titulo: "cancelar la cuenta",
            })
          }
        />
      )}
      {abierto && typeof abierto === "object" && "quitar" in abierto && (
        <ModalQuitar
          grupo={abierto.quitar}
          ultimo={grupos.length === 1}
          enviando={enviando}
          onCerrar={cerrar}
          onQuitar={(n) =>
            enviar({
              fn: "quitar_de_cuenta",
              args: { p_operacion: nuevoPedidoId(), p_cuenta_id: clave, p_renglones: elegirRenglones(abierto.quitar, n) },
              titulo: "quitar el producto",
            })
          }
        />
      )}
      {abierto && typeof abierto === "object" && "precio" in abierto && (
        <ModalPrecio
          item={abierto.precio}
          onCerrar={cerrar}
          onGuardar={(precio) => {
            editar((a) => a.map((i) => (i.producto_id === abierto.precio.producto_id ? { ...i, precio } : i)));
            cerrar();
          }}
        />
      )}
    </div>
  );
}

function Accion({ onClick, peligro, children }: { onClick: () => void; peligro?: boolean; children: React.ReactNode }) {
  return (
    <Boton variante={peligro ? "peligro" : "secundario"} className="h-11 !px-2" onClick={onClick}>
      {children}
    </Boton>
  );
}
