"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Armchair,
  BarChart3,
  ChevronRight,
  Package,
  ReceiptText,
  ShoppingCart,
  TriangleAlert,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { mensajeError, supabase } from "@/lib/supabase";
import { diaDe, dinero, fechaLarga, hoy, numero, saludo } from "@/lib/formato";
import { deOtroDia } from "@/lib/cuentas";
import { useMesas } from "@/lib/usarCuentas";
import { useSesion } from "@/lib/sesion";
import type { FilaReporteDia, FilaReporteProducto, VentaHistorial } from "@/lib/types";
import { COLUMNAS_VENTA, FilaVenta } from "@/components/FilaVenta";
import { Cargando, Encabezado, Tarjeta, Vacio, useAvisos } from "@/components/ui";

const ULTIMAS = 3;
const MAX_ALERTAS = 4;

const ACCESOS: { href: string; etiqueta: string; icono: LucideIcon; para?: "admin" | "cajero" }[] = [
  { href: "/ventas/", etiqueta: "Nueva venta", icono: ShoppingCart },
  { href: "/mesas/", etiqueta: "Mesas", icono: Armchair },
  { href: "/historial/", etiqueta: "Historial", icono: ReceiptText, para: "cajero" },
  { href: "/insumos/", etiqueta: "Insumos", icono: Package },
  { href: "/productos/", etiqueta: "Productos", icono: UtensilsCrossed, para: "admin" },
  { href: "/reportes/", etiqueta: "Reportes", icono: BarChart3, para: "admin" },
];

/** Totales de hoy. Solo se piden y se muestran al administrador. */
interface Resumen {
  total: number;
  ventas: number;
  ganancia: number;
  masVendido: { nombre: string; cantidad: number; importe: number } | null;
}

interface Existencia {
  id: number;
  nombre: string;
  unidad_medida: string;
  stock_actual: number;
  stock_minimo: number;
}

/** null = no se pudo cargar (para no mostrar un "$0" o un "todo bien" que no es cierto) */
interface Datos {
  resumen: Resumen | null;
  insumos: Existencia[] | null;
  ventas: VentaHistorial[] | null;
  /** Cuentas de mesa que quedaron abiertas de otro día */
  olvidadas: { id: string; mesa_id: number; numero: number; abierta_en: string }[];
}

async function pedirResumen(dia: string) {
  const rango = { p_desde: dia, p_hasta: dia };
  const [d, p] = await Promise.all([
    supabase.rpc("reporte_ventas_por_dia", rango),
    supabase.rpc("reporte_productos", rango),
  ]);
  const error = d.error ?? p.error;
  if (error) return { error, data: null };
  const fila = (d.data as FilaReporteDia[])[0]; // sin ventas no hay fila
  const primero = (p.data as FilaReporteProducto[])[0]; // vienen del más al menos vendido
  const data: Resumen = {
    total: Number(fila?.total ?? 0),
    ventas: Number(fila?.num_ventas ?? 0),
    ganancia: Number(fila?.ganancia ?? 0),
    masVendido: primero
      ? { nombre: primero.nombre, cantidad: Number(primero.cantidad), importe: Number(primero.importe) }
      : null,
  };
  return { error: null, data };
}

