"use client";

import { useState } from "react";
import { Boton, useAvisos } from "./ui";

interface Props {
  cuentaId?: string;
  onCambio?: () => void;
}

/** Solo en el modo demo: provocar lo que normalmente pasa por accidente o desde otro celular. */
export function ControlesDemo(props: Props) {
  // Escrito así para que "next build" elimine estos botones de la web publicada
  if (process.env.NODE_ENV !== "development" || process.env.NEXT_PUBLIC_MODO_DEMO !== "1") return null;
  return <Botones {...props} />;
}

function Botones({ cuentaId, onCambio }: Props) {
  const { avisar } = useAvisos();
  const [corte, setCorte] = useState(false);
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-maiz px-3 py-2 text-xs">
      <b>Demo:</b>
      <Boton
        variante="secundario"
        tamano="chico"
        className="!text-xs"
        onClick={async () => {
          if (process.env.NODE_ENV !== "development") return;
          const { otroCelular } = await import("@/lib/demo");
          if (!otroCelular(cuentaId)) return avisar("Primero abre una cuenta", "error");
          setTimeout(() => onCambio?.(), 800);
        }}
      >
        Otro celular agrega
      </Boton>
      <Boton
        variante="secundario"
        tamano="chico"
        className="!text-xs"
        disabled={corte}
        onClick={async () => {
          if (process.env.NODE_ENV !== "development") return;
          const { cortarSiguiente } = await import("@/lib/demo");
          cortarSiguiente(() => setCorte(false));
          setCorte(true);
        }}
      >
        {corte ? "El próximo envío se cortará" : "Cortar conexión"}
      </Boton>
    </div>
  );
}
