-- =====================================================================
-- Tacos el Roger · Migración 05 (costos, movimientos y reportes)
-- ---------------------------------------------------------------------
-- ⚠️  CUÁNDO: DESPUÉS de publicar la web nueva en Netlify.
--     La web anterior lee el costo directamente: si corres esto antes,
--     sus pantallas Insumos y Recetas dejan de abrir (cobrar sí sigue
--     funcionando). La web nueva funciona sin la 05 y con ella.
--
--     Orden completo:  03  →  04  →  publicar la web nueva  →  05
--
-- Qué hace:
--   1. Solo el admin ve el costo de los insumos.
--   2. Solo el admin ve los movimientos de inventario.
--   3. Solo el admin cambia costos. El cajero sigue registrando compras,
--      pero sin mandar el costo.
--   4. Solo el admin obtiene datos de los 4 reportes (a un cajero le
--      salen vacíos).
--
-- Qué NO cambia: datos, ventas, recetas, stock, empleados, ni las
-- funciones de cobrar, cancelar y ajustar.
--
-- Requisitos: 01, 02 y 03.
-- Cómo:       Supabase → SQL Editor → pega todo el archivo → Run.
--             Mejor con el negocio cerrado.
-- Revertir:   05_revertir.sql. Si vas a regresar a la web anterior,
--             corre primero 05_revertir.sql.
--
-- Va en una sola transacción: si algo falla, no se aplica nada.
-- Se puede correr más de una vez. Si algún día vuelves a correr la 01,
-- la 02 o la 03, corre esta otra vez después: esas la deshacen en parte.
-- =====================================================================

begin;

-- Si una venta en curso tiene ocupada la tabla, mejor fallar a los 5
-- segundos (y volver a intentar) que dejar las cajas esperando.
set local lock_timeout = '5s';

do $$
begin
  if to_regprocedure('public.registrar_compra(bigint, numeric, numeric)') is null then
    raise exception 'Falta correr 01_mejoras.sql';
  end if;
  if to_regprocedure('public.registrar_entrada(bigint, numeric, numeric, text)') is null then
    raise exception 'Falta correr 03_unificar_apps.sql';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public'
                 and tablename = 'movimiento_inventario' and policyname = 'leer')
     or not (select relrowsecurity from pg_class where oid = 'public.movimiento_inventario'::regclass) then
    raise exception 'Falta correr 02_seguridad.sql';
  end if;
  -- Los permisos de lectura se suman: otro además de "leer" anularía el límite.
  if exists (select 1 from pg_policies where schemaname = 'public'
             and tablename = 'movimiento_inventario' and policyname <> 'leer') then
    raise exception 'movimiento_inventario tiene otros permisos además de "leer": revísalos antes de seguir';
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 1. Costo de los insumos
--    La columna costo_unitario deja de poder leerse directamente; las
--    demás siguen igual. El admin la lee con costos_insumos().
--    (Si algún día agregas una columna a insumo, vuelve a correr esto
--    para que la web pueda leerla.)
-- ---------------------------------------------------------------------
revoke select on public.insumo from authenticated;

do $$
begin
  execute (
    select format('grant select (%s) on public.insumo to authenticated',
                  string_agg(quote_ident(column_name), ', ' order by ordinal_position))
    from information_schema.columns
    where table_schema = 'public' and table_name = 'insumo' and column_name <> 'costo_unitario'
  );
end;
$$;

create or replace function public.costos_insumos()
returns table (insumo_id bigint, costo_unitario numeric)
language sql
stable
security definer
set search_path = public
as $$
  select i.id::bigint, i.costo_unitario::numeric
  from insumo i
  where (select public.es_admin());
$$;

revoke all on function public.costos_insumos() from public, anon;
grant execute on function public.costos_insumos() to authenticated;


-- ---------------------------------------------------------------------
-- 2. Movimientos de inventario: solo admin
-- ---------------------------------------------------------------------
drop policy leer on public.movimiento_inventario;
create policy leer on public.movimiento_inventario for select to authenticated
  using ((select public.es_admin()));


