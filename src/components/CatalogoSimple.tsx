"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { mensajeError, supabase } from "@/lib/supabase";
import { Boton, BotonIcono, Campo, Cargando, Encabezado, Etiqueta, Modal, Tarjeta, Vacio, useAvisos } from "./ui";
import { SoloAdmin } from "./SoloAdmin";

interface Fila {
  id: number;
  nombre: string;
  activo: boolean;
  rol?: string; // puesto del empleado (la tabla lo llama "rol" y es obligatorio)
}

const PUESTOS = ["Taquero", "Mesero", "Cajero"];

/**
 * Pantalla de catálogo sencillo: Categorías (solo nombre) y Empleados
 * (nombre y puesto). Agregar, editar, activar/desactivar y borrar (si no tiene historial).
 */
export function CatalogoSimple({
  tabla,
  titulo,
  singular,
  descripcion,
}: {
  tabla: "categoria" | "empleado";
  titulo: string;
  singular: string;
  descripcion: string;
}) {
  return (
    <SoloAdmin>
      <Contenido tabla={tabla} titulo={titulo} singular={singular} descripcion={descripcion} />
    </SoloAdmin>
  );
}

function Contenido({ tabla, titulo, singular, descripcion }: { tabla: string; titulo: string; singular: string; descripcion: string }) {
  const { avisar, confirmar } = useAvisos();
  const [filas, setFilas] = useState<Fila[]>([]);
  const [cargando, setCargando] = useState(true);
  const [nuevo, setNuevo] = useState("");
  const [editando, setEditando] = useState<Fila | null>(null);
  const [nombreEdit, setNombreEdit] = useState("");
  const conPuesto = tabla === "empleado";
  const [nuevoPuesto, setNuevoPuesto] = useState("");
  const [puestoEdit, setPuestoEdit] = useState("");

  const cargar = useCallback(async () => {
    const { data, error } = await supabase.from(tabla).select(conPuesto ? "id, nombre, activo, rol" : "id, nombre, activo").order("nombre");
    if (error) avisar(mensajeError(error), "error");
    setFilas((data ?? []) as unknown as Fila[]);
    setCargando(false);
  }, [tabla, conPuesto, avisar]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  async function agregar(e: FormEvent) {
    e.preventDefault();
    const nombre = nuevo.trim();
    const puesto = nuevoPuesto.trim();
    if (!nombre) return;
    if (conPuesto && !puesto) return avisar("Escribe el puesto del empleado", "error");
    const { error } = await supabase.from(tabla).insert(conPuesto ? { nombre, rol: puesto } : { nombre });
    if (error) return avisar(mensajeError(error), "error");
    setNuevo("");
    setNuevoPuesto("");
    avisar(`${singular} agregado`);
    cargar();
  }

  async function guardarEdicion() {
    if (!editando || !nombreEdit.trim()) return;
    if (conPuesto && !puestoEdit.trim()) return avisar("Escribe el puesto del empleado", "error");
    const { error } = await supabase.from(tabla).update(conPuesto ? { nombre: nombreEdit.trim(), rol: puestoEdit.trim() } : { nombre: nombreEdit.trim() }).eq("id", editando.id);
    if (error) return avisar(mensajeError(error), "error");
    setEditando(null);
    cargar();
  }

  async function alternarActivo(f: Fila) {
    const { error } = await supabase.from(tabla).update({ activo: !f.activo }).eq("id", f.id);
    if (error) return avisar(mensajeError(error), "error");
    cargar();
  }

  async function borrar(f: Fila) {
    const ok = await confirmar({
      titulo: `¿Borrar "${f.nombre}"?`,
      mensaje: "Si ya tiene historial no se podrá borrar; en ese caso se desactivará para que deje de aparecer.",
      textoConfirmar: "Borrar",
      peligro: true,
    });
    if (!ok) return;
    const { error } = await supabase.from(tabla).delete().eq("id", f.id);
    if (error?.code === "23503") {
      await supabase.from(tabla).update({ activo: false }).eq("id", f.id);
      avisar(`"${f.nombre}" tiene historial, así que se desactivó en lugar de borrarse`);
    } else if (error) {
      avisar(mensajeError(error), "error");
    } else {
      avisar(`"${f.nombre}" borrado`);
    }
    cargar();
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Encabezado titulo={titulo} subtitulo={descripcion} />

      <form onSubmit={agregar} className="mb-5 flex flex-wrap gap-2">
        <Campo
          className="min-w-40 flex-1"
          placeholder={`Nombre del nuevo ${singular.toLowerCase()}`}
          value={nuevo}
          onChange={(e) => setNuevo(e.target.value)}
        />
        {conPuesto && (
          <Campo
            className="min-w-28 flex-1"
            placeholder="Puesto"
            aria-label="Puesto"
            list="puestos"
            maxLength={50}
            value={nuevoPuesto}
            onChange={(e) => setNuevoPuesto(e.target.value)}
          />
        )}
        <Boton type="submit" disabled={!nuevo.trim() || (conPuesto && !nuevoPuesto.trim())}>
          <Plus size={16} /> Agregar
        </Boton>
      </form>
      {conPuesto && (
        <datalist id="puestos">
          {[...new Set([...filas.map((f) => f.rol ?? ""), ...PUESTOS])].filter(Boolean).map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
      )}

      {cargando ? (
        <Cargando />
      ) : filas.length === 0 ? (
        <Vacio>Todavía no hay registros.</Vacio>
      ) : (
        <Tarjeta className="divide-y divide-borde">
          {filas.map((f) => (
            <div key={f.id} className="flex items-center gap-2 px-4 py-2.5">
              <span className={`flex-1 text-sm font-medium ${f.activo ? "" : "text-gray-400"}`}>{f.nombre}
                {f.rol && <span className="block text-xs font-normal text-tinta-suave">{f.rol}</span>}
              </span>
              <button onClick={() => alternarActivo(f)} title={f.activo ? "Desactivar" : "Activar"}>
                <Etiqueta tono={f.activo ? "ok" : "apagado"}>{f.activo ? "Activo" : "Inactivo"}</Etiqueta>
              </button>
              <BotonIcono
                etiqueta="Editar"
                onClick={() => {
                  setEditando(f);
                  setNombreEdit(f.nombre);
                  setPuestoEdit(f.rol ?? "");
                }}
              >
                <Pencil size={16} />
              </BotonIcono>
              <BotonIcono etiqueta="Borrar" onClick={() => borrar(f)} className="hover:text-salsa">
                <Trash2 size={16} />
              </BotonIcono>
            </div>
          ))}
        </Tarjeta>
      )}

      <Modal
        abierto={!!editando}
        titulo={`Editar ${singular.toLowerCase()}`}
        onCerrar={() => setEditando(null)}
        pie={
          <>
            <Boton variante="secundario" onClick={() => setEditando(null)}>
              Cancelar
            </Boton>
            <Boton onClick={guardarEdicion}>Guardar</Boton>
          </>
        }
      >
        <Campo
          etiqueta="Nombre"
          autoFocus
          value={nombreEdit}
          onChange={(e) => setNombreEdit(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && guardarEdicion()}
        />
        {conPuesto && (
          <Campo
            className="mt-3"
            etiqueta="Puesto"
            list="puestos"
            maxLength={50}
            value={puestoEdit}
            onChange={(e) => setPuestoEdit(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && guardarEdicion()}
          />
        )}
      </Modal>
    </div>
  );
}
