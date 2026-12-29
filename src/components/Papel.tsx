import type { ReactNode } from "react";
import { dinero } from "@/lib/formato";

/** Hoja de ticket, para verla o imprimirla. `sello`: CANCELADA, NO PAGADA… */
export function Papel({ sello, children }: { sello?: string; children: ReactNode }) {
  return (
    <article className="relative overflow-hidden rounded-lg border border-borde bg-white px-5 py-6 font-mono text-sm print:rounded-none print:border-0 print:p-0">
      {sello && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="-rotate-[18deg] rounded border-4 border-salsa px-3 text-3xl font-black tracking-widest text-salsa opacity-70">
            {sello}
          </span>
        </div>
      )}
      {children}
    </article>
  );
}

export function Producto({ cantidad, nombre, precio, importe }: { cantidad: number; nombre: string; precio: number; importe: number }) {
  return (
    <div className="flex gap-2">
      <span className="w-7 shrink-0">{cantidad}</span>
      <span className="min-w-0 flex-1 break-words">
        {nombre}
        <span className="block text-xs text-tinta-suave">{dinero(precio)} c/u</span>
      </span>
      <span className="shrink-0">{dinero(importe)}</span>
    </div>
  );
}

export function Seccion({ children }: { children: ReactNode }) {
  return <div className="mt-3 space-y-1 border-t border-dashed border-tinta-suave/50 pt-3">{children}</div>;
}

export function Linea({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <span className="shrink-0 text-tinta-suave">{titulo}</span>
      <span className="min-w-0 break-words text-right">{children}</span>
    </div>
  );
}
