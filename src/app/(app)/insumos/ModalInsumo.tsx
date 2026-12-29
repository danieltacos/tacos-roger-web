"use client";

import { useState } from "react";
import { mensajeError, supabase } from "@/lib/supabase";
import { leerMonto } from "@/lib/cobro";
import type { Insumo } from "@/lib/types";
import { Boton, Campo, Modal, useAvisos } from "@/components/ui";

/** Alta (insumo = null) o edición de un insumo. Solo administrador. */
export function ModalInsumo({
  insumo: i,
  costo: costoActual,
  onCerrar,
  onGuardado,
}: {
  insumo: Insumo | null;
  costo?: number;
  onCerrar: () => void;
  onGuardado: () => void;
}) {
  const { avisar } = useAvisos();
  const [nombre, setNombre] = useState(i?.nombre ?? "");
  const [unidad, setUnidad] = useState(i?.unidad_medida ?? "");
  const [costo, setCosto] = useState(costoActual === undefined ? "" : String(costoActual));
  const [minimo, setMinimo] = useState(i ? String(i.stock_minimo) : "");
  const [inicial, setInicial] = useState("");
  const [guardando, setGuardando] = useState(false);

  async function guardar() {
    if (!nombre.trim() || !unidad.trim()) return avisar("Completa nombre y unidad", "error");
    const montos = { costo: leerMonto(costo), minimo: leerMonto(minimo), inicial: leerMonto(inicial) };
    if (Object.values(montos).some(Number.isNaN)) return avisar("Revisa que las cantidades sean números (hasta 2 decimales)", "error");

    const datos = { nombre: nombre.trim(), unidad_medida: unidad.trim(), stock_minimo: montos.minimo ?? 0 };
    setGuardando(true);
    const { error } = i
      ? // Costo vacío = no se toca (por ejemplo, si no se pudo leer el actual)
        await supabase
          .from("insumo")
          .update(montos.costo === null ? datos : { ...datos, costo_unitario: montos.costo })
          .eq("id", i.id)
      : await supabase
          .from("insumo")
          .insert({ ...datos, costo_unitario: montos.costo ?? 0, stock_actual: montos.inicial ?? 0 });
    setGuardando(false);
    if (error) return avisar(mensajeError(error), "error");
    avisar(i ? "Insumo actualizado" : "Insumo agregado");
    onGuardado();
  }

  async function alternarActivo() {
    if (!i) return;
    const { error } = await supabase.from("insumo").update({ activo: !i.activo }).eq("id", i.id);
    if (error) return avisar(mensajeError(error), "error");
    onGuardado();
  }

  return (
    <Modal
      abierto
      titulo={i ? "Editar insumo" : "Nuevo insumo"}
      onCerrar={onCerrar}
      pie={
        <>
          {i && (
            <Boton variante="fantasma" className="mr-auto" onClick={alternarActivo}>
              {i.activo ? "Desactivar" : "Activar"}
            </Boton>
          )}
          <Boton variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton onClick={guardar} disabled={guardando}>
            Guardar
          </Boton>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Campo className="col-span-2" etiqueta="Nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} />
        <Campo etiqueta="Unidad" placeholder="kg, pz, L…" value={unidad} onChange={(e) => setUnidad(e.target.value)} />
        <Campo etiqueta="Costo por unidad" inputMode="decimal" value={costo} onChange={(e) => setCosto(e.target.value)} />
        {!i && <Campo etiqueta="Stock inicial" inputMode="decimal" value={inicial} onChange={(e) => setInicial(e.target.value)} />}
        <Campo
          etiqueta="Stock mínimo"
          inputMode="decimal"
          ayuda="Avisa cuando llegue aquí"
          value={minimo}
          onChange={(e) => setMinimo(e.target.value)}
        />
        {i && (
          <p className="col-span-2 text-xs text-tinta-suave">
            El stock no se edita aquí: cambia con las ventas, con «Compra» y con «Ajustar», para que el historial cuadre.
          </p>
        )}
      </div>
    </Modal>
  );
}