/** Inicio: el administrador ve el resumen de hoy; el cajero, sin totales ni ganancias. */
export default function Inicio() {
  const { esAdmin, perfil } = useSesion();
  const { avisar } = useAvisos();
  const [datos, setDatos] = useState<Datos | null>(null);

  useEffect(() => {
    let vigente = true;
    (async () => {
      const dia = hoy();
      let ultimas = supabase.rpc("ventas_del_dia", { p_dia: dia }).select(COLUMNAS_VENTA);
      if (!esAdmin) ultimas = ultimas.eq("cancelada", false);

      const [r, i, v, c] = await Promise.all([
        esAdmin ? pedirResumen(dia) : null,
        supabase
          .from("insumo")
          .select("id, nombre, unidad_medida, stock_actual, stock_minimo")
          .eq("activo", true)
          .order("nombre"),
        ultimas.order("id", { ascending: false }).limit(ULTIMAS),
        supabase.from("cuenta").select("id, mesa_id, numero, abierta_en").eq("estado", "abierta").order("abierta_en"),
      ]);
      if (!vigente) return;
      const error = r?.error ?? i.error ?? v.error ?? c.error;
      if (error) avisar(mensajeError(error), "error");
      setDatos({
        resumen: r?.data ?? null,
        insumos:
          (i.data as Existencia[] | null)?.map((x) => ({
            ...x,
            stock_actual: Number(x.stock_actual),
            stock_minimo: Number(x.stock_minimo),
          })) ?? null,
        ventas: v.data as unknown as VentaHistorial[] | null,
        olvidadas: (c.data ?? []).filter((x) => deOtroDia(x.abierta_en)),
      });
    })();
    return () => {
      vigente = false;
    };
  }, [esAdmin, avisar]);

  const accesos = ACCESOS.filter((a) => !a.para || a.para === (esAdmin ? "admin" : "cajero"));

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Encabezado titulo={`${saludo()}${perfil?.nombre ? `, ${perfil.nombre}` : ""}`} subtitulo={fechaLarga(hoy())} />

      {/* Los accesos no esperan a la base: se puede vender de inmediato */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {accesos.map((a, n) => (
          <Link
            key={a.href}
            href={a.href}
            className={`flex items-center gap-3 rounded-xl border p-4 text-sm font-semibold transition ${
              n === 0
                ? "border-salsa bg-salsa text-white hover:bg-salsa-oscura"
                : "border-borde bg-white text-tinta hover:bg-crema"
            } ${accesos.length % 2 === 1 && n === 0 ? "col-span-2" : ""}`}
          >
            <a.icono size={22} className={`shrink-0 ${n === 0 ? "" : "text-salsa"}`} />
            {a.etiqueta}
          </Link>
        ))}
      </div>

      {!!datos?.olvidadas.length && <CuentasOlvidadas cuentas={datos.olvidadas} />}

      {!datos ? (
        <Cargando />
      ) : (
        <>
          {esAdmin && <ResumenDeHoy resumen={datos.resumen} />}
          <Inventario insumos={datos.insumos} />
          <Seccion titulo="Últimas ventas de hoy" enlace={{ href: "/historial/", texto: "Ver todas" }}>
            {!datos.ventas ? (
              <NoCargo />
            ) : datos.ventas.length === 0 ? (
              <Vacio>Todavía no hay ventas hoy.</Vacio>
            ) : (
              <Tarjeta className="divide-y divide-borde">
                {datos.ventas.map((v) => (
                  <FilaVenta key={v.id} venta={v} />
                ))}
              </Tarjeta>
            )}
          </Seccion>
        </>
      )}
    </div>
  );
}

function CuentasOlvidadas({ cuentas }: { cuentas: Datos["olvidadas"] }) {
  const mesas = useMesas();
  return (
    <Link href="/mesas/" className="flex items-center gap-3 rounded-xl border-2 border-salsa bg-salsa-suave p-4">
      <TriangleAlert size={22} className="shrink-0 text-salsa" />
      <div className="min-w-0 flex-1 text-sm">
        <div className="font-bold text-salsa-oscura">
          {cuentas.length === 1 ? "Quedó una cuenta abierta de otro día" : `Quedaron ${cuentas.length} cuentas abiertas de otro día`}
        </div>
        {cuentas.map((c) => (
          <div key={c.id}>
            {mesas?.find((m) => m.id === c.mesa_id)?.nombre ?? "Mesa"}
            {c.numero === 2 && ", cuenta 2"} · {fechaLarga(diaDe(c.abierta_en))}
          </div>
        ))}
      </div>
      <ChevronRight size={18} className="shrink-0 text-salsa" />
    </Link>
  );
}

