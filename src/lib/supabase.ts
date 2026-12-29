import { createClient } from "@supabase/supabase-js";

/** Datos inventados y sin red. Solo existe en desarrollo: "next build" lo elimina. */
export const MODO_DEMO = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_MODO_DEMO === "1";

const url = MODO_DEMO ? "http://demo.invalid" : process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = MODO_DEMO ? "demo" : process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) {
  throw new Error(
    "Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Copia .env.example como .env.local.",
  );
}

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true },
  // import() dentro de la condición: así los datos inventados no llegan a la web publicada
  ...(process.env.NODE_ENV === "development" && MODO_DEMO
    ? { global: { fetch: async (e, i) => (await import("./demo")).fetchDemo(e, i) } }
    : {}),
});

export const BUCKET_FOTOS = "productos";

/** Convierte el error de Supabase en un mensaje entendible. */
export function mensajeError(error: unknown): string {
  if (!error) return "Error desconocido";
  const e = error as { code?: string; message?: string };
  if (e.code === "23503") {
    return "No se puede borrar porque tiene historial (ventas o recetas). Mejor desactívalo.";
  }
  if (e.code === "42501") return "No tienes permiso para hacer esto.";
  if (e.code === "PGRST202" || e.code === "PGRST205") return "La base de datos no está actualizada: falta correr un SQL de la carpeta supabase.";
  if (e.code === "PGRST301" || e.code === "PGRST303") return "Tu sesión venció. Cierra sesión y vuelve a entrar.";
  // Chrome, Safari y Firefox (en ese orden) cuando no hay conexión
  if (/failed to fetch|load failed|networkerror/i.test(e.message ?? "")) {
    return "Sin conexión. Revisa tu internet e intenta de nuevo.";
  }
  return e.message ?? String(error);
}
