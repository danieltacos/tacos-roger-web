"use client";

import { useRef, useState, type MouseEvent } from "react";
import { dinero } from "@/lib/formato";
import { piezasDe, type Grupo } from "@/lib/cuentas";
import type { Empleado, MetodoPago } from "@/lib/types";
import { Pago, calcularCambio } from "@/components/Pago";
import { Boton, Modal, Selector, useAvisos } from "@/components/ui";

/** Cobrar una cuenta de mesa, con el mismo pago y cambio de Ventas. */
export function ModalCobro({
  titulo,
  total,
  grupos,
  empleados,
  empleadoInicial,
  enviando,
  onCerrar,
  onCobrar,
}: {
  titulo: string;
  total: number;
  grupos: Grupo[];
  empleados: Empleado[];
  empleadoInicial: number;
  enviando: boolean;
  onCerrar: () => void;
  onCobrar: (metodo: MetodoPago, recibido: number | null, empleadoId: number) => void;
}) {
  const { avisar } = useAvisos();
  const [metodo, setMetodo] = useState<MetodoPago>("efectivo");
  const [efectivo, setEfectivo] = useState("");
  const [empleadoId, setEmpleadoId] = useState<number | null>(
    empleados.some((e) => e.id === empleadoInicial) ? empleadoInicial : null,
  );
  const listaEn = useRef(0);
  const { recibido, cambio } = calcularCambio(metodo, efectivo, total);

  function confirmar(e: MouseEvent) {
    // «Confirmar» aparece donde estaba «Cobrar»: un doble toque accidental no debe cobrar
    if (e.timeStamp - listaEn.current < 400) return;
    if (!empleadoId) return avisar("Selecciona qué empleado hizo la venta", "error");
    if (Number.isNaN(recibido)) return avisar("Revisa con cuánto paga el cliente", "error");
    if (cambio !== null && cambio < 0) return avisar(`Faltan ${dinero(-cambio)} para cubrir el total`, "error");
    onCobrar(metodo, recibido, empleadoId);
  }

  return (
    <Modal
      abierto
      titulo={titulo}
      onCerrar={() => !enviando && onCerrar()}
      pie={
        <div
          className="w-full"
          ref={(el) => {
            if (el && !listaEn.current) listaEn.current = performance.now();
          }}
        >
          {cambio !== null && (
            <div className={`mb-2 flex items-baseline justify-between font-bold ${cambio < 0 ? "text-salsa" : "text-cilantro"}`}>
              <span>{cambio < 0 ? "Faltan" : "Cambio"}</span>
              <span className="cifras font-display text-3xl">{dinero(Math.abs(cambio))}</span>
            </div>
          )}
          <div className="flex gap-2">
            <Boton variante="secundario" tamano="grande" onClick={onCerrar} disabled={enviando}>
              Volver
            </Boton>
            <Boton tamano="grande" className="flex-1" onClick={confirmar} disabled={enviando}>
              {enviando ? "Registrando…" : `Confirmar ${dinero(total)}`}
            </Boton>
          </div>
        </div>
      }
    >
      <fieldset disabled={enviando} className="min-w-0 space-y-4">
        <div className="flex items-baseline justify-between">
          <span className="text-sm text-tinta-suave">
            Total · {piezasDe(grupos)} {piezasDe(grupos) === 1 ? "pieza" : "piezas"}
          </span>
          <span className="cifras font-display text-3xl font-bold">{dinero(total)}</span>
        </div>
        <ul className="space-y-0.5 text-sm text-tinta-suave">
          {grupos.map((g) => (
            <li key={g.clave} className="flex justify-between gap-2">
              <span className="min-w-0 truncate">
                {g.cantidad}× {g.nombre}
              </span>
              <span className="cifras">{dinero(g.precio * g.cantidad)}</span>
            </li>
          ))}
        </ul>
        <Selector
          etiqueta="Empleado"
          value={empleadoId ?? ""}
          onChange={(e) => setEmpleadoId(e.target.value ? Number(e.target.value) : null)}
        >
          <option value="">Selecciona…</option>
          {empleados.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nombre}
            </option>
          ))}
        </Selector>
        <Pago total={total} metodo={metodo} onMetodo={setMetodo} efectivo={efectivo} onEfectivo={setEfectivo} />
      </fieldset>
    </Modal>
  );
}
