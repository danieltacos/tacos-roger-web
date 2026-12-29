"use client";

import { useState } from "react";
import { mensajeError, supabase } from "@/lib/supabase";
import { dinero } from "@/lib/formato";
import { Boton, useAvisos } from "./ui";

/** Cancela una venta con confirmación (la base solo se lo permite al administrador). */
export function BotonCancelarVenta({ id, total, onCancelada }: { id: number; total: number; onCancelada: () => void }) {
  const { avisar, confirmar } = useAvisos();
  const [cancelando, setCancelando] = useState(false);

  async function cancelar() {
    const ok = await confirmar({
      titulo: `¿Cancelar la venta #${id}?`,
      mensaje: `Se devolverá al inventario lo que se descontó y dejará de contar en los reportes (${dinero(total)}). La venta queda en el historial marcada como cancelada.`,
      textoConfirmar: "Sí, cancelar venta",
      peligro: true,
    });
    if (!ok) return;
    setCancelando(true);
    const { error } = await supabase.rpc("cancelar_venta", { p_venta_id: id });
    setCancelando(false);
    if (error) return avisar(mensajeError(error), "error");
    avisar(`Venta #${id} cancelada e inventario devuelto`);
    onCancelada();
  }

  return (
    <Boton variante="peligro" tamano="chico" disabled={cancelando} onClick={cancelar}>
      {cancelando ? "Cancelando…" : "Cancelar venta"}
    </Boton>
  );
}
