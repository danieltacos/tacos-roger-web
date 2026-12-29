"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { dinero } from "@/lib/formato";
import type { Producto } from "@/lib/types";
import type { Menu } from "@/lib/usarMenu";
import { Chip, Vacio } from "./ui";

/** Productos para tocar y agregar, con búsqueda y categorías (Ventas y Mesas). */
export function Catalogo({
  menu: { productos, categorias },
  enPedido,
  onElegir,
}: {
  menu: Menu;
  enPedido: (productoId: number) => number;
  onElegir: (p: Producto) => void;
}) {
  const [filtroCategoria, setFiltroCategoria] = useState<number | null>(null);
  const [busqueda, setBusqueda] = useState("");

  const visibles = useMemo(() => {
    const b = busqueda.trim().toLowerCase();
    return productos.filter(
      (p) => (filtroCategoria === null || p.categoria_id === filtroCategoria) && (!b || p.nombre.toLowerCase().includes(b)),
    );
  }, [productos, filtroCategoria, busqueda]);

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3">
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-tinta-suave" />
          <input
            type="search"
            placeholder="Buscar producto…"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="h-11 w-full rounded-xl border border-borde bg-white pl-9 pr-3 text-sm outline-none focus:border-salsa focus:ring-2 focus:ring-salsa/20"
          />
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
          <Chip activo={filtroCategoria === null} onClick={() => setFiltroCategoria(null)}>
            Todo
          </Chip>
          {categorias.map((c) => (
            <Chip key={c.id} activo={filtroCategoria === c.id} onClick={() => setFiltroCategoria(c.id)}>
              {c.nombre}
            </Chip>
          ))}
        </div>
      </div>

      {visibles.length === 0 ? (
        <Vacio>{productos.length === 0 ? "No hay productos activos. Agrégalos en Productos." : "Nada coincide con la búsqueda."}</Vacio>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {visibles.map((p) => {
            const enCarrito = enPedido(p.id);
            return (
              <button
                key={p.id}
                onClick={() => onElegir(p)}
                className={`group relative overflow-hidden rounded-xl border bg-white text-left transition active:scale-[0.98] ${
                  enCarrito ? "border-salsa ring-2 ring-salsa/20" : "border-borde hover:border-salsa/50"
                }`}
              >
                <div className="aspect-[16/10] w-full bg-crema">
                  {p.imagen_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.imagen_url} alt="" className="size-full object-cover" loading="lazy" />
                  ) : (
                    <div className="flex size-full items-center justify-center font-display text-4xl font-bold text-salsa/25">
                      {p.nombre.charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
                <div className="p-2.5">
                  <div className="line-clamp-2 text-sm font-semibold leading-tight">{p.nombre}</div>
                  <div className="cifras mt-1 text-sm font-bold text-salsa">{dinero(p.precio)}</div>
                </div>
                {enCarrito > 0 && (
                  <span className="cifras absolute right-2 top-2 flex size-7 items-center justify-center rounded-full bg-salsa text-sm font-bold text-white shadow">
                    {enCarrito}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
