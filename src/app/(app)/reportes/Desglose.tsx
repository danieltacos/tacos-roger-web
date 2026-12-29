import { centavos } from "@/lib/cobro";
import { dinero, numero } from "@/lib/formato";
import { Tarjeta } from "@/components/ui";

export interface Parte {
  etiqueta: string;
  detalle: string;
  importe: number;
}

/** Reparte lo vendido en partes con su porcentaje, y avisa si no suman el total. */
export function Desglose({
  titulo,
  partes,
  total,
  siNoCuadra,
}: {
  titulo: string;
  partes: Parte[] | null; // null = no se pudo cargar
  total: number;
  siNoCuadra: string;
}) {
  const diferencia = centavos(total - (partes ?? []).reduce((s, p) => s + p.importe, 0));
  return (
    <Tarjeta className="p-4">
      <h2 className="mb-3 text-sm font-bold">{titulo}</h2>
      {!partes ? (
        <p className="text-sm text-tinta-suave">No se pudo cargar. Recarga la página para intentar de nuevo.</p>
      ) : (
        <ul className="space-y-3">
          {partes.map((p) => {
            const pct = total > 0 ? (p.importe / total) * 100 : 0;
            return (
              <li key={p.etiqueta}>
                <div className="flex justify-between gap-2 text-sm">
                  <span className="min-w-0 break-words font-semibold">{p.etiqueta}</span>
                  <span className="cifras shrink-0 font-bold">{dinero(p.importe)}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-crema">
                  <div className="h-full rounded-full bg-salsa" style={{ width: `${Math.min(100, pct)}%` }} />
                </div>
                <div className="cifras mt-0.5 text-xs text-tinta-suave">
                  {p.detalle} · {numero(pct, 0)}%
                </div>
              </li>
            );
          })}
          {diferencia !== 0 && (
            <li className="text-xs text-tinta-suave">
              Diferencia con lo vendido: <b className="cifras">{dinero(diferencia)}</b>. {siNoCuadra}
            </li>
          )}
        </ul>
      )}
    </Tarjeta>
  );
}
