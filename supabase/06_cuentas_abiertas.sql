-- =====================================================================
-- Tacos el Roger · Migración 06 (cuentas abiertas por mesa)
-- ---------------------------------------------------------------------
-- El cliente pide, la cuenta queda abierta, agrega más cosas y paga al
-- irse. Las cuentas viven aquí, así que se ven desde cualquier celular.
--
-- ⚠️  CUÁNDO: ANTES de publicar la web que usa cuentas.
--     Orden completo:  03 → 04 → 06 → publicar la web nueva → 05
--
-- Una cuenta abierta NO es una venta: no descuenta inventario ni sale en
-- reportes. Eso pasa solo al cobrar, con cobrar_venta (migración 03).
--
-- Solo AGREGA 5 tablas y 17 funciones (9 las usa la web; las otras son
-- internas). No toca tablas, funciones, permisos ni datos existentes: la
-- web que ya está publicada sigue cobrando igual.
--
-- Requisitos: 01, 02 y 03. No depende de la 04 ni de la 05.
-- Cómo:       Supabase → SQL Editor → pega todo el archivo → Run.
--             Mejor con el negocio cerrado.
-- Revertir:   06_revertir.sql
--
-- Va en una sola transacción: si algo falla, no se aplica nada.
-- Se puede correr más de una vez: no borra cuentas.
-- =====================================================================

begin;

-- Si una venta en curso tiene ocupada una tabla, mejor fallar a los 5
-- segundos (y volver a intentar) que dejar las cajas esperando.
set local lock_timeout = '5s';

do $$
begin
  if to_regprocedure('public.es_admin()') is null then
    raise exception 'Falta correr 01_mejoras.sql';
  end if;
  if to_regprocedure('public.cobrar_venta(bigint, text, jsonb, text, uuid, integer, text, numeric)') is null then
    raise exception 'Falta correr 03_unificar_apps.sql';
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 1. Mesas. El id es el número que se guarda en venta.mesa: no lo cambies.
--    max_cuentas: 2 = la mesa se puede dividir.
-- ---------------------------------------------------------------------
create table if not exists public.mesa (
  id          integer primary key check (id > 0),
  nombre      text    not null unique,
  max_cuentas integer not null default 1 check (max_cuentas in (1, 2))
);

insert into public.mesa (id, nombre, max_cuentas) values
  (1, 'Ventana',       1),
  (2, 'Refri',         1),
  (3, 'Puerta negra',  2),
  (4, 'Puerta blanca', 2)
on conflict (id) do nothing;


-- ---------------------------------------------------------------------
-- 2. Cuentas
--    El id lo genera la web y es también el pedido_id de la venta: por
--    eso una cuenta nunca puede cobrarse dos veces.
--    venta_id va sin llave foránea a propósito: con ella, la API podría
--    confundirse al pedir el empleado de una venta (venta → empleado).
-- ---------------------------------------------------------------------
create table if not exists public.cuenta (
  id          uuid primary key,
  mesa_id     integer not null references public.mesa (id),
  numero      integer not null check (numero in (1, 2)),
  estado      text    not null default 'abierta'
              check (estado in ('abierta', 'cobrada', 'vacia', 'cancelada', 'juntada')),
  empleado_id bigint  not null references public.empleado (id),
  nota        text    check (char_length(nota) <= 140),
  abierta_en  timestamptz not null default now(),
  abierta_por uuid    not null,
  cerrada_en  timestamptz,
  cerrada_por uuid,
  venta_id    bigint  unique,
  juntada_con uuid    references public.cuenta (id),
  constraint cuenta_cierre_check  check ((estado = 'abierta') = (cerrada_en is null)),
  constraint cuenta_venta_check   check ((estado = 'cobrada') = (venta_id is not null)),
  constraint cuenta_juntada_check check ((estado = 'juntada') = (juntada_con is not null))
);

-- Aunque dos celulares abran la misma mesa a la vez, solo entra una
create unique index if not exists cuenta_abierta_idx on public.cuenta (mesa_id, numero) where estado = 'abierta';

