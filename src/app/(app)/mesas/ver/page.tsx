"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { mensajeError } from "@/lib/supabase";
import { dinero, fechaHora } from "@/lib/formato";
import { agrupar, piezasDe, totalDe } from "@/lib/cuentas";
import { useCuentas, useMesas } from "@/lib/usarCuentas";
import { Linea, Papel, Producto, Seccion } from "@/components/Papel";
import { Boton, Cargando, Vacio } from "@/components/ui";

export default function PaginaVer() {
  return (
    <Suspense fallback={<Cargando />}>
      <VerCuenta />
    </Suspense>
  );
}

/** La cuenta para enseñarla o imprimirla antes de pagar. No es un ticket: dice NO PAGADA. */
function VerCuenta() {
  const id = useSearchParams().get("id");
  const mesas = useMesas();
  const { cuentas, error, ahora, recargar } = useCuentas();
  const cuenta = cuentas?.find((c) => c.id === id);

  if (!cuentas || !mesas) {
    return error ? (
      <Vacio>
        <p className="mb-3">{mensajeError(error)}</p>
        <Boton onClick={recargar}>Reintentar</Boton>
      </Vacio>
    ) : (
      <Cargando />
    );
  }

  const mesa = mesas.find((m) => m.id === cuenta?.mesa_id);
  const dividida = cuentas.filter((c) => c.mesa_id === cuenta?.mesa_id).length > 1;
  const grupos = cuenta ? agrupar(cuenta) : [];

  return (
    <div className="mx-auto max-w-sm print:max-w-none">
      <div className="mb-3 flex items-center justify-between print:hidden">
        <Link
          href={cuenta ? `/mesas/cuenta/?id=${cuenta.id}` : "/mesas/"}
          className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-tinta-suave hover:text-salsa"
        >
          <ArrowLeft size={16} /> {cuenta ? "Regresar a la cuenta" : "Mesas"}
        </Link>
        {cuenta && (
          <Boton variante="secundario" onClick={() => window.print()}>
            <Printer size={16} /> Imprimir
          </Boton>
        )}
      </div>

      {!cuenta ? (
        <Vacio>Esta cuenta ya no está abierta. Si se cobró, su ticket está en Historial.</Vacio>
      ) : (
        <Papel sello="NO PAGADA">
          <h1 className="text-center text-lg font-black">TACOS EL ROGER</h1>
          <p className="text-center font-bold">Cuenta por pagar</p>
          <p className="text-center text-xs text-tinta-suave">No es comprobante de pago</p>

          <Seccion>
            <Linea titulo="Mesa">
              {mesa?.nombre}
              {(dividida || cuenta.numero === 2) && `, cuenta ${cuenta.numero}`}
            </Linea>
            <Linea titulo="Impresa">{fechaHora(new Date(ahora).toISOString())}</Linea>
            {cuenta.empleado && <Linea titulo="Atiende">{cuenta.empleado.nombre}</Linea>}
          </Seccion>
          <Seccion>
            {grupos.map((g) => (
              <Producto key={g.clave} cantidad={g.cantidad} nombre={g.nombre} precio={g.precio} importe={g.precio * g.cantidad} />
            ))}
            <p className="text-xs text-tinta-suave">
              {piezasDe(grupos)} {piezasDe(grupos) === 1 ? "pieza" : "piezas"}
            </p>
          </Seccion>
          <Seccion>
            <div className="flex justify-between text-xl font-black">
              <span>POR PAGAR</span>
              <span>{dinero(totalDe(grupos))}</span>
            </div>
          </Seccion>
          {cuenta.nota && (
            <Seccion>
              <p className="break-words">
                <b>Nota:</b> {cuenta.nota}
              </p>
            </Seccion>
          )}
        </Papel>
      )}
    </div>
  );
}
