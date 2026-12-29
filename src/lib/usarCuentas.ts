"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import type { Cuenta, Mesa } from "./types";

/** Cada cuánto se revisa si otro celular cambió algo. */
const CADA_MS = 8_000;

const COLUMNAS =
  "id, mesa_id, numero, nota, empleado_id, abierta_en, empleado(nombre), cuenta_producto(id, producto_id, cantidad, precio, producto(nombre))";

/**
 * Cuentas abiertas, siempre al día: se vuelven a leer cada pocos segundos y al
 * regresar a la app. No toca lo que se está capturando, que vive aparte.
 */
export function useCuentas() {
  const [cuentas, setCuentas] = useState<Cuenta[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [ahora, setAhora] = useState(0);
  const turno = useRef(0);

  /** Regresa lo que leyó, o null si falló o si otra lectura más nueva le ganó. */
  const recargar = useCallback(async (): Promise<Cuenta[] | null> => {
    const mio = ++turno.current;
    const r = await supabase.from("cuenta").select(COLUMNAS).eq("estado", "abierta").order("numero");
    // Si mientras tanto empezó otra lectura, esta ya es vieja
    if (mio !== turno.current) return null;
    setError(r.error);
    setAhora(Date.now());
    if (r.error) return null;
    const lista = r.data as unknown as Cuenta[];
    setCuentas(lista);
    return lista;
  }, []);

  useEffect(() => {
    recargar();
    const alVolver = () => document.visibilityState === "visible" && recargar();
    const reloj = setInterval(alVolver, CADA_MS);
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("online", alVolver);
    return () => {
      clearInterval(reloj);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("online", alVolver);
    };
  }, [recargar]);

  return { cuentas, error, ahora, recargar };
}

let mesasLeidas: Mesa[] | null = null;
let lectura: Promise<Mesa[] | null> | null = null;

/** Una sola petición, aunque la pidan a la vez muchos renglones del historial. */
function leerMesas(): Promise<Mesa[] | null> {
  lectura ??= (async () => {
    const { data } = await supabase.from("mesa").select("id, nombre, max_cuentas").order("id");
    lectura = null; // si falló, la próxima pantalla lo vuelve a intentar
    if (data?.length) mesasLeidas = data as Mesa[];
    return mesasLeidas;
  })();
  return lectura;
}

/** Las mesas casi nunca cambian: se leen una vez por visita. null = todavía no. */
export function useMesas(): Mesa[] | null {
  const [mesas, setMesas] = useState(mesasLeidas);
  useEffect(() => {
    if (mesasLeidas) return;
    let vigente = true;
    leerMesas().then((m) => vigente && setMesas(m));
    return () => {
      vigente = false;
    };
  }, []);
  return mesas;
}
