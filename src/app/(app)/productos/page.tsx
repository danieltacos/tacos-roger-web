"use client";

import { useCallback, useEffect, useState } from "react";
import { ImagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { BUCKET_FOTOS, mensajeError, supabase } from "@/lib/supabase";
import { leerMonto } from "@/lib/cobro";
import { leerCostos, type Costos } from "@/lib/costos";
import { dinero } from "@/lib/formato";
import type { Categoria, Insumo, Producto } from "@/lib/types";
import { SoloAdmin } from "@/components/SoloAdmin";
import {
  Boton,
  BotonIcono,
  Campo,
  Cargando,
  Encabezado,
  Etiqueta,
  Modal,
  Selector,
  Tarjeta,
  Vacio,
  useAvisos,
} from "@/components/ui";
import { EditorReceta, type RenglonReceta } from "./EditorReceta";

interface Formulario {
  id: number | null;
  nombre: string;
  precio: string;
  categoria_id: string;
  imagen_url: string | null;
  archivo: File | null;
  vistaPrevia: string | null;
  activo: boolean;
  receta: RenglonReceta[];
}

interface LineaGuardada {
  producto_id: number;
  insumo_id: number;
  cantidad_usada: number;
}

const VACIO: Formulario = {
  id: null, nombre: "", precio: "", categoria_id: "", imagen_url: null, archivo: null, vistaPrevia: null, activo: true, receta: [] };

export default function Productos() {
  return (
    <SoloAdmin>
      <Contenido />
    </SoloAdmin>
  );
}

function Contenido() {
  const { avisar, confirmar } = useAvisos();
  const [productos, setProductos] = useState<Producto[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [insumos, setInsumos] = useState<Insumo[]>([]);
  const [lineas, setLineas] = useState<LineaGuardada[]>([]);
  const [costos, setCostos] = useState<Costos | null>(null);
  const [cargando, setCargando] = useState(true);
  const [form, setForm] = useState<Formulario | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [incompleto, setIncompleto] = useState(false);
  const [verInactivos, setVerInactivos] = useState(false);

  const cargar = useCallback(async () => {
    const [p, c, i, r, k] = await Promise.all([
      supabase
        .from("producto")
        .select("id, nombre, precio, categoria_id, imagen_url, activo, categoria(nombre)")
        .order("nombre"),
      supabase.from("categoria").select("id, nombre, activo").order("nombre"),
      supabase.from("insumo").select("id, nombre, unidad_medida, stock_actual, stock_minimo, activo").order("nombre"),
      supabase.from("producto_insumo").select("producto_id, insumo_id, cantidad_usada"),
      leerCostos(),
    ]);
    const error = p.error ?? c.error ?? i.error ?? r.error ?? k.error;
    if (error) avisar(mensajeError(error), "error");
    setProductos((p.data ?? []) as unknown as Producto[]);
    setCategorias((c.data ?? []) as Categoria[]);
    setInsumos((i.data ?? []) as Insumo[]);
    setLineas((r.data ?? []) as LineaGuardada[]);
    setCostos(k.costos);
    // Sin insumos o recetas no se puede editar: al guardar parecería que la receta quedó vacía
    setIncompleto(!!(p.error ?? c.error ?? i.error ?? r.error));
    setCargando(false);
  }, [avisar]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  function abrir(p?: Producto, categoria?: number) {
    if (incompleto) return avisar("No se cargó todo. Recarga la página antes de editar.", "error");
    setForm(
      p
        ? {
            id: p.id,
            nombre: p.nombre,
            precio: String(p.precio),
            categoria_id: p.categoria_id ? String(p.categoria_id) : "",
            imagen_url: p.imagen_url,
            archivo: null,
            vistaPrevia: p.imagen_url,
            activo: p.activo,
            receta: lineas
              .filter((l) => l.producto_id === p.id)
              .map((l) => ({ insumo_id: l.insumo_id, cantidad: String(l.cantidad_usada) })),
          }
        : { ...VACIO, categoria_id: categoria ? String(categoria) : "" },
    );
  }

  function elegirFoto(archivo: File | undefined) {
    if (!archivo || !form) return;
    if (archivo.size > 5 * 1024 * 1024) return avisar("La foto pesa más de 5 MB", "error");
    setForm({ ...form, archivo, vistaPrevia: URL.createObjectURL(archivo) });
  }

  async function subirFoto(archivo: File): Promise<string> {
    const ext = archivo.name.split(".").pop()?.toLowerCase() || "jpg";
    const ruta = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await supabase.storage.from(BUCKET_FOTOS).upload(ruta, archivo, { contentType: archivo.type });
    if (error) throw error;
    return supabase.storage.from(BUCKET_FOTOS).getPublicUrl(ruta).data.publicUrl;
  }

  /** Deja la receta guardada igual a la del formulario. Se puede repetir sin problema si algo falla. */
  async function guardarReceta(producto_id: number, receta: LineaGuardada[]) {
    const antes = lineas.filter((l) => l.producto_id === producto_id);
    const cambios = receta.filter(
      (r) => Number(antes.find((l) => l.insumo_id === r.insumo_id)?.cantidad_usada) !== r.cantidad_usada,
    );
    const quitados = antes.filter((l) => !receta.some((r) => r.insumo_id === l.insumo_id)).map((l) => l.insumo_id);
    if (cambios.length > 0) {
      const { error } = await supabase.from("producto_insumo").upsert(cambios);
      if (error) throw error;
    }
    if (quitados.length > 0) {
      const { error } = await supabase
        .from("producto_insumo")
        .delete()
        .eq("producto_id", producto_id)
        .in("insumo_id", quitados);
      if (error) throw error;
    }
  }

  async function guardar() {
    if (!form) return;
    const precio = leerMonto(form.precio);
    if (!form.nombre.trim() || !form.categoria_id) return avisar("Completa nombre y categoría", "error");
    if (precio === null || Number.isNaN(precio)) return avisar("El precio debe ser un número (ej. 25.50)", "error");
    for (const r of form.receta) {
      if (!leerMonto(r.cantidad)) {
        const nombre = insumos.find((i) => i.id === r.insumo_id)?.nombre;
        return avisar(`Escribe cuánto usa de ${nombre} (mínimo 0.01, hasta 2 decimales)`, "error");
      }
    }

    setGuardando(true);
    let id = form.id;
    let productoGuardado = false;
    try {
      const imagen_url = form.archivo ? await subirFoto(form.archivo) : form.imagen_url;
      // Si algo falla después, el reintento no vuelve a subir la foto
      setForm((f) => f && { ...f, imagen_url, archivo: null });
      const datos = {
        nombre: form.nombre.trim(),
        precio,
        categoria_id: Number(form.categoria_id),
        imagen_url,
        activo: form.activo,
      };
      if (id) {
        const { error } = await supabase.from("producto").update(datos).eq("id", id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from("producto").insert(datos).select("id").single();
        if (error) throw error;
        id = data.id as number;
        // Ya existe: si la receta falla, el reintento lo edita en vez de crear otro
        setForm((f) => f && { ...f, id });
      }
      productoGuardado = true;
      const producto_id = id;
      await guardarReceta(
        producto_id,
        form.receta.map((r) => ({ producto_id, insumo_id: r.insumo_id, cantidad_usada: leerMonto(r.cantidad)! })),
      );
      avisar(form.id ? "Producto actualizado" : "Producto agregado");
      setForm(null);
    } catch (e) {
      avisar(
        productoGuardado
          ? `El producto se guardó, pero su receta no. Vuelve a tocar Guardar. (${mensajeError(e)})`
          : mensajeError(e),
        "error",
      );
    } finally {
      setGuardando(false);
      cargar();
    }
  }

  async function alternarActivo(p: Producto) {
    const { error } = await supabase.from("producto").update({ activo: !p.activo }).eq("id", p.id);
    if (error) return avisar(mensajeError(error), "error");
    cargar();
  }

  async function borrar(p: Producto) {
    const ok = await confirmar({
      titulo: `¿Borrar "${p.nombre}"?`,
      mensaje: "Si ya se vendió o tiene receta no se puede borrar; en ese caso se desactivará y dejará de aparecer en Ventas.",
      textoConfirmar: "Borrar",
      peligro: true,
    });
    if (!ok) return;
    const { error } = await supabase.from("producto").delete().eq("id", p.id);
    if (error?.code === "23503") {
      await supabase.from("producto").update({ activo: false }).eq("id", p.id);
      avisar(`"${p.nombre}" tiene historial, así que se desactivó`);
    } else if (error) {
      avisar(mensajeError(error), "error");
    } else {
      avisar(`"${p.nombre}" borrado`);
    }
    cargar();
  }

  const lista = productos.filter((p) => verInactivos || p.activo);
  // Todas las categorías activas (aunque estén vacías) y las inactivas que aún tienen productos
  const grupos: { id: number | null; nombre: string; productos: Producto[] }[] = [
    ...categorias.map((c) => ({ ...c, productos: lista.filter((p) => p.categoria_id === c.id) })),
    { id: null, nombre: "Sin categoría", activo: false, productos: lista.filter((p) => p.categoria_id === null) },
  ].filter((g) => g.activo || g.productos.length > 0);
  const inactivos = productos.length - productos.filter((p) => p.activo).length;

  const conReceta = (id: number) => {
    const n = lineas.filter((l) => l.producto_id === id).length;
    return n === 0 ? "Sin receta" : `${n} ${n === 1 ? "insumo" : "insumos"}`;
  };

  return (
    <div className="mx-auto max-w-4xl">
      <Encabezado
        titulo="Productos"
        subtitulo="Lo que se vende: nombre, precio, categoría, foto y receta."
        acciones={
          <Boton onClick={() => abrir()}>
            <Plus size={16} /> Nuevo producto
          </Boton>
        }
      />

      {inactivos > 0 && (
        <label className="mb-3 flex items-center gap-2 text-sm text-tinta-suave">
          <input type="checkbox" checked={verInactivos} onChange={(e) => setVerInactivos(e.target.checked)} className="accent-salsa" />
          Mostrar inactivos ({inactivos})
        </label>
      )}

      {cargando ? (
        <Cargando />
      ) : productos.length === 0 ? (
        <Vacio>Todavía no hay productos.</Vacio>
      ) : (
        <div className="space-y-5">
          {grupos.map((g) => (
            <section key={g.id}>
              <div className="mb-2 flex items-center gap-2">
                <h2 className="font-display text-lg font-bold">{g.nombre}</h2>
                <Etiqueta>{g.productos.length}</Etiqueta>
                {g.id !== null && (
                  <BotonIcono etiqueta={`Agregar a ${g.nombre}`} className="ml-auto" onClick={() => abrir(undefined, g.id!)}>
                    <Plus size={18} />
                  </BotonIcono>
                )}
              </div>
              {g.productos.length === 0 ? (
                <p className="text-sm text-tinta-suave">Sin productos en esta categoría.</p>
              ) : (
                <Tarjeta className="divide-y divide-borde">
                  {g.productos.map((p) => (
                    <div key={p.id} className="flex items-center gap-3 px-3 py-2.5">
                      <div className="size-12 shrink-0 overflow-hidden rounded-lg bg-crema">
                        {p.imagen_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.imagen_url} alt="" className="size-full object-cover" />
                        ) : (
                          <div className="flex size-full items-center justify-center font-display font-bold text-salsa/30">
                            {p.nombre.charAt(0)}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className={`truncate text-sm font-semibold ${p.activo ? "" : "text-gray-400"}`}>{p.nombre}</div>
                        <div className="text-xs text-tinta-suave">{conReceta(p.id)}</div>
                      </div>
                      <span className="cifras text-sm font-bold">{dinero(p.precio)}</span>
                      <button onClick={() => alternarActivo(p)} title={p.activo ? "Desactivar" : "Activar"} className="hidden sm:block">
                        <Etiqueta tono={p.activo ? "ok" : "apagado"}>{p.activo ? "Activo" : "Inactivo"}</Etiqueta>
                      </button>
                      <BotonIcono etiqueta="Editar" onClick={() => abrir(p)}>
                        <Pencil size={16} />
                      </BotonIcono>
                      <BotonIcono etiqueta="Borrar" onClick={() => borrar(p)} className="hover:text-salsa">
                        <Trash2 size={16} />
                      </BotonIcono>
                    </div>
                  ))}
                </Tarjeta>
              )}
            </section>
          ))}
        </div>
      )}

      <Modal
        abierto={!!form}
        titulo={form?.id ? "Editar producto" : "Nuevo producto"}
        onCerrar={() => setForm(null)}
        pie={
          <>
            <Boton variante="secundario" onClick={() => setForm(null)}>
              Cancelar
            </Boton>
            <Boton onClick={guardar} disabled={guardando}>
              {guardando ? "Guardando…" : "Guardar"}
            </Boton>
          </>
        }
      >
        {form && (
          <div className="space-y-3">
            <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-borde p-3 hover:border-salsa">
              <div className="size-16 shrink-0 overflow-hidden rounded-lg bg-crema">
                {form.vistaPrevia ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={form.vistaPrevia} alt="" className="size-full object-cover" />
                ) : (
                  <div className="flex size-full items-center justify-center text-tinta-suave">
                    <ImagePlus size={22} />
                  </div>
                )}
              </div>
              <span className="text-sm font-semibold text-tinta-suave">{form.vistaPrevia ? "Cambiar foto" : "Agregar foto"}</span>
              <input type="file" accept="image/*" className="hidden" onChange={(e) => elegirFoto(e.target.files?.[0])} />
            </label>
            <Campo etiqueta="Nombre" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
            <div className="grid grid-cols-2 gap-3">
              <Campo
                etiqueta="Precio"
                inputMode="decimal"
                value={form.precio}
                onChange={(e) => setForm({ ...form, precio: e.target.value })}
              />
              <Selector
                etiqueta="Categoría"
                value={form.categoria_id}
                onChange={(e) => setForm({ ...form, categoria_id: e.target.value })}
              >
                <option value="">Elige…</option>
                {categorias
                  .filter((c) => c.activo || String(c.id) === form.categoria_id)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
              </Selector>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.activo}
                onChange={(e) => setForm({ ...form, activo: e.target.checked })}
                className="size-4 accent-salsa"
              />
              Activo (aparece en Ventas)
            </label>
            <EditorReceta
              receta={form.receta}
              insumos={insumos}
              costos={costos}
              precio={leerMonto(form.precio) || null}
              onCambio={(receta) => setForm({ ...form, receta })}
            />
          </div>
        )}
      </Modal>
    </div>
  );
}
