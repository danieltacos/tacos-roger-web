"use client";

import { useEffect, useState } from "react";
import { mensajeError, supabase } from "@/lib/supabase";
import { fechaHora, numero } from "@/lib/formato";
import type { Insumo, Movimiento } from "@/lib/types";
import { Cargando, Modal, useAvisos } from "@/components/ui";

/** Últimas entradas y salidas de un insumo. Solo administrador. */
export function ModalMovimientos({ insumo: i, onCerrar }: { insumo: Insumo; onCerrar: () => void }) {
  const { avisar } = useAvisos();
  const [movs, setMovs] = useState<Movimiento[] | null>(null);

  useEffect(() => {
    let vigente = true;
    (async () => {
      const { data, error } = await supabase
        .from("movimiento_inventario")
        .select("id, tipo, cantidad, fecha, nota, venta_id")
        .eq("insumo_id", i.id)
        .order("fecha", { ascending: false })
        .limit(50);
      if (!vigente) return;
      if (error) avisar(mensajeError(error), "error");
      setMovs((data ?? []) as Movimiento[]);
    })();
    return () => {
      vigente = false;
    };
  }, [i.id, avisar]);

  return (
    <Modal abierto titulo={`Movimientos: ${i.nombre}`} onCerrar={onCerrar}>
      {!movs ? (
        <Cargando />
      ) : movs.length === 0 ? (
        <p className="py-6 text-center text-sm text-tinta-suave">Sin movimientos registrados.</p>
      ) : (
        <ul className="divide-y divide-borde text-sm">
          {movs.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <div className="break-words font-medium">
                  {m.nota ?? (m.tipo === "entrada" ? "Entrada" : m.venta_id ? `Venta #${m.venta_id}` : "Venta")}
                </div>
                <div className="text-xs text-tinta-suave">{fechaHora(m.fecha)}</div>
              </div>
              <span className={`cifras shrink-0 font-bold ${m.tipo === "entrada" ? "text-cilantro" : "text-salsa"}`}>
                {m.tipo === "entrada" ? "+" : "−"}
                {numero(m.cantidad)} {i.unidad_medida}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-center text-xs text-tinta-suave">Últimos 50 movimientos</p>
    </Modal>
  );
}
