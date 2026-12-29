"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ClipboardCheck, History, Pencil, Plus, Search, ShoppingBag, Trash2 } from "lucide-react";
import { mensajeError, supabase } from "@/lib/supabase";
import { leerCostos, type Costos } from "@/lib/costos";
import { dinero, numero } from "@/lib/formato";
import { estadoStock, ordenarInsumos, sinAcentos } from "@/lib/inventario";
import { useSesion } from "@/lib/sesion";
import type { Insumo } from "@/lib/types";
import {
  Boton,
  BotonIcono,
  Campo,
  Cargando,
  Encabezado,
  Etiqueta,
  Tarjeta,
  Vacio,
  useAvisos,
} from "@/components/ui";
import { ModalAjuste } from "./ModalAjuste";
import { ModalCompra } from "./ModalCompra";
import { ModalInsumo } from "./ModalInsumo";
import { ModalMovimientos } from "./ModalMovimientos";

type Filtro = "todos" | "bajo" | "conteo";

interface Uso {
  insumo_id: number;
  cantidad_usada: number;
  producto: { nombre: string; activo: boolean } | null;
}

type Abierto = { modal: "editar"; insumo: Insumo | null } | { modal: "compra" | "ajuste" | "movimientos"; insumo: Insumo };

export default function Insumos() {
  const { esAdmin } = useSesion();
  const { avisar, confirmar } = useAvisos();
  const [cargando, setCargando] = useState(true);
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [usos, setUsos] = useState<Uso[] | null>(null);
  const [costos, setCostos] = useState<Costos | null>(null);
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [abierto, setAbierto] = useState<Abierto | null>(null);
  const cerrar = useCallback(() => setAbierto(null), []);

  const cargar = useCallback(async () => {
    let q = supabase
      .from("insumo")
      .select("id, nombre, unidad_medida, stock_actual, stock_minimo, activo")
      .order("nombre");
    if (!esAdmin) q = q.eq("activo", true);
    const [i, u, c] = await Promise.all([
      q,
      supabase.from("producto_insumo").select("insumo_id, cantidad_usada, producto(nombre, activo)"),
      esAdmin ? leerCostos() : null,
    ]);
    const error = i.error ?? u.error ?? c?.error;
    if (error) avisar(mensajeError(error), "error");
    if (i.data)
      setInsumos(
        (i.data as Insumo[]).map((x) => ({
          ...x,
          stock_actual: Number(x.stock_actual),
          stock_minimo: Number(x.stock_minimo),
        })),
      );
    setUsos(u.data as unknown as Uso[] | null);
    setCostos(c?.costos ?? null);
    setCargando(false);
  }, [esAdmin, avisar]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const cuantos = (f: Filtro) => insumos.filter((i) => i.activo && estadoStock(i) === f).length;
  const filtros: { valor: Filtro; etiqueta: string }[] = [
    { valor: "todos", etiqueta: "Todos" },
    { valor: "bajo", etiqueta: `Bajos (${cuantos("bajo")})` },
    { valor: "conteo", etiqueta: `Falta conteo (${cuantos("conteo")})` },
  ];

  const lista = useMemo(() => {
    const b = sinAcentos(busqueda);
    return ordenarInsumos(insumos).filter(
      (i) => (filtro === "todos" || (i.activo && estadoStock(i) === filtro)) && sinAcentos(i.nombre).includes(b),
    );
  }, [insumos, filtro, busqueda]);

  /** Después de guardar en un modal: cerrar y volver a leer. */
  function alGuardar() {
    cerrar();
    cargar();
  }

  async function borrar(i: Insumo) {
    const ok = await confirmar({
      titulo: `¿Borrar "${i.nombre}"?`,
      mensaje: "Si se usa en alguna receta o tiene movimientos, se desactivará en lugar de borrarse.",
      textoConfirmar: "Borrar",
      peligro: true,
    });
    if (!ok) return;
    const { error } = await supabase.from("insumo").delete().eq("id", i.id);
    if (error?.code === "23503") {
      await supabase.from("insumo").update({ activo: false }).eq("id", i.id);
      avisar(`"${i.nombre}" tiene historial, así que se desactivó`);
    } else if (error) {
      avisar(mensajeError(error), "error");
    } else {
      avisar(`"${i.nombre}" borrado`);
    }
    cargar();
  }

  return (
    <div className="mx-auto max-w-4xl">
      <Encabezado
        titulo="Insumos"
        subtitulo="Inventario de lo que se usa para preparar."
        acciones={
          esAdmin && (
            <Boton onClick={() => setAbierto({ modal: "editar", insumo: null })}>
              <Plus size={16} /> Nuevo insumo
            </Boton>
          )
        }
      />

      {cargando ? (
        <Cargando />
      ) : (
        <>
          <div className="mb-4 space-y-3">
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 z-10 -translate-y-1/2 text-tinta-suave" />
              <Campo
                type="search"
                aria-label="Buscar insumo"
                placeholder="Buscar insumo…"
                className="[&_input]:pl-9"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
              />
            </div>
            <div className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg bg-white p-1 ring-1 ring-borde">
              {filtros.map((f) => (
                <button
                  key={f.valor}
                  aria-pressed={filtro === f.valor}
                  onClick={() => setFiltro(f.valor)}
                  className={`shrink-0 rounded-md px-3 py-1.5 text-sm font-semibold transition ${
                    filtro === f.valor ? "bg-salsa text-white" : "text-tinta-suave hover:text-tinta"
                  }`}
                >
                  {f.etiqueta}
                </button>
              ))}
            </div>
          </div>

          {lista.length === 0 ? (
            <Vacio>{insumos.length === 0 ? "Todavía no hay insumos." : "Ningún insumo coincide."}</Vacio>
          ) : (
            <Tarjeta className="divide-y divide-borde">
              {lista.map((i) => (
                <div
                  key={i.id}
                  className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 ${i.activo ? "" : "opacity-50"}`}
                >
                  <Existencia insumo={i} costo={costos?.get(i.id)} usos={usos?.filter((u) => u.insumo_id === i.id)} />
                  <div className="flex items-center">
                    {i.activo && (
                      <Boton
                        variante="secundario"
                        tamano="chico"
                        className="mr-1"
                        onClick={() => setAbierto({ modal: "compra", insumo: i })}
                      >
                        <ShoppingBag size={14} /> Compra
                      </Boton>
                    )}
                    {esAdmin && (
                      <>
                        <Boton variante="secundario" tamano="chico" onClick={() => setAbierto({ modal: "ajuste", insumo: i })}>
                          <ClipboardCheck size={14} /> Ajustar
                        </Boton>
                        <BotonIcono etiqueta="Movimientos" onClick={() => setAbierto({ modal: "movimientos", insumo: i })}>
                          <History size={16} />
                        </BotonIcono>
                        <BotonIcono etiqueta="Editar" onClick={() => setAbierto({ modal: "editar", insumo: i })}>
                          <Pencil size={16} />
                        </BotonIcono>
                        <BotonIcono etiqueta="Borrar" onClick={() => borrar(i)} className="hover:text-salsa">
                          <Trash2 size={16} />
                        </BotonIcono>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </Tarjeta>
          )}
        </>
      )}

      {abierto?.modal === "editar" && (
        <ModalInsumo
          insumo={abierto.insumo}
          costo={abierto.insumo ? costos?.get(abierto.insumo.id) : undefined}
          onCerrar={cerrar}
          onGuardado={alGuardar}
        />
      )}
      {abierto?.modal === "compra" && (
        <ModalCompra
          insumo={abierto.insumo}
          costo={costos?.get(abierto.insumo.id)}
          conCosto={esAdmin}
          onCerrar={cerrar}
          onGuardado={alGuardar}
        />
      )}
      {abierto?.modal === "ajuste" && <ModalAjuste insumo={abierto.insumo} onCerrar={cerrar} onGuardado={alGuardar} />}
      {abierto?.modal === "movimientos" && <ModalMovimientos insumo={abierto.insumo} onCerrar={cerrar} />}
    </div>
  );
}

/** Nombre, stock, mínimo y productos que usan el insumo. El costo solo llega si es administrador. */
function Existencia({ insumo: i, costo, usos }: { insumo: Insumo; costo?: number; usos?: Uso[] }) {
  const estado = estadoStock(i);
  const pct = i.stock_minimo > 0 ? Math.min(100, (i.stock_actual / (i.stock_minimo * 3)) * 100) : 100;
  return (
    <>
      <div className="min-w-0 flex-1 basis-48">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-semibold">{i.nombre}</span>
          {!i.activo ? (
            <Etiqueta tono="apagado">Inactivo</Etiqueta>
          ) : estado === "bajo" ? (
            <Etiqueta tono="alerta">Bajo</Etiqueta>
          ) : (
            estado === "conteo" && <Etiqueta>Falta conteo</Etiqueta>
          )}
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          {estado !== "conteo" && (
            <div className="h-1.5 w-28 overflow-hidden rounded-full bg-crema">
              <div
                className={`h-full rounded-full ${estado === "bajo" ? "bg-salsa" : "bg-cilantro"}`}
                style={{ width: `${Math.max(3, pct)}%` }}
              />
            </div>
          )}
          <span className="cifras text-xs text-tinta-suave">
            mín. {numero(i.stock_minimo)}
            {costo !== undefined && ` · ${dinero(costo)}/${i.unidad_medida}`}
          </span>
        </div>
        {usos &&
          (usos.length === 0 ? (
            <p className="mt-1 text-xs text-tinta-suave">Ningún producto lo usa</p>
          ) : (
            <details className="mt-1 text-xs text-tinta-suave">
              <summary className="cursor-pointer font-medium">
                Lo {usos.length === 1 ? "usa 1 producto" : `usan ${usos.length} productos`}
              </summary>
              <ul className="mt-1 space-y-0.5 pl-3">
                {usos.map((u, n) => (
                  <li key={n}>
                    {u.producto?.nombre}
                    {u.producto?.activo === false && " (inactivo)"} · {numero(u.cantidad_usada)} {i.unidad_medida}
                  </li>
                ))}
              </ul>
            </details>
          ))}
      </div>
      <div className={`cifras text-right font-display text-lg font-bold ${estado === "bajo" ? "text-salsa" : ""}`}>
        {numero(i.stock_actual)} <span className="text-xs font-normal text-tinta-suave">{i.unidad_medida}</span>
      </div>
    </>
  );
}
