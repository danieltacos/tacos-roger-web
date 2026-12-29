"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { dinero } from "@/lib/formato";
import { elegirRenglones, piezasDe, type Grupo } from "@/lib/cuentas";
import type { Cuenta, Mesa } from "@/lib/types";
import { Boton, BotonIcono, Campo, Modal } from "@/components/ui";

function Contador({ valor, maximo, minimo, nombre, onCambiar }: { valor: number; maximo: number; minimo: number; nombre: string; onCambiar: (n: number) => void }) {
  return (
    <div className="flex shrink-0 items-center rounded-lg border border-borde bg-white">
      <BotonIcono etiqueta={`Menos ${nombre}`} className="size-11" disabled={valor <= minimo} onClick={() => onCambiar(valor - 1)}>
        <Minus size={18} />
      </BotonIcono>
      <span className="cifras w-8 text-center font-bold">{valor}</span>
      <BotonIcono etiqueta={`Más ${nombre}`} className="size-11" disabled={valor >= maximo} onClick={() => onCambiar(valor + 1)}>
        <Plus size={18} />
      </BotonIcono>
    </div>
  );
}

/** Quitar algo ya guardado. Queda en el registro. */
export function ModalQuitar({
  grupo: g,
  ultimo,
  enviando,
  onCerrar,
  onQuitar,
}: {
  grupo: Grupo;
  /** Es lo único que hay en la cuenta */
  ultimo: boolean;
  enviando: boolean;
  onCerrar: () => void;
  onQuitar: (cantidad: number) => void;
}) {
  const [cantidad, setCantidad] = useState(1);
  return (
    <Modal
      abierto
      titulo={`Quitar ${g.nombre}`}
      onCerrar={onCerrar}
      pie={
        <>
          <Boton variante="secundario" tamano="grande" onClick={onCerrar}>
            Volver
          </Boton>
          <Boton tamano="grande" className="flex-1" disabled={enviando} onClick={() => onQuitar(cantidad)}>
            {enviando ? "Quitando…" : `Quitar ${cantidad}`}
          </Boton>
        </>
      }
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm">
          Hay {g.cantidad} de {dinero(g.precio)}
        </span>
        <Contador nombre={g.nombre} valor={cantidad} minimo={1} maximo={g.cantidad} onCambiar={setCantidad} />
      </div>
      <p className="mt-3 text-sm text-tinta-suave">
        {ultimo && cantidad === g.cantidad ? "La cuenta quedará vacía y se cerrará. " : ""}
        Queda anotado quién lo quitó y a qué hora.
      </p>
    </Modal>
  );
}

/** Elegir qué se pasa a la otra cuenta de la mesa. */
export function ModalDividir({
  grupos,
  destino,
  abreCuenta,
  enviando,
  onCerrar,
  onPasar,
}: {
  grupos: Grupo[];
  destino: number;
  abreCuenta: boolean;
  enviando: boolean;
  onCerrar: () => void;
  onPasar: (renglones: { id: number; cantidad: number }[]) => void;
}) {
  const [cuantos, setCuantos] = useState<Record<string, number>>({});
  const elegidos = grupos.map((g) => ({ ...g, cantidad: cuantos[g.clave] ?? 0 }));
  const piezas = piezasDe(elegidos);
  const todo = piezas === piezasDe(grupos);
  return (
    <Modal
      abierto
      titulo={abreCuenta ? "Dividir la cuenta" : `Pasar a la cuenta ${destino}`}
      onCerrar={onCerrar}
      pie={
        <>
          <Boton variante="secundario" tamano="grande" onClick={onCerrar}>
            Volver
          </Boton>
          <Boton
            tamano="grande"
            className="flex-1 !px-2"
            disabled={enviando || piezas === 0 || (abreCuenta && todo)}
            onClick={() => onPasar(grupos.flatMap((g) => elegirRenglones(g, cuantos[g.clave] ?? 0)))}
          >
            {enviando ? "Pasando…" : piezas === 0 ? "Elige productos" : `Pasar ${dinero(elegidos.reduce((s, g) => s + g.precio * g.cantidad, 0))}`}
          </Boton>
        </>
      }
    >
      <p className="mb-3 text-sm text-tinta-suave">¿Qué va en la cuenta {destino}?</p>
      <div className="space-y-2">
        {grupos.map((g) => (
          <div key={g.clave} className="flex items-center gap-2">
            <span className="min-w-0 flex-1">
              <span className="block break-words text-sm font-semibold leading-tight">{g.nombre}</span>
              <span className="cifras text-xs text-tinta-suave">
                hay {g.cantidad} · {dinero(g.precio)} c/u
              </span>
            </span>
            <Contador
              nombre={g.nombre}
              valor={cuantos[g.clave] ?? 0}
              minimo={0}
              maximo={g.cantidad}
              onCambiar={(n) => setCuantos({ ...cuantos, [g.clave]: n })}
            />
          </div>
        ))}
      </div>
      {todo && (
        <p className="mt-3 text-sm text-tinta-suave">
          {abreCuenta ? "Deja al menos un producto en esta cuenta." : "Al pasar todo, queda una sola cuenta."}
        </p>
      )}
    </Modal>
  );
}

