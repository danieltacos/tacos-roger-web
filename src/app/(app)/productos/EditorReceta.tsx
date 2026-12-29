import { Trash2 } from "lucide-react";
import { leerMonto } from "@/lib/cobro";
import type { Costos } from "@/lib/costos";
import { dinero, numero } from "@/lib/formato";
import type { Insumo } from "@/lib/types";
import { BotonIcono, Selector } from "@/components/ui";

/** Renglón de receta mientras se edita (la cantidad es texto hasta guardar). */
export interface RenglonReceta {
  insumo_id: number;
  cantidad: string;
}

/** Insumos que consume una unidad del producto, con su costo y margen. */
export function EditorReceta({
  receta,
  insumos,
  costos,
  precio,
  onCambio,
}: {
  receta: RenglonReceta[];
  insumos: Insumo[];
  costos: Costos | null;
  precio: number | null;
  onCambio: (r: RenglonReceta[]) => void;
}) {
  const disponibles = insumos.filter((i) => i.activo && !receta.some((r) => r.insumo_id === i.id));
  const costo = receta.reduce((s, r) => s + (leerMonto(r.cantidad) || 0) * (costos?.get(r.insumo_id) ?? 0), 0);

  return (
    <fieldset className="space-y-2">
      <legend className="text-xs font-semibold text-tinta-suave">Receta: lo que se descuenta por cada uno que se vende</legend>
      {receta.length === 0 && <p className="text-sm text-tinta-suave">Sin insumos: al venderlo no se descuenta nada.</p>}
      {receta.map((r) => {
        const i = insumos.find((x) => x.id === r.insumo_id);
        return (
          <div key={r.insumo_id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{i?.nombre}</span>
            <input
              value={r.cantidad}
              inputMode="decimal"
              placeholder="0"
              aria-label={`Cantidad de ${i?.nombre}`}
              onChange={(e) =>
                onCambio(receta.map((x) => (x.insumo_id === r.insumo_id ? { ...x, cantidad: e.target.value } : x)))
              }
              className="cifras h-10 w-20 rounded-lg border border-borde px-2 text-right text-sm outline-none focus:border-salsa"
            />
            <span className="w-8 text-xs text-tinta-suave">{i?.unidad_medida}</span>
            <BotonIcono
              etiqueta={`Quitar ${i?.nombre}`}
              onClick={() => onCambio(receta.filter((x) => x.insumo_id !== r.insumo_id))}
              className="hover:text-salsa"
            >
              <Trash2 size={15} />
            </BotonIcono>
          </div>
        );
      })}
      <Selector
        aria-label="Agregar insumo"
        value=""
        onChange={(e) => onCambio([...receta, { insumo_id: Number(e.target.value), cantidad: "" }])}
      >
        <option value="">Agregar insumo…</option>
        {disponibles.map((i) => (
          <option key={i.id} value={i.id}>
            {i.nombre} ({i.unidad_medida})
          </option>
        ))}
      </Selector>
      {costos && receta.length > 0 && (
        <p className="cifras text-sm text-tinta-suave">
          Costo {dinero(costo)}
          {precio ? ` · Margen ${numero(((precio - costo) / precio) * 100, 0)}%` : ""}
        </p>
      )}
    </fieldset>
  );
}
