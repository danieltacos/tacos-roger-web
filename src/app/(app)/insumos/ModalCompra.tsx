"use client";

import { useState } from "react";
import { mensajeError, supabase } from "@/lib/supabase";
import { centavos, leerMonto } from "@/lib/cobro";
import { dinero, numero } from "@/lib/formato";
import type { Insumo } from "@/lib/types";
import { Boton, Campo, Modal, useAvisos } from "@/components/ui";
import { CambioDeStock } from "./CambioDeStock";

/** Registrar una compra: suma al stock. Solo el administrador puede cambiar el costo. */
export function ModalCompra({
  insumo: i,
  costo: costoActual,
  conCosto,
  onCerrar,
  onGuardado,
}: {
  insumo: Insumo;
  costo?: number;
  conCosto: boolean;
  onCerrar: () => void;
  onGuardado: () => void;
}) {
  const { avisar } = useAvisos();
  const [cantidad, setCantidad] = useState("");
  const [nota, setNota] = useState("");
  const [costo, setCosto] = useState("");
  const [guardando, setGuardando] = useState(false);

  const llega = leerMonto(cantidad);

  async function registrar() {
    if (!llega) return avisar("Escribe cuánto se compró (hasta 2 decimales)", "error");
    const costoNuevo = conCosto ? leerMonto(costo) : null;
    if (Number.isNaN(costoNuevo)) return avisar("El costo no es válido", "error");

    setGuardando(true);
    const { error } = await supabase.rpc("registrar_entrada", {
      p_insumo_id: i.id,
      p_cantidad: llega,
      p_costo_unitario: costoNuevo,
      p_nota: nota.trim() || null,
    });
    setGuardando(false);
    if (error && !error.code) {
      // Sin respuesta: pudo guardarse. Se recarga el stock para revisarlo antes de repetir.
      avisar("Se cortó la conexión. Revisa el stock antes de volver a registrar la compra.", "error");
      return onGuardado();
    }
    if (error) return avisar(mensajeError(error), "error");
    avisar(`+${numero(llega)} ${i.unidad_medida} de ${i.nombre}`);
    onGuardado();
  }

  return (
    <Modal
      abierto
      titulo={`Compra: ${i.nombre}`}
      onCerrar={onCerrar}
      pie={
        <>
          <Boton variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton onClick={registrar} disabled={guardando}>
            {guardando ? "Registrando…" : "Registrar compra"}
          </Boton>
        </>
      }
    >
      <div className="space-y-3">
        <Campo
          etiqueta={`Cantidad comprada (${i.unidad_medida})`}
          inputMode="decimal"
          autoFocus
          value={cantidad}
          onChange={(e) => setCantidad(e.target.value)}
        />
        <CambioDeStock insumo={i} despues={llega ? centavos(i.stock_actual + llega) : null} />
        {i.stock_actual <= 0 && (
          <p className="text-xs text-tinta-suave">Falta conteo: el stock actual no es confiable, pero la compra sí se suma.</p>
        )}
        <Campo
          etiqueta="Nota (opcional)"
          placeholder="Proveedor, número de factura…"
          maxLength={120}
          value={nota}
          onChange={(e) => setNota(e.target.value)}
        />
        {conCosto && (
          <Campo
            etiqueta={`Nuevo costo por ${i.unidad_medida} (opcional)`}
            inputMode="decimal"
            placeholder={costoActual === undefined ? "" : `Actual: ${dinero(costoActual)}`}
            ayuda="Si el precio cambió, ponlo aquí y se actualiza el cálculo de ganancia."
            value={costo}
            onChange={(e) => setCosto(e.target.value)}
          />
        )}
      </div>
    </Modal>
  );
}
