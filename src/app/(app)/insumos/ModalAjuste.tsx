"use client";

import { useState } from "react";
import { mensajeError, supabase } from "@/lib/supabase";
import { leerMonto } from "@/lib/cobro";
import { numero } from "@/lib/formato";
import type { Insumo } from "@/lib/types";
import { Boton, Campo, Modal, useAvisos } from "@/components/ui";
import { CambioDeStock } from "./CambioDeStock";

const MOTIVOS = ["Conteo físico", "Merma", "Caducado"];

/** Corregir el stock con lo que se contó (solo administrador; la base también lo revisa). */
export function ModalAjuste({ insumo: i, onCerrar, onGuardado }: { insumo: Insumo; onCerrar: () => void; onGuardado: () => void }) {
  const { avisar } = useAvisos();
  const [contado, setContado] = useState("");
  const [motivo, setMotivo] = useState("");
  const [guardando, setGuardando] = useState(false);

  const leido = leerMonto(contado);
  const nuevo = Number.isNaN(leido) ? null : leido;

  async function ajustar() {
    if (nuevo === null) return avisar("Escribe cuánto hay de verdad (hasta 2 decimales)", "error");
    if (!motivo.trim()) return avisar("Escribe el motivo del ajuste", "error");
    setGuardando(true);
    const { data, error } = await supabase.rpc("ajustar_inventario", {
      p_insumo_id: i.id,
      p_stock_nuevo: nuevo,
      p_motivo: motivo.trim(),
    });
    setGuardando(false);
    if (error) return avisar(mensajeError(error), "error");
    const diferencia = Number(data);
    avisar(
      diferencia === 0
        ? `${i.nombre} ya tenía esa cantidad`
        : `${i.nombre}: ${diferencia > 0 ? "+" : "−"}${numero(Math.abs(diferencia))} ${i.unidad_medida}`,
    );
    onGuardado();
  }

  return (
    <Modal
      abierto
      titulo={`Ajustar: ${i.nombre}`}
      onCerrar={onCerrar}
      pie={
        <>
          <Boton variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton onClick={ajustar} disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar ajuste"}
          </Boton>
        </>
      }
    >
      <div className="space-y-3">
        <Campo
          etiqueta={`¿Cuánto hay de verdad? (${i.unidad_medida})`}
          inputMode="decimal"
          autoFocus
          value={contado}
          onChange={(e) => setContado(e.target.value)}
        />
        <CambioDeStock insumo={i} despues={nuevo} />
        <Campo etiqueta="Motivo" maxLength={120} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          {MOTIVOS.map((m) => (
            <Boton key={m} type="button" variante="secundario" tamano="chico" onClick={() => setMotivo(m)}>
              {m}
            </Boton>
          ))}
        </div>
      </div>
    </Modal>
  );
}
