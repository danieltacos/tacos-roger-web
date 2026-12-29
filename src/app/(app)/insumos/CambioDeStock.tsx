import { ArrowRight } from "lucide-react";
import { numero } from "@/lib/formato";
import type { Insumo } from "@/lib/types";

/** Vista previa "actual → después". `despues` es null mientras no haya una cantidad válida. */
export function CambioDeStock({ insumo: i, despues }: { insumo: Insumo; despues: number | null }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl bg-crema px-4 py-3" aria-live="polite">
      <div>
        <div className="text-xs text-tinta-suave">Actual</div>
        <div className="cifras text-lg font-bold">
          {numero(i.stock_actual)} {i.unidad_medida}
        </div>
      </div>
      <ArrowRight size={20} className="shrink-0 text-tinta-suave" />
      <div className="text-right">
        <div className="text-xs text-tinta-suave">Después</div>
        <div className="cifras text-lg font-bold text-cilantro">
          {despues === null ? "—" : `${numero(despues)} ${i.unidad_medida}`}
        </div>
      </div>
    </div>
  );
}
