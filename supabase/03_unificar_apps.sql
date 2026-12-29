-- =====================================================================
-- Tacos el Roger · Migración 03 (funciones de la app de Expo)
-- ---------------------------------------------------------------------
-- Solo AGREGA 5 columnas opcionales, 1 índice y 5 funciones nuevas. No borra ni
-- modifica datos, y NO toca ninguna función existente: registrar_venta,
-- cancelar_venta y registrar_compra quedan idénticas, así que la web
-- que ya está publicada sigue cobrando igual.
--
-- Requisitos: haber corrido 01_mejoras.sql y 02_seguridad.sql.
-- Orden:      primero este archivo, después publicar la web nueva.
-- Cómo:       Supabase → SQL Editor → pega todo el archivo → Run.
--             Mejor con el negocio cerrado.
-- Revertir:   03_revertir.sql
--
-- Va en una sola transacción: si algo falla, no se aplica nada.
-- Se puede correr más de una vez sin problema.
-- =====================================================================

begin;

-- Si una venta en curso tiene ocupada la tabla, mejor fallar a los 5
-- segundos (y volver a intentar) que dejar las cajas esperando.
set local lock_timeout = '5s';


-- ---------------------------------------------------------------------
-- 0. Comprobar que ya están las migraciones 01 y 02
-- ---------------------------------------------------------------------
do $$
begin
  if to_regprocedure('public.registrar_venta(bigint, text, jsonb)') is null
     or to_regprocedure('public.es_admin()') is null then
    raise exception 'Falta correr 01_mejoras.sql';
  end if;
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'venta' and policyname = 'leer'
  ) then
    raise exception 'Falta correr 02_seguridad.sql';
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 1. Datos nuevos de la venta
--    Todos aceptan vacío (null): así quedan las ventas anteriores y las
--    que siga registrando la web actual.
--    El cambio no se guarda: es efectivo_recibido - total.
-- ---------------------------------------------------------------------
alter table public.venta add column if not exists servicio text
  constraint venta_servicio_check check (servicio in ('mesa', 'llevar'));
alter table public.venta add column if not exists mesa integer
  constraint venta_mesa_check check (mesa > 0);
alter table public.venta add column if not exists nota text
  constraint venta_nota_check check (char_length(nota) <= 140);
alter table public.venta add column if not exists efectivo_recibido numeric(10,2)
  constraint venta_efectivo_check check (efectivo_recibido >= 0);

-- Identificador que la web genera para cada pedido. El índice único impide
-- que existan dos ventas del mismo pedido (los vacíos no chocan entre sí).
alter table public.venta add column if not exists pedido_id uuid;
create unique index if not exists venta_pedido_id_idx on public.venta (pedido_id);


