"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import type { Perfil } from "./types";

interface EstadoSesion {
  cargando: boolean;
  sesion: Session | null;
  perfil: Perfil | null;
  /** No se pudo leer el perfil (sin internet, por ejemplo); no significa que no exista. */
  fallo: boolean;
  esAdmin: boolean;
  salir: () => Promise<void>;
}

/** Resultado de leer el perfil de un usuario. */
interface Lectura {
  usuario: string;
  perfil: Perfil | null;
  fallo: boolean;
}

const Contexto = createContext<EstadoSesion | null>(null);

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [iniciando, setIniciando] = useState(true);
  const [sesion, setSesion] = useState<Session | null>(null);
  const [lectura, setLectura] = useState<Lectura | null>(null);

  useEffect(() => {
    let activo = true;

    async function cargarPerfil(s: Session | null) {
      if (!s) {
        if (activo) setLectura(null);
        return;
      }
      const usuario = s.user.id;
      const { data, error } = await supabase
        .from("perfil")
        .select("id, email, nombre, rol")
        .eq("id", usuario)
        .maybeSingle();
      if (!activo) return;
      // Se vuelve a leer cada vez que se regresa a la app: si ahí falla el internet,
      // se conserva el perfil que ya se tenía para no cerrar la pantalla a media venta
      setLectura((antes) =>
        error
          ? antes?.usuario === usuario
            ? antes
            : { usuario, perfil: null, fallo: true }
          : { usuario, perfil: data as Perfil | null, fallo: false },
      );
    }

    supabase.auth.getSession().then(({ data }) => {
      if (!activo) return;
      setSesion(data.session);
      setIniciando(false);
      cargarPerfil(data.session);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_evento, s) => {
      setSesion(s);
      // Se difiere para no llamar a Supabase dentro del callback de auth
      setTimeout(() => cargarPerfil(s), 0);
    });

    return () => {
      activo = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  // Solo vale la lectura del usuario que está dentro
  const actual = sesion && lectura?.usuario === sesion.user.id ? lectura : null;

  const valor: EstadoSesion = {
    cargando: iniciando || (!!sesion && !actual),
    sesion,
    perfil: actual?.perfil ?? null,
    fallo: actual?.fallo ?? false,
    esAdmin: actual?.perfil?.rol === "admin",
    salir: async () => {
      await supabase.auth.signOut();
    },
  };

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function useSesion() {
  const c = useContext(Contexto);
  if (!c) throw new Error("useSesion debe usarse dentro de <ProveedorSesion>");
  return c;
}