-- Lo que hay ahora en cada cuenta, con el precio que tenía al pedirse
create table if not exists public.cuenta_producto (
  id           bigint generated always as identity primary key,
  cuenta_id    uuid    not null references public.cuenta (id),
  producto_id  bigint  not null references public.producto (id),
  cantidad     integer not null check (cantidad > 0),
  precio       numeric(10,2) not null check (precio >= 0 and precio <> 'NaN'),
  agregado_en  timestamptz not null default now(),
  agregado_por uuid    not null
);
create index if not exists cuenta_producto_cuenta_idx on public.cuenta_producto (cuenta_id);


-- ---------------------------------------------------------------------
-- 3. Registro: quién hizo qué y cuándo. Solo se agrega, nunca se edita, y
--    solo lo ve el admin. Guarda el nombre del producto y del usuario
--    para que se entienda aunque después cambien.
-- ---------------------------------------------------------------------
create table if not exists public.cuenta_registro (
  id           bigint generated always as identity primary key,
  cuenta_id    uuid not null references public.cuenta (id),
  accion       text not null check (accion in
                 ('abrir', 'agregar', 'quitar', 'pasar', 'juntar', 'cambiar_mesa', 'nota', 'cancelar', 'vacia', 'cobrar')),
  producto_id  bigint,
  producto     text,
  cantidad     integer,
  precio       numeric(10,2),
  detalle      text,
  usuario      uuid not null,
  usuario_nombre text,
  fecha        timestamptz not null default now()
);
create index if not exists cuenta_registro_cuenta_idx on public.cuenta_registro (cuenta_id);

-- Envíos ya aplicados. Si se corta la conexión, la web manda otra vez el
-- mismo identificador y aquí se sabe que no hay que repetirlo.
create table if not exists public.cuenta_operacion (
  id     uuid  primary key,
  accion text  not null,
  datos  jsonb not null,
  fecha  timestamptz not null default now()
);


-- ---------------------------------------------------------------------
-- 4. Permisos de las tablas: se leen, pero nadie escribe directo.
--    Cajero: mesas y cuentas ABIERTAS con sus productos.
--    Admin:  además, las cerradas y el registro.
-- ---------------------------------------------------------------------
alter table public.mesa             enable row level security;
alter table public.cuenta           enable row level security;
alter table public.cuenta_producto  enable row level security;
alter table public.cuenta_registro  enable row level security;
alter table public.cuenta_operacion enable row level security;

revoke all on public.mesa, public.cuenta, public.cuenta_producto, public.cuenta_registro, public.cuenta_operacion
  from public, anon, authenticated;
grant select on public.mesa, public.cuenta, public.cuenta_producto, public.cuenta_registro to authenticated;

drop policy if exists leer on public.mesa;
create policy leer on public.mesa for select to authenticated using (true);

drop policy if exists leer on public.cuenta;
create policy leer on public.cuenta for select to authenticated
  using ((select public.es_admin()) or estado = 'abierta');

drop policy if exists leer on public.cuenta_producto;
create policy leer on public.cuenta_producto for select to authenticated
  using ((select public.es_admin()) or cuenta_id in (select c.id from public.cuenta c where c.estado = 'abierta'));

drop policy if exists leer on public.cuenta_registro;
create policy leer on public.cuenta_registro for select to authenticated
  using ((select public.es_admin()));


-- ---------------------------------------------------------------------
-- 5. Funciones internas (la web no puede llamarlas)
-- ---------------------------------------------------------------------

-- Todas las operaciones de cuentas pasan de una en una. Con 4 mesas la
-- espera es de milisegundos, y así dos celulares nunca se pisan ni se
-- traban entre ellos. No detiene los cobros "para llevar".
-- Regresa true si ese envío ya se había aplicado.
create or replace function public.cuenta_iniciar(p_operacion uuid, p_accion text, p_datos jsonb)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_antes cuenta_operacion%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Necesitas iniciar sesión';
  end if;
  if p_operacion is null then
    raise exception 'Falta el identificador del envío';
  end if;

  perform pg_advisory_xact_lock(hashtext('tacos-roger:cuentas'));

  select * into v_antes from cuenta_operacion where id = p_operacion;
  if found then
    if v_antes.accion <> p_accion or v_antes.datos <> p_datos then
      raise exception 'Ese envío ya se había guardado con otros datos. Revisa la cuenta.' using hint = 'cuenta_cambio';
    end if;
    return true;
  end if;

  insert into cuenta_operacion (id, accion, datos) values (p_operacion, p_accion, p_datos);
  return false;
end;
$$;