-- ---------------------------------------------------------------------
-- 2. cobrar_venta: la usará la web nueva
--    Llama a registrar_venta (misma venta, mismo detalle, mismo
--    descuento de inventario) y le agrega servicio, mesa, nota y
--    efectivo. Todo es una sola transacción: si un dato es inválido, no
--    se guarda la venta ni se descuenta nada.
--
--    Sin duplicados: si se corta la conexión, la web vuelve a mandar el
--    mismo p_pedido_id. Si ese pedido ya tiene venta, regresa esa misma
--    venta sin registrar otra ni descontar inventario.
--
--    Regresa: {"venta_id", "total", "efectivo_recibido", "repetida"}
--    (repetida = true cuando la venta ya existía).
-- ---------------------------------------------------------------------
create or replace function public.cobrar_venta(
  p_empleado_id       bigint,
  p_metodo_pago       text,
  p_items             jsonb,
  p_servicio          text,
  p_pedido_id         uuid,
  p_mesa              integer default null,
  p_nota              text    default null,
  p_efectivo_recibido numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_venta_id bigint;
  v_venta    venta%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Necesitas iniciar sesión';
  end if;
  if p_pedido_id is null then
    raise exception 'Falta el identificador del pedido';
  end if;

  -- Si el mismo pedido llega dos veces al mismo tiempo, el segundo espera
  -- aquí a que termine el primero. Este bloqueo es solo de ese pedido.
  perform pg_advisory_xact_lock(hashtextextended(p_pedido_id::text, 0));

  select * into v_venta from venta where pedido_id = p_pedido_id;
  if found then
    return jsonb_build_object('venta_id', v_venta.id, 'total', v_venta.total,
                              'efectivo_recibido', v_venta.efectivo_recibido, 'repetida', true);
  end if;

  if p_servicio is null or p_servicio not in ('mesa', 'llevar') then
    raise exception 'Elige si es para mesa o para llevar';
  end if;
  if p_servicio = 'mesa' and coalesce(p_mesa, 0) <= 0 then
    raise exception 'Escribe el número de mesa';
  end if;
  if char_length(trim(p_nota)) > 140 then
    raise exception 'La nota no puede pasar de 140 letras';
  end if;
  if p_efectivo_recibido is not null and p_metodo_pago is distinct from 'efectivo' then
    raise exception 'El efectivo recibido solo aplica en pagos en efectivo';
  end if;

  v_venta_id := public.registrar_venta(p_empleado_id, p_metodo_pago, p_items);

  update venta
  set servicio          = p_servicio,
      mesa              = case when p_servicio = 'mesa' then p_mesa end,
      nota              = nullif(trim(p_nota), ''),
      efectivo_recibido = p_efectivo_recibido,
      pedido_id         = p_pedido_id
  where id = v_venta_id
  returning * into v_venta;

  if p_efectivo_recibido < v_venta.total then
    raise exception 'El efectivo recibido no alcanza para cubrir el total';
  end if;

  return jsonb_build_object('venta_id', v_venta.id, 'total', v_venta.total,
                            'efectivo_recibido', v_venta.efectivo_recibido, 'repetida', false);
end;
$$;


-- ---------------------------------------------------------------------
-- 3. registrar_entrada: igual que registrar_compra, con nota opcional
--    (proveedor, número de factura…). En el historial se ve
--    "Compra: <nota>".
-- ---------------------------------------------------------------------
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


-- ---------------------------------------------------------------------
-- 4. ajustar_inventario (solo admin): corrige el stock con lo que se
--    contó de verdad (conteo físico, merma…). Guarda la diferencia como
--    movimiento, con su motivo, para que el historial cuadre.
--    Regresa la diferencia (+ sobraba, - faltaba, 0 sin cambios).
-- ---------------------------------------------------------------------
create or replace function public.ajustar_inventario(
  p_insumo_id   bigint,
  p_stock_nuevo numeric,
  p_motivo      text
)
returns numeric
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stock      numeric;
  v_nuevo      numeric := round(p_stock_nuevo, 2);
  v_diferencia numeric;
begin
  if not public.es_admin() then
    raise exception 'Solo un administrador puede ajustar el inventario';
  end if;
  if v_nuevo is null or v_nuevo < 0 then
    raise exception 'La cantidad contada debe ser cero o mayor';
  end if;
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Escribe el motivo del ajuste';
  end if;
  if char_length(trim(p_motivo)) > 120 then
    raise exception 'El motivo no puede pasar de 120 letras';
  end if;

  -- "for update": si entra una venta al mismo tiempo, espera su turno
  select stock_actual into v_stock from insumo where id = p_insumo_id for update;
  if not found then
    raise exception 'El insumo % no existe', p_insumo_id;
  end if;

  v_diferencia := v_nuevo - v_stock;
  if v_diferencia = 0 then
    return 0;
  end if;

  update insumo set stock_actual = v_nuevo where id = p_insumo_id;

  insert into movimiento_inventario (insumo_id, tipo, cantidad, nota)
  values (
    p_insumo_id,
    case when v_diferencia > 0 then 'entrada' else 'salida' end,
    abs(v_diferencia),
    'Ajuste: ' || trim(p_motivo)
  );

  return v_diferencia;
end;
$$;


-- ---------------------------------------------------------------------
-- 5. Reportes por método de pago y por categoría (solo leen; no cuentan
--    canceladas y usan los mismos días que los demás reportes)
-- ---------------------------------------------------------------------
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

-- Usa la categoría actual de cada producto.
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


-- ---------------------------------------------------------------------
-- 6. Permisos: solo usuarios con sesión
-- ---------------------------------------------------------------------
revoke all on function public.cobrar_venta(bigint, text, jsonb, text, uuid, integer, text, numeric) from public, anon;
revoke all on function public.registrar_entrada(bigint, numeric, numeric, text)               from public, anon;
revoke all on function public.ajustar_inventario(bigint, numeric, text)                       from public, anon;
revoke all on function public.reporte_metodos_pago(date, date, text)                          from public, anon;
revoke all on function public.reporte_categorias(date, date, text)                            from public, anon;

grant execute on function public.cobrar_venta(bigint, text, jsonb, text, uuid, integer, text, numeric) to authenticated;
grant execute on function public.registrar_entrada(bigint, numeric, numeric, text)               to authenticated;
grant execute on function public.ajustar_inventario(bigint, numeric, text)                       to authenticated;
grant execute on function public.reporte_metodos_pago(date, date, text)                          to authenticated;
grant execute on function public.reporte_categorias(date, date, text)                            to authenticated;

-- Avisar a la API de Supabase que hay columnas y funciones nuevas
notify pgrst, 'reload schema';

commit;
