"use client";

import { useEffect, useState } from "react";
import { mensajeError, supabase } from "./supabase";
import type { Categoria, Empleado, Producto } from "./types";
import { useAvisos } from "@/components/ui";

export interface Menu {
  productos: Producto[];
  categorias: Categoria[];
  empleados: Empleado[];
}

/** Lo que se puede vender y quién atiende. null = cargando. */
export function useMenu(): Menu | null {
  const { avisar } = useAvisos();
  const [menu, setMenu] = useState<Menu | null>(null);

  useEffect(() => {
    let vigente = true;
    (async () => {
      const [p, c, e] = await Promise.all([
        supabase
          .from("producto")
          .select("id, nombre, precio, categoria_id, imagen_url, activo, categoria(nombre)")
          .eq("activo", true)
          .order("nombre"),
        supabase.from("categoria").select("id, nombre, activo").eq("activo", true).order("nombre"),
        supabase.from("empleado").select("id, nombre, activo").eq("activo", true).order("nombre"),
      ]);
      if (!vigente) return;
      const error = p.error ?? c.error ?? e.error;
      if (error) avisar(mensajeError(error), "error");
      setMenu({
        productos: (p.data ?? []) as unknown as Producto[],
        categorias: (c.data ?? []) as Categoria[],
        empleados: (e.data ?? []) as Empleado[],
      });
    })();
    return () => {
      vigente = false;
    };
  }, [avisar]);

  return menu;
}