-- ---------------------------------------------------------------------
-- 3. Compras: iguales que antes, pero mandar un costo es solo de admin.
--    registrar_compra la usa la web anterior; registrar_entrada, la nueva.
-- ---------------------------------------------------------------------
create or replace function public.registrar_compra(
  p_insumo_id      bigint,
  p_cantidad       numeric,
  p_costo_unitario numeric default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Necesitas iniciar sesión';
  end if;
  if p_costo_unitario is not null and not public.es_admin() then
    raise exception 'Solo un administrador puede cambiar el costo';
  end if;
  if p_cantidad is null or p_cantidad <= 0 then
    raise exception 'La cantidad debe ser mayor que cero';
  end if;

  update insumo
  set stock_actual   = stock_actual + p_cantidad,
      costo_unitario = coalesce(p_costo_unitario, costo_unitario)
  where id = p_insumo_id;

  if not found then
    raise exception 'El insumo % no existe', p_insumo_id;
  end if;

  insert into movimiento_inventario (insumo_id, tipo, cantidad, nota)
  values (p_insumo_id, 'entrada', p_cantidad, 'Compra');
end;
$$;

create or replace function public.registrar_entrada(
  p_insumo_id      bigint,
  p_cantidad       numeric,
  p_costo_unitario numeric default null,
  p_nota           text    default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Necesitas iniciar sesión';
  end if;
  if p_costo_unitario is not null and not public.es_admin() then
    raise exception 'Solo un administrador puede cambiar el costo';
  end if;
  if p_cantidad is null or p_cantidad <= 0 then
    raise exception 'La cantidad debe ser mayor que cero';
  end if;
  if p_costo_unitario < 0 then
    raise exception 'El costo no puede ser negativo';
  end if;
  if char_length(trim(p_nota)) > 120 then
    raise exception 'La nota no puede pasar de 120 letras';
  end if;

  update insumo
  set stock_actual   = stock_actual + p_cantidad,
      costo_unitario = coalesce(p_costo_unitario, costo_unitario)
  where id = p_insumo_id;

  if not found then
    raise exception 'El insumo % no existe', p_insumo_id;
  end if;

  insert into movimiento_inventario (insumo_id, tipo, cantidad, nota)
  values (p_insumo_id, 'entrada', p_cantidad, 'Compra' || coalesce(': ' || nullif(trim(p_nota), ''), ''));
end;
$$;


-- ---------------------------------------------------------------------
-- 4. Reportes: iguales que antes, pero solo dan datos al admin.
--    reporte_ventas_por_dia pasa a "security definer" porque necesita
--    leer el costo, que ya no se puede leer directamente.
-- ---------------------------------------------------------------------
create or replace function public.reporte_ventas_por_dia(
  p_desde date,
  p_hasta date,
  p_tz    text default 'America/Mexico_City'
)
returns table (dia date, total numeric, num_ventas bigint, costo numeric, ganancia numeric)
language sql
stable
security definer
set search_path = public
as $$
  with costo_producto as (
    select pi.producto_id, sum(pi.cantidad_usada * coalesce(i.costo_unitario, 0)) as costo
    from producto_insumo pi
    join insumo i on i.id = pi.insumo_id
    group by pi.producto_id
  ),
  ventas as (
    select v.id, (v.fecha at time zone p_tz)::date as dia, v.total
    from venta v
    where not v.cancelada
      and (select public.es_admin())
      and (v.fecha at time zone p_tz)::date between p_desde and p_hasta
  ),
  costos as (
    select ve.dia, sum(dv.cantidad * coalesce(cp.costo, 0)) as costo
    from ventas ve
    join detalle_venta dv on dv.venta_id = ve.id
    left join costo_producto cp on cp.producto_id = dv.producto_id
    group by ve.dia
  )
  select ve.dia,
         sum(ve.total)::numeric                                   as total,
         count(*)                                                 as num_ventas,
         coalesce(max(c.costo), 0)::numeric                       as costo,
         (sum(ve.total) - coalesce(max(c.costo), 0))::numeric     as ganancia
  from ventas ve
  left join costos c on c.dia = ve.dia
  group by ve.dia
  order by ve.dia desc;
$$;

create or replace function public.reporte_productos(
  p_desde date,
  p_hasta date,
  p_tz    text default 'America/Mexico_City'
)
returns table (producto_id bigint, nombre text, cantidad bigint, importe numeric)
language sql
stable
security invoker
set search_path = public
as $$
  select dv.producto_id::bigint,
         coalesce(p.nombre, 'Producto eliminado')::text,
         sum(dv.cantidad)::bigint,
         sum(dv.subtotal)::numeric
  from venta v
  join detalle_venta dv on dv.venta_id = v.id
  left join producto p on p.id = dv.producto_id
  where not v.cancelada
    and (select public.es_admin())
    and (v.fecha at time zone p_tz)::date between p_desde and p_hasta
  group by dv.producto_id, p.nombre
  order by 3 desc;
$$;

create or replace function public.reporte_metodos_pago(
  p_desde date,
  p_hasta date,
  p_tz    text default 'America/Mexico_City'
)
returns table (metodo_pago text, num_ventas bigint, total numeric)
language sql
stable
security invoker
set search_path = public
as $$
  select v.metodo_pago::text, count(*), sum(v.total)::numeric
  from venta v
  where not v.cancelada
    and (select public.es_admin())
    and (v.fecha at time zone p_tz)::date between p_desde and p_hasta
  group by v.metodo_pago
  order by 3 desc;
$$;

create or replace function public.reporte_categorias(
  p_desde date,
  p_hasta date,
  p_tz    text default 'America/Mexico_City'
)
returns table (categoria_id bigint, nombre text, cantidad bigint, importe numeric)
language sql
stable
security invoker
set search_path = public
as $$
  select c.id::bigint, c.nombre::text, sum(dv.cantidad)::bigint, sum(dv.subtotal)::numeric
  from venta v
  join detalle_venta dv on dv.venta_id = v.id
  join producto p on p.id = dv.producto_id
  join categoria c on c.id = p.categoria_id
  where not v.cancelada
    and (select public.es_admin())
    and (v.fecha at time zone p_tz)::date between p_desde and p_hasta
  group by c.id, c.nombre
  order by 4 desc;
$$;


-- Avisar a la API de Supabase que hay una función nueva
notify pgrst, 'reload schema';

commit;
