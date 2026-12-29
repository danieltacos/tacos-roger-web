"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { mensajeError, supabase } from "@/lib/supabase";
import { diaDe, dinero, fechaHora, fechaLarga, hora, hoy } from "@/lib/formato";
import { centavos } from "@/lib/cobro";
import { useSesion } from "@/lib/sesion";
import { etiquetaPago, etiquetaServicio, type VentaTicket } from "@/lib/types";
import { BotonCancelarVenta } from "@/components/BotonCancelarVenta";
import { useMesas } from "@/lib/usarCuentas";
import { Linea, Papel, Producto, Seccion } from "@/components/Papel";
import { Boton, Cargando, Vacio, useAvisos } from "@/components/ui";

export default function PaginaTicket() {
  return (
    <Suspense fallback={<Cargando />}>
      <Contenido />
    </Suspense>
  );
}

function Contenido() {
  const id = Number(useSearchParams().get("id"));
  const { esAdmin } = useSesion();
  const { avisar } = useAvisos();
  const [cargando, setCargando] = useState(true);
  const [venta, setVenta] = useState<VentaTicket | null>(null);

  const cargar = useCallback(async () => {
    const { data, error } = await supabase
      .from("venta")
      .select(
        "id, fecha, total, metodo_pago, cancelada, cancelada_en, servicio, mesa, nota, efectivo_recibido, empleado(nombre), detalle_venta(id, cantidad, subtotal, producto(nombre))",
      )
      .eq("id", Number.isInteger(id) ? id : 0)
      .maybeSingle();
    if (error) avisar(mensajeError(error), "error");
    setVenta(data as unknown as VentaTicket | null);
    setCargando(false);
  }, [id, avisar]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  if (cargando) return <Cargando />;

  // El cajero solo ve tickets de hoy que no se cancelaron
  const visible = venta && (esAdmin || (!venta.cancelada && diaDe(venta.fecha) === hoy()));

  return (
    <div className="mx-auto max-w-sm print:max-w-none">
      <div className="mb-3 flex items-center justify-between print:hidden">
        <Link href="/historial/" className="inline-flex items-center gap-1 text-sm font-semibold text-tinta-suave hover:text-salsa">
          <ArrowLeft size={16} /> Historial
        </Link>
        {visible && (
          <Boton variante="secundario" tamano="chico" onClick={() => window.print()}>
            <Printer size={14} /> Imprimir
          </Boton>
        )}
      </div>

      {!visible ? (
        <Vacio>Este ticket no está disponible.</Vacio>
      ) : (
        <>
          <Ticket venta={venta} />
          {esAdmin && (
            <div className="mt-4 text-center print:hidden">
              {venta.cancelada ? (
                venta.cancelada_en && <p className="text-sm text-tinta-suave">Cancelada el {fechaHora(venta.cancelada_en)}</p>
              ) : (
                <BotonCancelarVenta id={venta.id} total={Number(venta.total)} onCancelada={cargar} />
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Ticket({ venta }: { venta: VentaTicket }) {
  const mesas = useMesas();
  const total = Number(venta.total);
  const recibido = venta.efectivo_recibido === null ? null : Number(venta.efectivo_recibido);
  const piezas = venta.detalle_venta.reduce((s, d) => s + d.cantidad, 0);

  return (
    <Papel sello={venta.cancelada ? "CANCELADA" : undefined}>

      <h1 className="text-center text-lg font-black">TACOS EL ROGER</h1>
      <p className="text-center text-tinta-suave">Ticket de venta</p>

      <Seccion>
        <Linea titulo="Folio">#{venta.id}</Linea>
        <Linea titulo="Fecha">{fechaLarga(diaDe(venta.fecha))}</Linea>
        <Linea titulo="Hora">{hora(venta.fecha)}</Linea>
        {venta.servicio && <Linea titulo="Servicio">{etiquetaServicio(venta, mesas)}</Linea>}
        {venta.empleado && <Linea titulo="Atendió">{venta.empleado.nombre}</Linea>}
      </Seccion>

      <Seccion>
        {venta.detalle_venta.map((d) => (
          <Producto
            key={d.id}
            cantidad={d.cantidad}
            nombre={d.producto?.nombre ?? "Producto eliminado"}
            precio={Number(d.subtotal) / d.cantidad}
            importe={Number(d.subtotal)}
          />
        ))}
        <p className="text-xs text-tinta-suave">
          {piezas} {piezas === 1 ? "pieza" : "piezas"}
        </p>
      </Seccion>

      <Seccion>
        <div className="flex justify-between text-xl font-black">
          <span>TOTAL</span>
          <span>{dinero(total)}</span>
        </div>
        <Linea titulo="Pago">{etiquetaPago(venta.metodo_pago)}</Linea>
        {recibido !== null && (
          <>
            <Linea titulo="Pagó con">{dinero(recibido)}</Linea>
            <Linea titulo="Cambio">{dinero(centavos(recibido - total))}</Linea>
          </>
        )}
      </Seccion>

      {venta.nota && (
        <Seccion>
          <p className="break-words">
            <b>Nota:</b> {venta.nota}
          </p>
        </Seccion>
      )}

      <Seccion>
        <p className="text-center">¡Gracias por su preferencia!</p>
      </Seccion>
    </Papel>
  );
}
