"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { mensajeError } from "@/lib/supabase";
import { claveNueva } from "@/lib/cuentas";
import { useCuentas, useMesas } from "@/lib/usarCuentas";
import { useMenu } from "@/lib/usarMenu";
import { Boton, Cargando, Vacio } from "@/components/ui";
import { PantallaCuenta } from "./PantallaCuenta";

export default function PaginaCuenta() {
  return (
    <Suspense fallback={<Cargando />}>
      <Contenido />
    </Suspense>
  );
}

/** ?id= una cuenta abierta · ?mesa=&numero= una que todavía no se abre */
function Contenido() {
  const router = useRouter();
  const params = useSearchParams();
  const mesas = useMesas();
  const menu = useMenu();
  const datos = useCuentas();

  if (!mesas || !menu || !datos.cuentas) {
    return datos.error ? (
      <Vacio>
        <p className="mb-3">{mensajeError(datos.error)}</p>
        <Boton onClick={datos.recargar}>Reintentar</Boton>
      </Vacio>
    ) : (
      <Cargando />
    );
  }

  const id = params.get("id");
  const mesa = mesas.find((m) => m.id === Number(params.get("mesa")));
  const numero = Number(params.get("numero")) === 2 && mesa?.max_cuentas === 2 ? 2 : 1;
  if (!id && !mesa) {
    return (
      <Vacio>
        <p className="mb-3">Elige una mesa.</p>
        <Boton onClick={() => router.replace("/mesas/")}>Ver mesas</Boton>
      </Vacio>
    );
  }

  const clave = id ?? claveNueva(mesa!.id, numero);
  return (
    // Con "key", cada cuenta tiene su propia pantalla y nunca se mezcla lo capturado
    <PantallaCuenta
      key={clave}
      clave={clave}
      nueva={id ? null : { mesa_id: mesa!.id, numero }}
      cobrarAlEntrar={params.get("cobrar") === "1"}
      mesas={mesas}
      menu={menu}
      cuentas={datos.cuentas}
      sinConexion={!!datos.error}
      ahora={datos.ahora}
      recargar={datos.recargar}
    />
  );
}
