-- =====================================================================
-- Tacos el Roger · Revertir la migración 05
-- ---------------------------------------------------------------------
-- Un cajero vuelve a poder ver costos, movimientos y reportes, y a
-- cambiar el costo al registrar una compra, igual que antes de la 05.
-- No toca datos: las compras y los costos guardados se quedan.
--
-- ⚠️  ORDEN: si vas a regresar a la web anterior, corre esto ANTES de
--     regresar Netlify (esa web lee el costo directamente). Y si también
--     vas a revertir la 03, corre esto primero.
--
-- La web nueva funciona con la 05 o sin ella. Se puede correr más de una vez.
-- =====================================================================

begin;
set local lock_timeout = '5s';

-- 1. Costo de los insumos
revoke select on public.insumo from authenticated; -- quita también los permisos por columna
grant select on public.insumo to authenticated;
drop function if exists public.costos_insumos();

-- 2. Movimientos de inventario
drop policy if exists leer on public.movimiento_inventario;
create policy leer on public.movimiento_inventario for select to authenticated using (true);

-- 3. Compras y reportes, como estaban en 01_mejoras.sql y 03_unificar_apps.sql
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

create or replace function public.reporte_ventas_por_dia(
  p_desde date,
  p_hasta date,
  p_tz    text default 'America/Mexico_City'
)
returns table (dia date, total numeric, num_ventas bigint, costo numeric, ganancia numeric)
language sql
stable
security invoker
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
    and (v.fecha at time zone p_tz)::date between p_desde and p_hasta
  group by c.id, c.nombre
  order by 4 desc;
$$;

notify pgrst, 'reload schema';

commit;
