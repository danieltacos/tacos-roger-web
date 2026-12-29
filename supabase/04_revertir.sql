-- =====================================================================
-- Tacos el Roger · Revertir la migración 04
-- ---------------------------------------------------------------------
-- Regresa los 2 permisos a como los dejó 02_seguridad.sql: cualquier
-- usuario con sesión (también un cajero) vuelve a leer TODAS las ventas
-- y su detalle. Borra la función auxiliar de la 04.
-- No toca datos ni las demás funciones.
--
-- No importa el orden con la web: la nueva y la anterior funcionan con
-- la migración 04 o sin ella. Se puede correr más de una vez.
-- =====================================================================

begin;
set local lock_timeout = '5s';

drop policy if exists leer on public.venta;
create policy leer on public.venta         for select to authenticated using (true);

drop policy if exists leer on public.detalle_venta;
create policy leer on public.detalle_venta for select to authenticated using (true);

-- Al final, porque el permiso de arriba la usaba
drop function if exists public.puede_leer_venta(bigint);

commit;
