import { billetesPara, centavos, leerMonto } from "@/lib/cobro";
import { METODOS_PAGO, type MetodoPago } from "@/lib/types";
import { Campo, Chip, Opciones } from "./ui";

/** Con cuánto paga y su cambio. null = no se capturó (es opcional); recibido NaN = no es un monto. */
export function calcularCambio(metodo: MetodoPago, efectivo: string, total: number) {
  const recibido = metodo === "efectivo" ? leerMonto(efectivo) : null;
  return { recibido, cambio: recibido === null || Number.isNaN(recibido) ? null : centavos(recibido - total) };
}

/** Método de pago y billete con el que pagan (Ventas y Mesas). */
export function Pago({
  total,
  metodo,
  onMetodo,
  efectivo,
  onEfectivo,
}: {
  total: number;
  metodo: MetodoPago;
  onMetodo: (m: MetodoPago) => void;
  efectivo: string;
  onEfectivo: (texto: string) => void;
}) {
  const { recibido, cambio } = calcularCambio(metodo, efectivo, total);
  return (
    <>
      <Opciones
        etiqueta="Método de pago"
        valor={metodo}
        opciones={METODOS_PAGO}
        onCambiar={(m) => {
          onMetodo(m);
          if (m !== "efectivo") onEfectivo("");
        }}
      />

      {metodo === "efectivo" && (
        <div>
          <Campo
            etiqueta="Paga con (opcional)"
            inputMode="decimal"
            placeholder="0.00"
            value={efectivo}
            onChange={(e) => onEfectivo(e.target.value)}
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Chip activo={cambio === 0} onClick={() => onEfectivo(String(total))}>
              Exacto
            </Chip>
            {billetesPara(total).map((b) => (
              <Chip key={b} activo={recibido === b} onClick={() => onEfectivo(String(b))}>
                ${b}
              </Chip>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
