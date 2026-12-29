-- =====================================================================
-- Tacos el Roger · Migración 04 (qué ventas puede leer un cajero)
-- ---------------------------------------------------------------------
-- Antes: cualquier usuario con sesión podía leer TODAS las ventas.
-- Ahora: - admin  → lee todas las ventas y su detalle, igual que siempre.
--        - cajero → solo las ventas de hoy (hora de México) que no estén
--                   canceladas, y el detalle de esas ventas.
--
-- Solo cambia 2 permisos de lectura y agrega 1 función auxiliar. No toca
-- datos, columnas ni funciones existentes: cobrar y cancelar siguen igual.
--
-- Requisitos: 01_mejoras.sql y 02_seguridad.sql. No depende de la 03:
--             se puede correr antes o después de ella.
-- Cómo:       Supabase → SQL Editor → pega todo el archivo → Run.
--             Mejor con el negocio cerrado.
-- Revertir:   04_revertir.sql
--
-- Va en una sola transacción: si algo falla, no se aplica nada.
-- Se puede correr más de una vez. Si algún día vuelves a correr la 02,
-- corre esta otra vez después (la 02 abre de nuevo la lectura).
-- =====================================================================

begin;

-- Si una venta en curso tiene ocupada la tabla, mejor fallar a los 5
-- segundos (y volver a intentar) que dejar las cajas esperando.
set local lock_timeout = '5s';

do $$
begin
  if to_regprocedure('public.es_admin()') is null then
    raise exception 'Falta correr 01_mejoras.sql';
  end if;
  -- Los permisos de lectura se suman: si quedara otro además de "leer",
  -- el límite no serviría de nada.
  if (select count(*) from pg_policies
      where schemaname = 'public' and tablename in ('venta', 'detalle_venta') and policyname = 'leer') <> 2 then
    raise exception 'Falta correr 02_seguridad.sql';
  end if;
  if exists (select 1 from pg_policies
             where schemaname = 'public' and tablename in ('venta', 'detalle_venta') and policyname <> 'leer') then
    raise exception 'venta o detalle_venta tienen otros permisos además de "leer": revísalos antes de seguir';
  end if;
  if exists (select 1 from pg_class
             where oid in ('public.venta'::regclass, 'public.detalle_venta'::regclass) and not relrowsecurity) then
    raise exception 'venta o detalle_venta no tienen RLS activado: corre 02_seguridad.sql';
  end if;
end;
$$;

-- 1. Ventas. El día empieza y termina a medianoche en hora de México.
drop policy leer on public.venta;
create policy leer on public.venta for select to authenticated
using (
  (select public.es_admin())
  or (
    not cancelada
    and fecha >= (date_trunc('day', now() at time zone 'America/Mexico_City')) at time zone 'America/Mexico_City'
    and fecha <  (date_trunc('day', now() at time zone 'America/Mexico_City') + interval '1 day') at time zone 'America/Mexico_City'
  )
);

-- 2. Detalle: solo el de las ventas que ese usuario puede leer.
--    La función consulta venta con los permisos de quien pregunta
--    (security invoker), así que la regla vive solo arriba. Va en una
--    función porque escrita directo en el permiso hacía lentos el
--    historial o los reportes.
create or replace function public.puede_leer_venta(p_venta_id bigint)
returns boolean
language sql
stable
security invoker
set search_path = public
as $$
  select exists (select 1 from venta where id = p_venta_id);
$$;

revoke all on function public.puede_leer_venta(bigint) from public, anon;
grant execute on function public.puede_leer_venta(bigint) to authenticated;

drop policy leer on public.detalle_venta;
create policy leer on public.detalle_venta for select to authenticated
using (
  (select public.es_admin())
  or public.puede_leer_venta(venta_id)
);

commit;