-- La cuenta, si sigue abierta; si no, explica qué le pasó.
create or replace function public.cuenta_exigir_abierta(p_cuenta_id uuid)
returns public.cuenta
language plpgsql
security definer
set search_path = public
as $$
declare
  v cuenta%rowtype;
begin
  select * into v from cuenta where id = p_cuenta_id;
  if not found then
    raise exception 'Esa cuenta no existe' using hint = 'cuenta_cerrada';
  end if;
  if v.estado <> 'abierta' then
    raise exception '%', case v.estado
      when 'cobrada'   then 'Esa cuenta ya se cobró (venta #' || v.venta_id || ')'
      when 'cancelada' then 'Esa cuenta ya se canceló'
      when 'juntada'   then 'Esa cuenta ya se juntó con la otra de la mesa'
      else 'Esa cuenta se cerró porque quedó vacía'
    end using hint = 'cuenta_cerrada';
  end if;
  return v;
end;
$$;

create or replace function public.cuenta_anotar(
  p_cuenta_id uuid, p_accion text, p_detalle text default null,
  p_producto_id bigint default null, p_cantidad integer default null, p_precio numeric default null
)
returns void
language sql
security definer
set search_path = public
as $$
  insert into cuenta_registro (cuenta_id, accion, detalle, producto_id, producto, cantidad, precio, usuario, usuario_nombre)
  values (p_cuenta_id, p_accion, p_detalle, p_producto_id,
          (select nombre from producto where id = p_producto_id), p_cantidad, p_precio, auth.uid(),
          (select coalesce(nullif(trim(nombre), ''), email) from perfil where id = auth.uid()));
$$;

-- Cómo queda la cuenta. Es lo que regresan todas las funciones.
create or replace function public.cuenta_resumen(p_cuenta_id uuid, p_repetida boolean)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', c.id, 'mesa_id', c.mesa_id, 'mesa', m.nombre, 'numero', c.numero, 'estado', c.estado,
    'empleado_id', c.empleado_id, 'nota', c.nota, 'abierta_en', c.abierta_en,
    'total', coalesce((select sum(p.cantidad * p.precio) from cuenta_producto p where p.cuenta_id = c.id), 0),
    'repetida', p_repetida)
  from cuenta c join mesa m on m.id = c.mesa_id
  where c.id = p_cuenta_id;
$$;

-- Mete productos. Sin "precio" se usa el del menú en este momento; con
-- "precio" es un precio especial y queda anotado.
create or replace function public.cuenta_meter(p_cuenta_id uuid, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Agrega al menos un producto';
  end if;

  for r in
    select i.producto_id, i.cantidad, round(i.precio, 2) as especial, p.nombre, p.precio as del_menu, p.activo
    from jsonb_to_recordset(p_items) as i(producto_id bigint, cantidad int, precio numeric)
    left join producto p on p.id = i.producto_id
  loop
    if r.nombre is null then
      raise exception 'Hay un producto que ya no existe. Recarga la página.';
    end if;
    if not r.activo then
      raise exception '% ya no está a la venta', r.nombre;
    end if;
    if coalesce(r.cantidad, 0) not between 1 and 999 then
      raise exception 'Revisa la cantidad de %', r.nombre;
    end if;
    -- NaN cuenta como mayor que cualquier número, así que también se rechaza
    if r.especial < 0 or r.especial > 99999 then
      raise exception 'Revisa el precio de %', r.nombre;
    end if;

    insert into cuenta_producto (cuenta_id, producto_id, cantidad, precio, agregado_por)
    values (p_cuenta_id, r.producto_id, r.cantidad, coalesce(r.especial, r.del_menu), auth.uid());

    perform cuenta_anotar(p_cuenta_id, 'agregar',
      case when r.especial <> r.del_menu then 'Precio especial; en el menú: $' || r.del_menu end,
      r.producto_id, r.cantidad, coalesce(r.especial, r.del_menu));
  end loop;
end;
$$;

-- Renglones elegidos en la pantalla ([{"id", "cantidad"}]), si todavía
-- están en la cuenta con esa cantidad. Si no, alguien la cambió.
create or replace function public.cuenta_renglones(p_cuenta_id uuid, p_renglones jsonb)
returns table (id bigint, producto_id bigint, cantidad integer, hay integer, precio numeric)
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_renglones is null or jsonb_typeof(p_renglones) <> 'array' or jsonb_array_length(p_renglones) = 0 then
    raise exception 'Elige al menos un producto';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_renglones) as r(id bigint, cantidad int)
             where r.id is null or coalesce(r.cantidad, 0) <= 0)
     or (select count(*) <> count(distinct r.id) from jsonb_to_recordset(p_renglones) as r(id bigint)) then
    raise exception 'Revisa las cantidades';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_renglones) as r(id bigint, cantidad int)
    left join cuenta_producto p on p.id = r.id and p.cuenta_id = p_cuenta_id
    where p.id is null or p.cantidad < r.cantidad
  ) then
    raise exception 'La cuenta cambió en otro celular. Revísala e intenta de nuevo.' using hint = 'cuenta_cambio';
  end if;

  return query
    select p.id, p.producto_id, r.cantidad, p.cantidad, p.precio
    from jsonb_to_recordset(p_renglones) as r(id bigint, cantidad int)
    join cuenta_producto p on p.id = r.id
    order by p.id;
