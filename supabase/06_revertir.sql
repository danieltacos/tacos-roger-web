-- =====================================================================
-- Tacos el Roger · Revertir la migración 06
-- ---------------------------------------------------------------------
-- ⚠️  ORDEN: si la web con cuentas ya está publicada, PRIMERO regresa
--     Netlify a la versión anterior y DESPUÉS corre esto.
--     Si también vas a revertir la 03, corre esto antes: las cuentas se
--     cobran con cobrar_venta.
--
--     Orden completo:  05 → Netlify → 06 → 04 → 03
--
-- Si hay cuentas abiertas, se detiene y no cambia nada: cóbralas o
-- cancélalas desde la web nueva antes de regresarla.
--
-- Qué hace: borra las 17 funciones de cuentas.
-- Qué NO hace:
--   - No toca ventas, inventario ni nada de las otras migraciones.
--   - No borra las 5 tablas: guardan el registro de lo que se quitó. No
--     estorban a la web anterior. Para borrarlas, ve el paso 3.
--
-- Se puede correr más de una vez. Si después corres otra vez la 06, el
-- registro sigue ahí.
-- =====================================================================

begin;
set local lock_timeout = '5s';

-- 1. No perder cuentas abiertas. Primero espera a que termine cualquier
--    operación en curso, para que ninguna se abra mientras tanto.
do $$
declare
  v_abiertas text;
begin
  if to_regclass('public.cuenta') is null then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtext('tacos-roger:cuentas'));
  lock table public.cuenta in exclusive mode;
  select string_agg(m.nombre || ' (cuenta ' || c.numero || ')', ', ' order by m.id, c.numero)
  into v_abiertas
  from public.cuenta c join public.mesa m on m.id = c.mesa_id
  where c.estado = 'abierta';
  if v_abiertas is not null then
    raise exception 'Hay cuentas abiertas: %. Cóbralas o cancélalas antes de revertir.', v_abiertas;
  end if;
end;
$$;

-- 2. Funciones
drop function if exists public.cobrar_cuenta(uuid, jsonb, text, numeric, bigint);
drop function if exists public.cancelar_cuenta(uuid, uuid, text);
drop function if exists public.cambiar_mesa(uuid, uuid, integer);
drop function if exists public.juntar_cuentas(uuid, uuid, uuid);
drop function if exists public.pasar_productos(uuid, uuid, uuid, jsonb);
drop function if exists public.quitar_de_cuenta(uuid, uuid, jsonb);
drop function if exists public.cambiar_nota_cuenta(uuid, uuid, text);
drop function if exists public.agregar_a_cuenta(uuid, uuid, jsonb, text);
drop function if exists public.abrir_cuenta(uuid, integer, integer, bigint, jsonb, text);
drop function if exists public.cuenta_poner_nota(uuid, text);
drop function if exists public.cuenta_juntar(uuid, uuid);
drop function if exists public.cuenta_renglones(uuid, jsonb);
drop function if exists public.cuenta_meter(uuid, jsonb);
drop function if exists public.cuenta_resumen(uuid, boolean);
drop function if exists public.cuenta_anotar(uuid, text, text, bigint, integer, numeric);
drop function if exists public.cuenta_exigir_abierta(uuid);
drop function if exists public.cuenta_iniciar(uuid, text, jsonb);

-- 3. OPCIONAL y DEFINITIVO: borra las cuentas y el registro de quién quitó
--    productos. Las ventas ya cobradas no se tocan. Normalmente no hace
--    falta. Para hacerlo, quita los "--" de estas 5 líneas.
-- drop table if exists public.cuenta_registro;
-- drop table if exists public.cuenta_producto;
-- drop table if exists public.cuenta_operacion;
-- drop table if exists public.cuenta;
-- drop table if exists public.mesa;

notify pgrst, 'reload schema';

commit;
