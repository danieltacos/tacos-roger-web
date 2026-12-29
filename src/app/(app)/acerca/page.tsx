import {
  BarChart3,
  BookOpen,
  Building2,
  CalendarDays,
  Code,
  GraduationCap,
  Package,
  ReceiptText,
  ShoppingCart,
  Tag,
  User,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { Encabezado, Tarjeta } from "@/components/ui";

const FUNCIONES: [LucideIcon, string][] = [
  [ShoppingCart, "Toma de pedidos y cobro con cálculo de cambio"],
  [ReceiptText, "Historial de ventas con ticket y cancelación"],
  [Package, "Inventario de insumos con descuento automático"],
  [UtensilsCrossed, "Menú con precios, fotos y recetas"],
  [BarChart3, "Reportes de ventas y ganancia por periodo"],
];

const PROYECTO: [LucideIcon, string, string][] = [
  [User, "Integrante", "Daniel Munguía de la Rosa"],
  [BookOpen, "Materia", "Desarrollo de Aplicaciones Web en la Nube y Móviles"],
  [GraduationCap, "Profesor", "Zeus Emanuel Gutiérrez Cobián"],
  [CalendarDays, "Calendario", "2026B"],
  [Building2, "Institución", "CUCEI - Universidad de Guadalajara"],
];

const TECNICA: [LucideIcon, string, string][] = [
  [Code, "Tecnología", "Next.js · React · Tailwind CSS · Supabase"],
  [Tag, "Versión", process.env.NEXT_PUBLIC_VERSION ?? ""],
];

/** Qué es la app y los créditos del proyecto escolar. La ven todos. */
export default function AcercaDe() {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Encabezado titulo="Acerca de" subtitulo="Punto de venta e inventario de la taquería Tacos el Roger." />
      <Seccion titulo="Qué hace">
        <Tarjeta className="space-y-3 p-4">
          {FUNCIONES.map(([Icono, texto]) => (
            <div key={texto} className="flex items-center gap-3 text-sm">
              <Icono size={18} className="shrink-0 text-salsa" />
              {texto}
            </div>
          ))}
        </Tarjeta>
      </Seccion>
      <Seccion titulo="Proyecto escolar">
        <Datos filas={PROYECTO} />
      </Seccion>
      <Seccion titulo="Información técnica">
        <Datos filas={TECNICA} />
      </Seccion>
    </div>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 font-display text-lg font-bold">{titulo}</h2>
      {children}
    </section>
  );
}

function Datos({ filas }: { filas: [LucideIcon, string, string][] }) {
  return (
    <Tarjeta className="p-4">
      <dl className="space-y-3">
        {filas.map(([Icono, titulo, valor]) => (
          <div key={titulo} className="flex items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-crema text-salsa">
              <Icono size={18} />
            </span>
            <div className="min-w-0">
              <dt className="text-xs text-tinta-suave">{titulo}</dt>
              <dd className="break-words text-sm font-semibold">{valor}</dd>
            </div>
          </div>
        ))}
      </dl>
    </Tarjeta>
  );
}