end;
$$;

-- Pasa todo de una cuenta a otra y cierra la primera.
create or replace function public.cuenta_juntar(p_origen uuid, p_destino uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_origen  cuenta%rowtype;
  v_destino cuenta%rowtype;
begin
  select * into v_origen  from cuenta where id = p_origen;
  select * into v_destino from cuenta where id = p_destino;

  update cuenta_producto set cuenta_id = p_destino where cuenta_id = p_origen;
  -- La venta acepta notas de 140 letras
  update cuenta
  set nota = left(concat_ws(' / ', v_destino.nota, v_origen.nota), 140)
  where id = p_destino and v_origen.nota is not null;
  update cuenta
  set estado = 'juntada', juntada_con = p_destino, cerrada_en = now(), cerrada_por = auth.uid()
  where id = p_origen;

  perform cuenta_anotar(p_origen,  'juntar', 'Se juntó con la cuenta ' || v_destino.numero || coalesce('. Nota: ' || v_origen.nota, ''));
  perform cuenta_anotar(p_destino, 'juntar', 'Recibió los productos de la cuenta ' || v_origen.numero);
end;
$$;

-- Cambia o borra la nota y anota cómo estaba. Si es la misma, no hace nada.
create or replace function public.cuenta_poner_nota(p_cuenta_id uuid, p_nota text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nueva text := nullif(trim(p_nota), '');
  v_antes text;
begin
  if char_length(v_nueva) > 140 then
    raise exception 'La nota no puede pasar de 140 letras';
  end if;
  select nota into v_antes from cuenta where id = p_cuenta_id;
  if v_nueva is not distinct from v_antes then
    return;
  end if;
  update cuenta set nota = v_nueva where id = p_cuenta_id;
  perform cuenta_anotar(p_cuenta_id, 'nota',
    'Antes: ' || coalesce(v_antes, '(sin nota)') || '. Ahora: ' || coalesce(v_nueva, '(sin nota)'));
end;
$$;


-- ---------------------------------------------------------------------
-- 6. Funciones de la web. Todas se pueden reintentar con los mismos datos
--    sin que nada se repita, y regresan cómo quedó la cuenta.
-- ---------------------------------------------------------------------

-- Abrir una cuenta con sus primeros productos.
create or replace function public.abrir_cuenta(
  p_cuenta_id   uuid,
  p_mesa_id     integer,
  p_numero      integer,
  p_empleado_id bigint,
  p_items       jsonb,
  p_nota        text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_mesa mesa%rowtype;
begin
  if cuenta_iniciar(p_cuenta_id, 'abrir', jsonb_build_array(p_mesa_id, p_numero, p_empleado_id, p_items, p_nota)) then
    return cuenta_resumen(p_cuenta_id, true);
  end if;

  select * into v_mesa from mesa where id = p_mesa_id;
  if not found then
    raise exception 'Elige una mesa';
  end if;
  if p_numero is null or p_numero not between 1 and v_mesa.max_cuentas then
    raise exception '% solo lleva % cuenta(s)', v_mesa.nombre, v_mesa.max_cuentas;
  end if;
  if exists (select 1 from cuenta where mesa_id = p_mesa_id and numero = p_numero and estado = 'abierta') then
    raise exception '% ya tiene una cuenta abierta. Entra a la cuenta para agregarle.',
      v_mesa.nombre || case when v_mesa.max_cuentas > 1 then ' (cuenta ' || p_numero || ')' else '' end
      using hint = 'mesa_ocupada';
  end if;
  if not exists (select 1 from empleado where id = p_empleado_id and activo) then
    raise exception 'Selecciona qué empleado atiende';
  end if;
  if char_length(trim(p_nota)) > 140 then
    raise exception 'La nota no puede pasar de 140 letras';
  end if;
  if exists (select 1 from cuenta where id = p_cuenta_id) then
    raise exception 'Ese identificador ya es de otra cuenta';
  end if;

  insert into cuenta (id, mesa_id, numero, empleado_id, nota, abierta_por)
  values (p_cuenta_id, p_mesa_id, p_numero, p_empleado_id, nullif(trim(p_nota), ''), auth.uid());
  perform cuenta_anotar(p_cuenta_id, 'abrir', v_mesa.nombre || ', cuenta ' || p_numero);
  perform cuenta_meter(p_cuenta_id, p_items);
  return cuenta_resumen(p_cuenta_id, false);
end;
$$;

-- Agregar productos. p_nota: null = dejarla como está, '' = borrarla.
create or replace function public.agregar_a_cuenta(
  p_operacion uuid,
  p_cuenta_id uuid,
  p_items     jsonb,
  p_nota      text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if cuenta_iniciar(p_operacion, 'agregar', jsonb_build_array(p_cuenta_id, p_items, p_nota)) then
    return cuenta_resumen(p_cuenta_id, true);
  end if;
  perform cuenta_exigir_abierta(p_cuenta_id);

  perform cuenta_meter(p_cuenta_id, p_items);
  if p_nota is not null then
    perform cuenta_poner_nota(p_cuenta_id, p_nota);
  end if;
  return cuenta_resumen(p_cuenta_id, false);
end;
$$;

-- Cambiar la nota sin agregar productos. Vacía o null = borrarla.
create or replace function public.cambiar_nota_cuenta(p_operacion uuid, p_cuenta_id uuid, p_nota text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if cuenta_iniciar(p_operacion, 'nota', jsonb_build_array(p_cuenta_id, p_nota)) then
    return cuenta_resumen(p_cuenta_id, true);
  end if;
  perform cuenta_exigir_abierta(p_cuenta_id);
  perform cuenta_poner_nota(p_cuenta_id, p_nota);
  return cuenta_resumen(p_cuenta_id, false);
end;
$$;

-- Quitar productos. Queda anotado quién, qué y cuándo. Si ya no queda
-- nada, la cuenta se cierra como "vacia" y su registro se conserva.
create or replace function public.quitar_de_cuenta(p_operacion uuid, p_cuenta_id uuid, p_renglones jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  if cuenta_iniciar(p_operacion, 'quitar', jsonb_build_array(p_cuenta_id, p_renglones)) then
    return cuenta_resumen(p_cuenta_id, true);
  end if;
  perform cuenta_exigir_abierta(p_cuenta_id);

  for r in select * from cuenta_renglones(p_cuenta_id, p_renglones) loop
    if r.cantidad = r.hay then
      delete from cuenta_producto where id = r.id;
    else
      update cuenta_producto set cantidad = cantidad - r.cantidad where id = r.id;
    end if;
    perform cuenta_anotar(p_cuenta_id, 'quitar', null, r.producto_id, r.cantidad, r.precio);
  end loop;

  if not exists (select 1 from cuenta_producto where cuenta_id = p_cuenta_id) then
    update cuenta set estado = 'vacia', cerrada_en = now(), cerrada_por = auth.uid() where id = p_cuenta_id;
    perform cuenta_anotar(p_cuenta_id, 'vacia', 'Se quitaron todos los productos');
  end if;
  return cuenta_resumen(p_cuenta_id, false);
end;
$$;

-- Dividir: pasa productos a la otra cuenta de la misma mesa, con su mismo
-- precio. Si p_destino no existe, abre con ese id la cuenta que falta.
create or replace function public.pasar_productos(p_operacion uuid, p_origen uuid, p_destino uuid, p_renglones jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_origen  cuenta%rowtype;
  v_destino cuenta%rowtype;
  v_mesa    mesa%rowtype;
  v_nueva   boolean;
  r         record;
begin
  if cuenta_iniciar(p_operacion, 'pasar', jsonb_build_array(p_origen, p_destino, p_renglones)) then
    return cuenta_resumen(p_origen, true);
  end if;
  v_origen := cuenta_exigir_abierta(p_origen);
  if p_destino is null or p_destino = p_origen then
    raise exception 'Elige la otra cuenta de la mesa';
  end if;
  select * into v_mesa from mesa where id = v_origen.mesa_id;

  v_nueva := not exists (select 1 from cuenta where id = p_destino);
  if v_nueva then
    if v_mesa.max_cuentas < 2 then
      raise exception '% no se puede dividir', v_mesa.nombre;
    end if;
    if exists (select 1 from cuenta where mesa_id = v_mesa.id and numero = 3 - v_origen.numero and estado = 'abierta') then
      raise exception '% ya tiene sus 2 cuentas abiertas', v_mesa.nombre using hint = 'mesa_ocupada';
    end if;
    insert into cuenta (id, mesa_id, numero, empleado_id, abierta_por)
    values (p_destino, v_mesa.id, 3 - v_origen.numero, v_origen.empleado_id, auth.uid());
    perform cuenta_anotar(p_destino, 'abrir', v_mesa.nombre || ', al dividir la cuenta ' || v_origen.numero);
  end if;
  v_destino := cuenta_exigir_abierta(p_destino);
  if v_destino.mesa_id <> v_origen.mesa_id then
    raise exception 'Solo se pueden pasar productos entre cuentas de la misma mesa' using hint = 'cuenta_cambio';
  end if;

  for r in select * from cuenta_renglones(p_origen, p_renglones) loop
    if r.cantidad = r.hay then
      update cuenta_producto set cuenta_id = p_destino where id = r.id;
    else
      insert into cuenta_producto (cuenta_id, producto_id, cantidad, precio, agregado_en, agregado_por)
      select p_destino, p.producto_id, r.cantidad, p.precio, p.agregado_en, p.agregado_por
      from cuenta_producto p where p.id = r.id;
      update cuenta_producto set cantidad = cantidad - r.cantidad where id = r.id;
    end if;
    perform cuenta_anotar(p_origen,  'pasar', 'A la cuenta ' || v_destino.numero, r.producto_id, r.cantidad, r.precio);
    perform cuenta_anotar(p_destino, 'pasar', 'De la cuenta ' || v_origen.numero, r.producto_id, r.cantidad, r.precio);
  end loop;

  if not exists (select 1 from cuenta_producto where cuenta_id = p_origen) then
    if v_nueva then
      raise exception 'Deja al menos un producto en esta cuenta';
    end if;
    perform cuenta_juntar(p_origen, p_destino); -- pasó todo: es lo mismo que juntarlas
  end if;
  return cuenta_resumen(p_origen, false);
end;
$$;

-- Juntar las dos cuentas de una mesa. Regresa la que queda (p_destino).
create or replace function public.juntar_cuentas(p_operacion uuid, p_origen uuid, p_destino uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if cuenta_iniciar(p_operacion, 'juntar', jsonb_build_array(p_origen, p_destino)) then
    return cuenta_resumen(p_destino, true);
  end if;
  if p_origen = p_destino then
    raise exception 'Elige la otra cuenta de la mesa';
  end if;
  if (cuenta_exigir_abierta(p_origen)).mesa_id <> (cuenta_exigir_abierta(p_destino)).mesa_id then
    raise exception 'Solo se pueden juntar cuentas de la misma mesa' using hint = 'cuenta_cambio';
  end if;
  perform cuenta_juntar(p_origen, p_destino);
  return cuenta_resumen(p_destino, false);
end;
$$;

-- Cambiar la cuenta de mesa. Si allá no hay lugar, avisa y no la mueve.
create or replace function public.cambiar_mesa(p_operacion uuid, p_cuenta_id uuid, p_mesa_id integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cuenta cuenta%rowtype;
  v_antes  text;
  v_mesa   mesa%rowtype;
  v_numero integer;
begin
  if cuenta_iniciar(p_operacion, 'cambiar_mesa', jsonb_build_array(p_cuenta_id, p_mesa_id)) then
    return cuenta_resumen(p_cuenta_id, true);
  end if;
  v_cuenta := cuenta_exigir_abierta(p_cuenta_id);
  select nombre into v_antes from mesa where id = v_cuenta.mesa_id;
  select * into v_mesa from mesa where id = p_mesa_id;
  if not found then
    raise exception 'Elige una mesa';
  end if;
  if p_mesa_id = v_cuenta.mesa_id then
    raise exception 'La cuenta ya está en %', v_mesa.nombre;
  end if;

  select min(n) into v_numero
  from generate_series(1, v_mesa.max_cuentas) n
  where not exists (select 1 from cuenta where mesa_id = p_mesa_id and numero = n and estado = 'abierta');
  if v_numero is null then
    raise exception '% está ocupada. La cuenta sigue en %.', v_mesa.nombre, v_antes using hint = 'mesa_ocupada';
  end if;

  update cuenta set mesa_id = p_mesa_id, numero = v_numero where id = p_cuenta_id;
  perform cuenta_anotar(p_cuenta_id, 'cambiar_mesa', 'De ' || v_antes || ' a ' || v_mesa.nombre);
  return cuenta_resumen(p_cuenta_id, false);
end;
$$;

-- Cancelar la cuenta completa (solo admin). No hay venta que cancelar ni
-- inventario que devolver. Conserva los productos que tenía.
create or replace function public.cancelar_cuenta(p_operacion uuid, p_cuenta_id uuid, p_motivo text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.es_admin() then
    raise exception 'Solo un administrador puede cancelar una cuenta';
  end if;
  if cuenta_iniciar(p_operacion, 'cancelar', jsonb_build_array(p_cuenta_id, p_motivo)) then
    return cuenta_resumen(p_cuenta_id, true);
  end if;
  perform cuenta_exigir_abierta(p_cuenta_id);
  if char_length(trim(p_motivo)) > 140 then
    raise exception 'El motivo no puede pasar de 140 letras';
  end if;

  update cuenta set estado = 'cancelada', cerrada_en = now(), cerrada_por = auth.uid() where id = p_cuenta_id;
  perform cuenta_anotar(p_cuenta_id, 'cancelar', nullif(trim(p_motivo), ''));
  return cuenta_resumen(p_cuenta_id, false);
end;
$$;

-- Cobrar. Registra la venta con cobrar_venta y cierra la cuenta en la
-- misma transacción: o pasan las dos cosas o ninguna.
--
-- p_productos es lo que se ve en la pantalla de quien cobra:
--   [{"producto_id": 1, "cantidad": 2, "precio": 25}, ...]
-- Si no coincide producto por producto con la cuenta (aunque sume lo
-- mismo), avisa y no cobra.
--
-- Si la cuenta ya se cobró, regresa esa misma venta con repetida = true.
create or replace function public.cobrar_cuenta(
  p_cuenta_id         uuid,
  p_productos         jsonb,
  p_metodo_pago       text,
  p_efectivo_recibido numeric default null,
  p_empleado_id       bigint  default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cuenta cuenta%rowtype;
  v_items  jsonb;
  v_venta  jsonb;
begin
  if auth.uid() is null then
    raise exception 'Necesitas iniciar sesión';
  end if;
  perform pg_advisory_xact_lock(hashtext('tacos-roger:cuentas'));

  select * into v_cuenta from cuenta where id = p_cuenta_id;
  if found and v_cuenta.estado = 'cobrada' then
    return (select jsonb_build_object('venta_id', v.id, 'total', v.total,
                                      'efectivo_recibido', v.efectivo_recibido, 'repetida', true)
            from venta v where v.id = v_cuenta.venta_id);
  end if;
  v_cuenta := cuenta_exigir_abierta(p_cuenta_id);

  if p_productos is null or jsonb_typeof(p_productos) <> 'array' then
    raise exception 'Faltan los productos de la cuenta';
  end if;
  if exists (
    select 1
    from (select x.producto_id, x.precio, sum(x.cantidad) as cantidad
          from jsonb_to_recordset(p_productos) as x(producto_id bigint, cantidad int, precio numeric)
          group by x.producto_id, x.precio) as pantalla
    full join (select p.producto_id, p.precio, sum(p.cantidad) as cantidad
               from cuenta_producto p where p.cuenta_id = p_cuenta_id
               group by p.producto_id, p.precio) as real
      on real.producto_id = pantalla.producto_id and real.precio = pantalla.precio
    where real.cantidad is distinct from pantalla.cantidad
  ) then
    raise exception 'La cuenta cambió en otro celular. Revísala antes de cobrar.' using hint = 'cuenta_cambio';
  end if;

  select jsonb_agg(jsonb_build_object('producto_id', t.producto_id, 'cantidad', t.cantidad, 'precio', t.precio) order by t.primero)
  into v_items
  from (select producto_id, precio, sum(cantidad) as cantidad, min(id) as primero
        from cuenta_producto where cuenta_id = p_cuenta_id group by producto_id, precio) t;

  v_venta := public.cobrar_venta(
    coalesce(p_empleado_id, v_cuenta.empleado_id), p_metodo_pago, v_items, 'mesa',
    p_cuenta_id, v_cuenta.mesa_id, v_cuenta.nota, p_efectivo_recibido);

  -- La cuenta sigue abierta, así que esa venta no puede ser la suya
  if (v_venta ->> 'repetida')::boolean then
    raise exception 'Ya existe otra venta (#%) con el identificador de esta cuenta. Avisa al administrador.', v_venta ->> 'venta_id';
  end if;

  update cuenta
  set estado = 'cobrada', venta_id = (v_venta ->> 'venta_id')::bigint, cerrada_en = now(), cerrada_por = auth.uid()
  where id = p_cuenta_id;
  perform cuenta_anotar(p_cuenta_id, 'cobrar', 'Venta #' || (v_venta ->> 'venta_id'));
  return v_venta;
end;
$$;


-- ---------------------------------------------------------------------
-- 7. Permisos de las funciones
-- ---------------------------------------------------------------------
revoke all on function public.cuenta_iniciar(uuid, text, jsonb)                             from public, anon, authenticated;
revoke all on function public.cuenta_exigir_abierta(uuid)                                   from public, anon, authenticated;
revoke all on function public.cuenta_anotar(uuid, text, text, bigint, integer, numeric)     from public, anon, authenticated;
revoke all on function public.cuenta_resumen(uuid, boolean)                                 from public, anon, authenticated;
revoke all on function public.cuenta_meter(uuid, jsonb)                                     from public, anon, authenticated;
revoke all on function public.cuenta_renglones(uuid, jsonb)                                 from public, anon, authenticated;
revoke all on function public.cuenta_juntar(uuid, uuid)                                     from public, anon, authenticated;
revoke all on function public.cuenta_poner_nota(uuid, text)                                 from public, anon, authenticated;

revoke all on function public.abrir_cuenta(uuid, integer, integer, bigint, jsonb, text)     from public, anon;
revoke all on function public.agregar_a_cuenta(uuid, uuid, jsonb, text)                     from public, anon;
revoke all on function public.quitar_de_cuenta(uuid, uuid, jsonb)                           from public, anon;
revoke all on function public.cambiar_nota_cuenta(uuid, uuid, text)                         from public, anon;
revoke all on function public.pasar_productos(uuid, uuid, uuid, jsonb)                      from public, anon;
revoke all on function public.juntar_cuentas(uuid, uuid, uuid)                              from public, anon;
revoke all on function public.cambiar_mesa(uuid, uuid, integer)                             from public, anon;
revoke all on function public.cancelar_cuenta(uuid, uuid, text)                             from public, anon;
revoke all on function public.cobrar_cuenta(uuid, jsonb, text, numeric, bigint)             from public, anon;

grant execute on function public.abrir_cuenta(uuid, integer, integer, bigint, jsonb, text)  to authenticated;
grant execute on function public.agregar_a_cuenta(uuid, uuid, jsonb, text)                  to authenticated;
grant execute on function public.quitar_de_cuenta(uuid, uuid, jsonb)                        to authenticated;
grant execute on function public.cambiar_nota_cuenta(uuid, uuid, text)                      to authenticated;
grant execute on function public.pasar_productos(uuid, uuid, uuid, jsonb)                   to authenticated;
grant execute on function public.juntar_cuentas(uuid, uuid, uuid)                           to authenticated;
grant execute on function public.cambiar_mesa(uuid, uuid, integer)                          to authenticated;
grant execute on function public.cancelar_cuenta(uuid, uuid, text)                          to authenticated;
grant execute on function public.cobrar_cuenta(uuid, jsonb, text, numeric, bigint)          to authenticated;

-- Avisar a la API de Supabase que hay tablas y funciones nuevas
notify pgrst, 'reload schema';

commit;
