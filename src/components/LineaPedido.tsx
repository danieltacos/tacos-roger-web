"use client";

import { useState } from "react";
import { Minus, Pencil, Plus, Trash2 } from "lucide-react";
import { leerMonto } from "@/lib/cobro";
import { dinero } from "@/lib/formato";
import type { ItemCarrito } from "@/lib/types";
import { Boton, BotonIcono, Modal, useAvisos } from "./ui";

/** Producto que se está capturando: cantidad, precio especial y quitar. */
export function LineaPedido({
  item: i,
  onPrecio,
  onCambiar,
  onQuitar,
}: {
  item: ItemCarrito;
  onPrecio: () => void;
  onCambiar: (delta: number) => void;
  onQuitar: () => void;
}) {
  return (
    <div className="rounded-lg border border-borde bg-papel p-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">{i.nombre}</div>
          <button
            onClick={onPrecio}
            className="cifras inline-flex items-center gap-1 text-xs text-tinta-suave hover:text-salsa"
          >
            {dinero(i.precio)} c/u
            {i.precio !== i.precio_catalogo && <span className="font-semibold text-maiz">· especial</span>}
            <Pencil size={11} />
          </button>
        </div>
        <BotonIcono etiqueta={`Quitar ${i.nombre}`} onClick={onQuitar} className="size-10">
          <Trash2 size={15} />
        </BotonIcono>
      </div>
      <div className="mt-2 flex items-center justify-between">
        <div className="flex items-center rounded-lg border border-borde bg-white">
          <BotonIcono etiqueta="Uno menos" onClick={() => onCambiar(-1)} className="size-10">
            <Minus size={15} />
          </BotonIcono>
          <span className="cifras w-8 text-center text-sm font-bold">{i.cantidad}</span>
          <BotonIcono etiqueta="Uno más" onClick={() => onCambiar(1)} className="size-10">
            <Plus size={15} />
          </BotonIcono>
        </div>
        <span className="cifras text-sm font-bold">{dinero(i.precio * i.cantidad)}</span>
      </div>
    </div>
  );
}

/** Precio especial, solo para este pedido. */
export function ModalPrecio({
  item,
  onCerrar,
  onGuardar,
}: {
  item: ItemCarrito;
  onCerrar: () => void;
  onGuardar: (precio: number) => void;
}) {
  const { avisar } = useAvisos();
  const [texto, setTexto] = useState(String(item.precio));

  function guardar() {
    const valor = leerMonto(texto); // null si está vacío: no se toma como $0
    if (valor === null || Number.isNaN(valor)) return avisar("Escribe un precio válido (hasta 2 decimales)", "error");
    onGuardar(valor);
  }

  return (
    <Modal
      abierto
      titulo={`Precio especial: ${item.nombre}`}
      onCerrar={onCerrar}
      pie={
        <>
          <Boton variante="secundario" onClick={onCerrar}>
            Cancelar
          </Boton>
          <Boton onClick={guardar}>Guardar</Boton>
        </>
      }
    >
      <p className="mb-3 text-sm text-tinta-suave">
        Solo cambia el precio en esta venta. El de catálogo es {dinero(item.precio_catalogo)}.
      </p>
      <input
        autoFocus
        inputMode="decimal"
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && guardar()}
        className="h-12 w-full rounded-lg border border-borde px-3 text-lg outline-none focus:border-salsa focus:ring-2 focus:ring-salsa/20"
      />
    </Modal>
  );
}