function ResumenDeHoy({ resumen: r }: { resumen: Resumen | null }) {
  return (
    <Seccion titulo="Ventas de hoy" enlace={{ href: "/reportes/", texto: "Ver reportes" }}>
      {!r ? (
        <NoCargo />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Tarjeta className="col-span-2 p-4">
            <div className="cifras font-display text-3xl font-bold text-salsa">{dinero(r.total)}</div>
            <div className="text-sm text-tinta-suave">
              {r.ventas === 0 ? "Todavía no hay ventas hoy" : `${r.ventas} ${r.ventas === 1 ? "venta" : "ventas"}`}
            </div>
          </Tarjeta>
          <Dato titulo="Ticket promedio" valor={dinero(r.ventas ? r.total / r.ventas : 0)} />
          <Dato titulo="Ganancia" valor={dinero(r.ganancia)} />
          {r.masVendido && (
            <Tarjeta className="col-span-2 p-4">
              <div className="text-xs text-tinta-suave">Más vendido hoy</div>
              <div className="break-words font-bold">{r.masVendido.nombre}</div>
              <div className="cifras text-sm text-tinta-suave">
                {r.masVendido.cantidad} {r.masVendido.cantidad === 1 ? "vendido" : "vendidos"} ·{" "}
                {dinero(r.masVendido.importe)}
              </div>
            </Tarjeta>
          )}
        </div>
      )}
    </Seccion>
  );
}

function Inventario({ insumos }: { insumos: Existencia[] | null }) {
  // En 0 o negativo no se sabe cuánto hay: es falta de conteo, no una alerta de compra
  const sinConteo = (insumos ?? []).filter((i) => i.stock_actual <= 0);
  const bajos = (insumos ?? [])
    .filter((i) => i.stock_actual > 0 && i.stock_actual <= i.stock_minimo)
    .sort((a, b) => a.stock_actual / a.stock_minimo - b.stock_actual / b.stock_minimo); // lo más urgente primero

  return (
    <Seccion
      titulo={bajos.length > 0 ? `Stock bajo (${bajos.length})` : "Insumos"}
      enlace={{ href: "/insumos/", texto: "Ver insumos" }}
    >
      {!insumos ? (
        <NoCargo />
      ) : (
        <>
          {bajos.length > 0 && (
            <Tarjeta className="divide-y divide-borde">
              {bajos.slice(0, MAX_ALERTAS).map((i) => (
                <div key={i.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold">{i.nombre}</div>
                    <div className="text-xs text-tinta-suave">
                      Mínimo {numero(i.stock_minimo)} {i.unidad_medida}
                    </div>
                  </div>
                  <span className="cifras font-bold text-salsa">
                    {numero(i.stock_actual)} {i.unidad_medida}
                  </span>
                </div>
              ))}
              {bajos.length > MAX_ALERTAS && (
                <p className="px-4 py-2 text-center text-xs text-tinta-suave">y {bajos.length - MAX_ALERTAS} más</p>
              )}
            </Tarjeta>
          )}
          {sinConteo.length > 0 && (
            <p className={`text-xs text-tinta-suave ${bajos.length > 0 ? "mt-2" : ""}`}>
              Falta conteo: {sinConteo.map((i) => i.nombre).join(", ")}
            </p>
          )}
          {bajos.length === 0 && sinConteo.length === 0 && (
            <p className="text-sm text-tinta-suave">
              {insumos.length === 0 ? "Todavía no hay insumos." : "Todos los insumos están por encima del mínimo."}
            </p>
          )}
        </>
      )}
    </Seccion>
  );
}

function Seccion({
  titulo,
  enlace,
  children,
}: {
  titulo: string;
  enlace: { href: string; texto: string };
  children: ReactNode;
}) {
  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-lg font-bold">{titulo}</h2>
        <Link href={enlace.href} className="flex shrink-0 items-center text-sm font-semibold text-salsa hover:underline">
          {enlace.texto} <ChevronRight size={14} />
        </Link>
      </div>
      {children}
    </section>
  );
}

function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <Tarjeta className="p-4">
      <div className="text-xs text-tinta-suave">{titulo}</div>
      <div className="cifras font-display text-xl font-bold">{valor}</div>
    </Tarjeta>
  );
}

function NoCargo() {
  return <p className="text-sm text-tinta-suave">No se pudo cargar. Recarga la página para intentar de nuevo.</p>;
}
