"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { mensajeError, supabase } from "@/lib/supabase";
import { dinero, fechaHora, hora, hoy } from "@/lib/formato";
import { useSesion } from "@/lib/sesion";
import { etiquetaPago, etiquetaServicio, type VentaHistorial } from "@/lib/types";
import { Boton, Cargando, Encabezado, Etiqueta, Tarjeta, Vacio, useAvisos } from "@/components/ui";

const COLUMNAS = "id, fecha, total, metodo_pago, cancelada, servicio, mesa, empleado(nombre), detalle_venta(cantidad)";
const POR_PAGINA = 50;

type Filtro = "hoy" | "todas";

/**
 * Historial de ventas. El administrador ve hoy (con totales) o todas; el
 * cajero solo las de hoy que no se cancelaron, sin totales del día.
 */
export default function Historial() {
  const { esAdmin } = useSesion();
  const { avisar } = useAvisos();
  const [filtroElegido, setFiltro] = useState<Filtro>("hoy");
  const filtro = esAdmin ? filtroElegido : "hoy";
  const [cargando, setCargando] = useState(true);
  const [ventas, setVentas] = useState<VentaHistorial[]>([]);
  const [hayMas, setHayMas] = useState(false);

  /** Regresa null si hubo error. `antesDe`: folio desde el que sigue la lista de "Todas". */
  const pedir = useCallback(
    async (antesDe: number | null) => {
      let consulta;
      if (filtro === "hoy") {
        consulta = supabase.rpc("ventas_del_dia", { p_dia: hoy() }).select(COLUMNAS);
        if (!esAdmin) consulta = consulta.eq("cancelada", false);
      } else {
        consulta = supabase.from("venta").select(COLUMNAS).order("id", { ascending: false }).limit(POR_PAGINA);
        if (antesDe !== null) consulta = consulta.lt("id", antesDe);
      }
      const { data, error } = await consulta;
      if (error) {
        avisar(mensajeError(error), "error");
        return null;
      }
      // Más reciente primero
      return (data as unknown as VentaHistorial[]).sort((a, b) => b.id - a.id);
    },
    [filtro, esAdmin, avisar],
  );

  useEffect(() => {
    let vigente = true;
    (async () => {
      setCargando(true);
      const lista = await pedir(null);
      if (!vigente) return;
      setVentas(lista ?? []);
      setHayMas(filtro === "todas" && lista?.length === POR_PAGINA);
      setCargando(false);
    })();
    return () => {
      vigente = false;
    };
  }, [pedir, filtro]);

  async function cargarMas() {
    const lista = await pedir(ventas[ventas.length - 1].id);
    if (!lista) return;
    setVentas([...ventas, ...lista]);
    setHayMas(lista.length === POR_PAGINA);
  }

  const pagadas = ventas.filter((v) => !v.cancelada);
  const canceladas = ventas.length - pagadas.length;

  return (
    <div className="mx-auto max-w-3xl">
      <Encabezado titulo="Historial" subtitulo={esAdmin ? "Ventas y sus tickets." : "Ventas de hoy y sus tickets."} />

      {esAdmin && (
        <div className="mb-4 flex w-fit gap-1 rounded-lg bg-white p-1 ring-1 ring-borde">
          {(["hoy", "todas"] as const).map((f) => (
            <button
              key={f}
              aria-pressed={filtro === f}
              onClick={() => setFiltro(f)}
              className={`rounded-md px-4 py-1.5 text-sm font-semibold transition ${
                filtro === f ? "bg-salsa text-white" : "text-tinta-suave hover:text-tinta"
              }`}
            >
              {f === "hoy" ? "Hoy" : "Todas"}
            </button>
          ))}
        </div>
      )}

      {cargando ? (
        <Cargando />
      ) : (
        <>
          {esAdmin && filtro === "hoy" && (
            <div className="mb-4 rounded-xl bg-salsa p-4 text-white">
              <div className="text-sm text-white/80">Total vendido hoy</div>
              <div className="cifras font-display text-3xl font-bold">
                {dinero(pagadas.reduce((s, v) => s + Number(v.total), 0))}
              </div>
              <div className="text-sm text-white/80">
                {pagadas.length} {pagadas.length === 1 ? "venta" : "ventas"}
                {canceladas > 0 && ` · ${canceladas} ${canceladas === 1 ? "cancelada" : "canceladas"}`}
              </div>
            </div>
          )}

          {ventas.length === 0 ? (
            <Vacio>{filtro === "hoy" ? "Todavía no hay ventas hoy." : "Todavía no hay ventas."}</Vacio>
          ) : (
            <Tarjeta className="divide-y divide-borde">
              {ventas.map((v) => {
                const piezas = v.detalle_venta.reduce((s, d) => s + d.cantidad, 0);
                return (
                  <Link
                    key={v.id}
                    href={`/historial/ticket/?id=${v.id}`}
                    className="flex items-center gap-3 px-4 py-3 transition hover:bg-crema"
                  >
                    <div className="min-w-0 flex-1">
                      <div className={`truncate text-sm font-semibold ${v.cancelada ? "text-gray-400 line-through" : ""}`}>
                        #{v.id}
                        {v.servicio && ` · ${etiquetaServicio(v)}`}
                      </div>
                      <div className="truncate text-xs text-tinta-suave">
                        {filtro === "hoy" ? hora(v.fecha) : fechaHora(v.fecha)} · {piezas}{" "}
                        {piezas === 1 ? "pieza" : "piezas"} · {etiquetaPago(v.metodo_pago)}
                        {v.empleado && ` · ${v.empleado.nombre}`}
                      </div>
                    </div>
                    {v.cancelada && <Etiqueta tono="apagado">Cancelada</Etiqueta>}
                    <span className={`cifras font-bold ${v.cancelada ? "text-gray-400 line-through" : ""}`}>
                      {dinero(v.total)}
                    </span>
                    <ChevronRight size={16} className="shrink-0 text-tinta-suave" />
                  </Link>
                );
              })}
            </Tarjeta>
          )}

          {hayMas && (
            <Boton variante="secundario" className="mt-4 w-full" onClick={cargarMas}>
              Cargar más
            </Boton>
          )}
        </>
      )}
    </div>
  );
}
