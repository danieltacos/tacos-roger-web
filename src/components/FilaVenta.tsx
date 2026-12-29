"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { dinero, fechaHora, hora } from "@/lib/formato";
import { etiquetaPago, etiquetaServicio, type VentaHistorial } from "@/lib/types";
import { useMesas } from "@/lib/usarCuentas";
import { Etiqueta } from "./ui";

/** Columnas que necesita FilaVenta al pedir ventas a la base. */
export const COLUMNAS_VENTA =
  "id, fecha, total, metodo_pago, cancelada, servicio, mesa, empleado(nombre), detalle_venta(cantidad)";

/** Renglón de una venta que abre su ticket (Historial e Inicio). */
export function FilaVenta({ venta: v, conFecha = false }: { venta: VentaHistorial; conFecha?: boolean }) {
  const mesas = useMesas();
  const piezas = v.detalle_venta.reduce((s, d) => s + d.cantidad, 0);
  return (
    <Link href={`/historial/ticket/?id=${v.id}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-crema">
      <div className="min-w-0 flex-1">
        <div className={`truncate text-sm font-semibold ${v.cancelada ? "text-gray-400 line-through" : ""}`}>
          #{v.id}
          {v.servicio && ` · ${etiquetaServicio(v, mesas)}`}
        </div>
        <div className="truncate text-xs text-tinta-suave">
          {conFecha ? fechaHora(v.fecha) : hora(v.fecha)} · {piezas} {piezas === 1 ? "pieza" : "piezas"} ·{" "}
          {etiquetaPago(v.metodo_pago)}
          {v.empleado && ` · ${v.empleado.nombre}`}
        </div>
      </div>
      {v.cancelada && <Etiqueta tono="apagado">Cancelada</Etiqueta>}
      <span className={`cifras font-bold ${v.cancelada ? "text-gray-400 line-through" : ""}`}>{dinero(v.total)}</span>
      <ChevronRight size={16} className="shrink-0 text-tinta-suave" />
    </Link>
  );
}
