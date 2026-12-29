-- =====================================================================
-- Tacos el Roger · Revertir la migración 03
-- ---------------------------------------------------------------------
-- ⚠️  ORDEN: si la web nueva ya está publicada, PRIMERO regresa Netlify
--     a la versión anterior y DESPUÉS corre esto. La web nueva cobra con
--     cobrar_venta; si se borra antes, no podrá cobrar.
--
-- Qué hace: borra las 5 funciones nuevas. La web anterior sigue igual,
-- porque la migración 03 no tocó sus funciones.
--
-- Qué NO hace:
--   - No borra ventas, compras ni movimientos.
--   - No deshace los ajustes de inventario ya hechos: el stock se queda
--     como está y sus movimientos siguen en el historial.
--   - No borra las 5 columnas de venta ni su índice: vacías no estorban, y si tienen
--     datos se perderían. Para borrarlas, ve el paso 2.
-- =====================================================================

begin;
set local lock_timeout = '5s';

-- 1. Funciones nuevas
drop function if exists public.cobrar_venta(bigint, text, jsonb, text, uuid, integer, text, numeric);
drop function if exists public.registrar_entrada(bigint, numeric, numeric, text);
drop function if exists public.ajustar_inventario(bigint, numeric, text);
drop function if exists public.reporte_metodos_pago(date, date, text);
drop function if exists public.reporte_categorias(date, date, text);

-- 2. OPCIONAL y DEFINITIVO: borra mesa, nota, servicio, efectivo recibido e
--    identificador de pedido (con su índice) de todas las ventas. Normalmente no hace falta. Para hacerlo, quita
--    los "--" de estas 6 líneas.
-- alter table public.venta
--   drop column if exists servicio,
--   drop column if exists mesa,
--   drop column if exists nota,
--   drop column if exists efectivo_recibido,
--   drop column if exists pedido_id;

notify pgrst, 'reload schema';

commit;
