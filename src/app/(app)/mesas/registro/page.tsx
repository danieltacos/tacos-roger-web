"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { mensajeError, supabase } from "@/lib/supabase";
import { dinero, fechaHora } from "@/lib/formato";
import { useMesas } from "@/lib/usarCuentas";
import { SoloAdmin } from "@/components/SoloAdmin";
import { Boton, Cargando, Encabezado, Tarjeta, Vacio, useAvisos } from "@/components/ui";

const POR_PAGINA = 50;
const COLUMNAS =
  "id, cuenta_id, accion, producto, cantidad, precio, detalle, usuario_nombre, fecha, cuenta(mesa_id, numero, cuenta_producto(cantidad, precio, producto(nombre)))";

interface Anotacion {
  id: number;
  cuenta_id: string;
  accion: "abrir" | "agregar" | "quitar" | "pasar" | "juntar" | "cambiar_mesa" | "nota" | "cancelar" | "vacia" | "cobrar";
  producto: string | null;
  cantidad: number | null;
  precio: number | null;
  detalle: string | null;
  usuario_nombre: string | null;
  fecha: string;
  cuenta: {
    mesa_id: number;
    numero: number;
    cuenta_producto: { cantidad: number; precio: number; producto: { nombre: string } | null }[];
  } | null;
}

const ACCIONES: Record<Anotacion["accion"], string> = {
  abrir: "Abrió la cuenta",
  agregar: "Agregó",
  quitar: "Quitó",
  pasar: "Pasó",
  juntar: "Juntó las cuentas",
  cambiar_mesa: "Cambió de mesa",
  nota: "Cambió la nota",
  cancelar: "Canceló la cuenta",
  vacia: "La cuenta quedó vacía",
  cobrar: "Cobró",
};

export default function PaginaRegistro() {
  return (
    <SoloAdmin>
      <Suspense fallback={<Cargando />}>
        <Registro />
      </Suspense>
    </SoloAdmin>
  );
}

/** Quién quitó qué y cuándo (o todo lo que pasó). ?cuenta= para una sola. */
function Registro() {
  const cuentaId = useSearchParams().get("cuenta");
  const { avisar } = useAvisos();
  const mesas = useMesas();
  const [soloQuitado, setSoloQuitado] = useState(true);
  const [filas, setFilas] = useState<Anotacion[] | null>(null);
  const [hayMas, setHayMas] = useState(false);

  const pedir = useCallback(
    async (antesDe: number | null) => {
      let q = supabase.from("cuenta_registro").select(COLUMNAS).order("id", { ascending: false }).limit(POR_PAGINA);
      if (cuentaId) q = q.eq("cuenta_id", cuentaId);
      if (soloQuitado) q = q.in("accion", ["quitar", "cancelar"]);
      if (antesDe !== null) q = q.lt("id", antesDe);
      const { data, error } = await q;
      if (error) avisar(mensajeError(error), "error");
      return (data ?? []) as unknown as Anotacion[];
    },
    [cuentaId, soloQuitado, avisar],
  );

  useEffect(() => {
    let vigente = true;
    (async () => {
      setFilas(null);
      const lista = await pedir(null);
      if (!vigente) return;
      setFilas(lista);
      setHayMas(lista.length === POR_PAGINA);
    })();
    return () => {
      vigente = false;
    };
  }, [pedir]);

  async function cargarMas() {
    if (!filas) return;
    const lista = await pedir(filas[filas.length - 1].id);
    setFilas([...filas, ...lista]);
    setHayMas(lista.length === POR_PAGINA);
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href={cuentaId ? `/mesas/cuenta/?id=${cuentaId}` : "/mesas/"}
        className="mb-1 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-tinta-suave hover:text-salsa"
      >
        <ArrowLeft size={16} /> {cuentaId ? "Regresar a la cuenta" : "Mesas"}
      </Link>
      <Encabezado titulo="Registro de mesas" subtitulo={cuentaId ? "Solo de esta cuenta." : "Quién hizo qué y cuándo."} />

      <div className="mb-4 flex w-fit gap-1 rounded-lg bg-white p-1 ring-1 ring-borde">
        {[true, false].map((v) => (
          <button
            key={String(v)}
            aria-pressed={soloQuitado === v}
            onClick={() => setSoloQuitado(v)}
            className={`min-h-10 rounded-md px-4 text-sm font-semibold transition ${soloQuitado === v ? "bg-salsa text-white" : "text-tinta-suave"}`}
          >
            {v ? "Quitado y cancelado" : "Todo"}
          </button>
        ))}
      </div>

      {!filas ? (
        <Cargando />
      ) : filas.length === 0 ? (
        <Vacio>{soloQuitado ? "No se ha quitado nada." : "Todavía no hay movimientos."}</Vacio>
      ) : (
        <Tarjeta className="divide-y divide-borde">
          {filas.map((f) => (
            <div key={f.id} className="px-4 py-3 text-sm">
              <div className="flex justify-between gap-3">
                <span className="min-w-0 break-words font-semibold">
                  {ACCIONES[f.accion]}
                  {f.producto && ` ${f.cantidad}× ${f.producto}`}
                </span>
                {f.producto && <span className="cifras shrink-0 font-bold">{dinero(Number(f.precio) * (f.cantidad ?? 0))}</span>}
              </div>
              {f.accion === "cancelar" && f.cuenta && (
                <p className="cifras">
                  {f.cuenta.cuenta_producto.map((p) => `${p.cantidad}× ${p.producto?.nombre}`).join(", ")} ·{" "}
                  <b>{dinero(f.cuenta.cuenta_producto.reduce((s, p) => s + p.cantidad * Number(p.precio), 0))}</b>
                </p>
              )}
              {f.detalle && <p className="break-words">{f.detalle}</p>}
              <p className="text-xs text-tinta-suave">
                {f.usuario_nombre ?? "Usuario eliminado"} · {fechaHora(f.fecha)}
                {f.cuenta && ` · ${mesas?.find((m) => m.id === f.cuenta!.mesa_id)?.nombre ?? "Mesa"}, cuenta ${f.cuenta.numero}`}
              </p>
            </div>
          ))}
        </Tarjeta>
      )}
      {hayMas && (
        <Boton variante="secundario" className="mt-4 w-full" onClick={cargarMas}>
          Cargar más
        </Boton>
      )}
    </div>
  );
}
