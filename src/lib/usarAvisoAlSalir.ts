"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/**
 * Mientras `activo`, pregunta antes de salir de la pantalla: al tocar un enlace,
 * con el botón "atrás" del celular y al cerrar o recargar la página.
 * `preguntar` regresa true si se puede salir.
 */
export function useAvisoAlSalir(activo: boolean, preguntar: () => Promise<boolean>) {
  const router = useRouter();
  const pregunta = useRef(preguntar);
  const extra = useRef(false); // ya se puso la entrada extra del historial
  const saliendo = useRef(false);

  useEffect(() => {
    pregunta.current = preguntar;
  });

  useEffect(() => {
    if (!activo) return;

    async function alTocar(e: MouseEvent) {
      const enlace = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!enlace || enlace.target === "_blank" || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (enlace.origin !== location.origin) return;
      // En "capture" sobre window: llega antes que el Link de Next
      e.preventDefault();
      e.stopPropagation();
      const destino = enlace.pathname + enlace.search;
      if (await pregunta.current()) router.push(destino);
    }

    // "Atrás" no se puede cancelar: se agrega una entrada igual al historial, y al
    // consumirla se pregunta sin haber salido todavía
    if (!extra.current) {
      window.history.pushState(null, "", window.location.href);
      extra.current = true;
    }
    async function alRegresar() {
      extra.current = false;
      if (saliendo.current) return;
      if (await pregunta.current()) {
        saliendo.current = true;
        return window.history.back();
      }
      window.history.pushState(null, "", window.location.href);
      extra.current = true;
    }

    const alCerrar = (e: BeforeUnloadEvent) => e.preventDefault();

    window.addEventListener("click", alTocar, true);
    window.addEventListener("popstate", alRegresar);
    window.addEventListener("beforeunload", alCerrar);
    return () => {
      window.removeEventListener("click", alTocar, true);
      window.removeEventListener("popstate", alRegresar);
      window.removeEventListener("beforeunload", alCerrar);
    };
  }, [activo, router]);
}
