"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronRight, ClipboardList } from "lucide-react";
import { mensajeError } from "@/lib/supabase";
import { dinero } from "@/lib/formato";
import { useSesion } from "@/lib/sesion";
import {
  BORRADOR_VACIO,
  CLAVE_CARRITO,
  claveNueva,
  deOtroDia,
  guardarBorrador,
  leerBorrador,
  piezasDe,
  sumarABorrador,
  tiempoAbierta,
  totalDe,
} from "@/lib/cuentas";
import { useCuentas, useMesas } from "@/lib/usarCuentas";
import type { Cuenta, ItemCarrito, Mesa } from "@/lib/types";
import { Boton, Cargando, Encabezado, Vacio } from "@/components/ui";
import { ControlesDemo } from "@/components/ControlesDemo";

export default function PaginaMesas() {
  return (
    <Suspense fallback={<Cargando />}>
      <Mesas />
    </Suspense>
  );
}

/** Productos capturados en otra parte que se van a poner en la mesa que se toque. */
interface PorAsignar {
  items: ItemCarrito[];
  nota: string | null;
}

/** origen: "ventas" (el carrito) o la clave del borrador de otra cuenta. */
function leerPorAsignar(origen: string | null): PorAsignar | null {
  if (!origen) return null;
  if (origen !== "ventas") {
    const b = leerBorrador(origen);
    return b.items.length > 0 && !b.pendiente ? b : null;
  }
  try {
    const c = JSON.parse(localStorage.getItem(CLAVE_CARRITO) ?? "{}");
    return c.items?.length > 0 && !c.pendiente ? { items: c.items, nota: c.nota || null } : null;
  } catch {
    return null;
  }
}

function Mesas() {
  const router = useRouter();
  const { esAdmin } = useSesion();
  const origen = useSearchParams().get("asignar");
  const [porAsignar] = useState(() => leerPorAsignar(origen));
  const mesas = useMesas();
  const { cuentas, error, ahora, recargar } = useCuentas();

  /** Lleva a la cuenta; si vienen productos de otra parte, se los deja por guardar. */
  function entrar(clave: string, ruta: string, nota: string | null = null) {
    if (porAsignar && origen) {
      sumarABorrador(clave, porAsignar.items, porAsignar.nota, nota);
      if (origen === "ventas") localStorage.removeItem(CLAVE_CARRITO);
      else guardarBorrador(origen, BORRADOR_VACIO);
    }
    router.push(ruta);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Encabezado
        titulo="Mesas"
        acciones={
          esAdmin && (
            <Link href="/mesas/registro/" className="flex items-center gap-1.5 text-sm font-semibold text-salsa hover:underline">
              <ClipboardList size={16} /> Registro
            </Link>
          )
        }
      />

      {porAsignar && (
        <div className="mb-4 rounded-xl border-2 border-dashed border-maiz bg-maiz/15 p-4">
          <p className="font-semibold">
            {piezasDe(porAsignar.items)} {piezasDe(porAsignar.items) === 1 ? "producto" : "productos"} por asignar ·{" "}
            {dinero(totalDe(porAsignar.items))}
          </p>
          <p className="text-sm text-tinta-suave">Toca la mesa que los pidió.</p>
          {origen === "ventas" && (
            <Link href="/ventas/" className="mt-1 inline-block py-1 text-sm font-semibold text-salsa underline">
              Regresar a Ventas
            </Link>
          )}
        </div>
      )}

      <ControlesDemo />

      {!mesas || !cuentas ? (
        error ? (
          <Vacio>
            <p className="mb-3">{mensajeError(error)}</p>
            <Boton onClick={recargar}>Reintentar</Boton>
          </Vacio>
        ) : (
          <Cargando />
        )
      ) : (
        <>
          {!!error && <SinConexion />}
          <div className="space-y-3">
            {mesas.map((m) => (
              <TarjetaMesa
                key={m.id}
                mesa={m}
                cuentas={cuentas.filter((c) => c.mesa_id === m.id)}
                ahora={ahora}
                onEntrar={entrar}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function SinConexion() {
  return (
    <p className="mb-3 rounded-lg bg-maiz/20 px-3 py-2 text-sm">Sin conexión: lo que ves puede no estar al día.</p>
  );
}

function TarjetaMesa({
  mesa,
  cuentas,
  ahora,
  onEntrar,
}: {
  mesa: Mesa;
  cuentas: Cuenta[];
  ahora: number;
  onEntrar: (clave: string, ruta: string, nota?: string | null) => void;
}) {
  if (cuentas.length === 0) {
    const clave = claveNueva(mesa.id, 1);
    return (
      <button
        onClick={() => onEntrar(clave, `/mesas/cuenta/?mesa=${mesa.id}&numero=1`)}
        className="flex min-h-20 w-full items-center gap-3 rounded-xl border border-borde bg-white px-4 py-3 text-left transition active:scale-[0.99]"
      >
        <span className="min-w-0 flex-1">
          <span className="block font-display text-xl font-bold">{mesa.nombre}</span>
          <EnEsteCelular clave={clave} />
        </span>
        <span className="rounded-full bg-cilantro-suave px-3 py-1 text-sm font-bold text-cilantro">Libre</span>
      </button>
    );
  }
  const varias = cuentas.length > 1;
  return (
    <section aria-label={mesa.nombre} className="overflow-hidden rounded-xl border-2 border-salsa bg-white">
      {varias && (
        <div className="flex items-baseline justify-between bg-salsa-suave px-4 py-2">
          <h2 className="font-display text-xl font-bold">{mesa.nombre}</h2>
          <span className="cifras text-sm font-semibold text-salsa-oscura">
            2 cuentas · {dinero(cuentas.reduce((s, c) => s + totalDe(c.cuenta_producto), 0))}
          </span>
        </div>
      )}
      <div className="divide-y divide-borde">
        {cuentas.map((c) => (
          <button
            key={c.id}
            onClick={() => onEntrar(c.id, `/mesas/cuenta/?id=${c.id}`, c.nota)}
            className={`flex w-full items-center gap-3 px-4 py-3 text-left transition active:bg-crema ${varias ? "min-h-16" : "min-h-20"}`}
          >
            <span className="min-w-0 flex-1">
              <span className={`block font-bold ${varias ? "text-base" : "font-display text-xl"}`}>
                {varias ? `Cuenta ${c.numero}` : mesa.nombre}
              </span>
              <span className={`block text-sm ${deOtroDia(c.abierta_en) ? "font-semibold text-salsa" : "text-tinta-suave"}`}>
                {varias ? "" : "Ocupada · "}
                {tiempoAbierta(c.abierta_en, ahora)}
              </span>
              <EnEsteCelular clave={c.id} />
            </span>
            <span className="cifras font-display text-2xl font-bold text-salsa">{dinero(totalDe(c.cuenta_producto))}</span>
            <ChevronRight size={18} className="shrink-0 text-tinta-suave" />
          </button>
        ))}
      </div>
    </section>
  );
}

/** Aviso de que este celular tiene algo capturado que no ha llegado a la cuenta. */
function EnEsteCelular({ clave }: { clave: string }) {
  const b = leerBorrador(clave);
  if (b.pendiente) return <span className="block text-sm font-semibold text-salsa">Falta reintentar: se cortó la conexión</span>;
  if (b.items.length === 0) return null;
  return <span className="block text-sm font-semibold text-[#8a5a00]">{piezasDe(b.items)} sin guardar en este celular</span>;
}
