"use client";

import { useCallback, useEffect, useState } from "react";
import { mensajeError, supabase } from "@/lib/supabase";
import { dinero, hoy } from "@/lib/formato";
import { useSesion } from "@/lib/sesion";
import type { VentaHistorial } from "@/lib/types";
import { COLUMNAS_VENTA, FilaVenta } from "@/components/FilaVenta";
import { Boton, Cargando, Encabezado, Tarjeta, Vacio, useAvisos } from "@/components/ui";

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
        consulta = supabase.rpc("ventas_del_dia", { p_dia: hoy() }).select(COLUMNAS_VENTA);
        if (!esAdmin) consulta = consulta.eq("cancelada", false);
      } else {
        consulta = supabase.from("venta").select(COLUMNAS_VENTA).order("id", { ascending: false }).limit(POR_PAGINA);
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
              {ventas.map((v) => (
                <FilaVenta key={v.id} venta={v} conFecha={filtro === "todas"} />
              ))}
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