export function ModalCambiarMesa({
  mesas,
  cuentas,
  enviando,
  onCerrar,
  onElegir,
}: {
  mesas: Mesa[];
  cuentas: Cuenta[];
  enviando: boolean;
  onCerrar: () => void;
  onElegir: (m: Mesa) => void;
}) {
  return (
    <Modal abierto titulo="Cambiar de mesa" onCerrar={onCerrar}>
      <div className="space-y-2">
        {mesas.map((m) => {
          const ocupadas = cuentas.filter((c) => c.mesa_id === m.id).length;
          const llena = ocupadas >= m.max_cuentas;
          return (
            <button
              key={m.id}
              disabled={llena || enviando}
              onClick={() => onElegir(m)}
              className="flex min-h-14 w-full items-center justify-between rounded-xl border border-borde px-4 font-semibold disabled:bg-crema disabled:text-tinta-suave"
            >
              {m.nombre}
              <span className={`text-sm ${llena ? "" : "text-cilantro"}`}>
                {llena ? "Ocupada" : ocupadas > 0 ? "Hay lugar" : "Libre"}
              </span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

/** Solo administrador (la base también lo revisa). */
export function ModalCancelar({
  nombre,
  total,
  enviando,
  onCerrar,
  onCancelar,
}: {
  nombre: string;
  total: number;
  enviando: boolean;
  onCerrar: () => void;
  onCancelar: (motivo: string | null) => void;
}) {
  const [motivo, setMotivo] = useState("");
  return (
    <Modal
      abierto
      titulo={`¿Cancelar ${nombre}?`}
      onCerrar={onCerrar}
      pie={
        <>
          <Boton variante="secundario" tamano="grande" onClick={onCerrar}>
            Volver
          </Boton>
          <Boton tamano="grande" className="flex-1" disabled={enviando} onClick={() => onCancelar(motivo.trim() || null)}>
            {enviando ? "Cancelando…" : "Sí, cancelar"}
          </Boton>
        </>
      }
    >
      <p className="mb-3 text-sm text-tinta-suave">
        No se cobrarán los {dinero(total)} ni se descontará inventario. Queda en el registro.
      </p>
      <Campo etiqueta="Motivo (opcional)" maxLength={140} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
    </Modal>
  );
}

/** Cambiar o borrar la nota de la cuenta. */
export function ModalNota({
  nota,
  enviando,
  onCerrar,
  onGuardar,
}: {
  nota: string;
  enviando: boolean;
  onCerrar: () => void;
  onGuardar: (nota: string | null) => void;
}) {
  const [texto, setTexto] = useState(nota);
  const igual = texto.trim() === nota;
  const guardar = () => (igual ? onCerrar() : onGuardar(texto.trim() || null));
  return (
    <Modal
      abierto
      titulo="Nota de la cuenta"
      onCerrar={onCerrar}
      pie={
        <>
          {nota && (
            <Boton variante="peligro" tamano="grande" disabled={enviando} onClick={() => onGuardar(null)}>
              Borrar
            </Boton>
          )}
          <Boton tamano="grande" className="flex-1" disabled={enviando || igual} onClick={guardar}>
            {enviando ? "Guardando…" : "Guardar nota"}
          </Boton>
        </>
      }
    >
      <Campo
        aria-label="Nota"
        placeholder="Sin cebolla, salsa aparte…"
        autoFocus
        maxLength={140}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && !enviando && guardar()}
      />
    </Modal>
  );
}
