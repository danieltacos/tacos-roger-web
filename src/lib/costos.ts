import { supabase } from "./supabase";

/** Costo por unidad de cada insumo (id → costo). Solo lo puede leer el administrador. */
export type Costos = Map<number, number>;

/** Lee los costos con la función de supabase/05_costos_y_reportes.sql. */
export async function leerCostos(): Promise<{ costos: Costos | null; error: unknown }> {
  const r = await supabase.rpc("costos_insumos");
  if (!r.error) {
    const filas = r.data as { insumo_id: number; costo_unitario: number }[];
    return { costos: new Map(filas.map((f) => [f.insumo_id, Number(f.costo_unitario)])), error: null };
  }
  if (r.error.code !== "PGRST202") return { costos: null, error: r.error };

  // La función no existe: la migración 05 aún no se corre y el costo todavía se lee directo
  const { data, error } = await supabase.from("insumo").select("id, costo_unitario");
  if (error) return { costos: null, error };
  return { costos: new Map(data.map((i) => [i.id as number, Number(i.costo_unitario ?? 0)])), error: null };
}
