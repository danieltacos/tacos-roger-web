# Cómo publicar la versión 4.2.0

Sigue los pasos **en este orden** y no pases al siguiente si una comprobación no sale como dice aquí.

| Paso | Qué | Dónde |
|---|---|---|
| 0 | Preparar | Tu compu y Supabase |
| 1 | Respaldo | Supabase |
| 2 | `03_unificar_apps.sql` | Supabase |
| 3 | `04_permisos_cajero.sql` | Supabase |
| 4 | `06_cuentas_abiertas.sql` | Supabase |
| 5 | Publicar la web | Netlify |
| 6 | Ventas de prueba y cancelarlas | La app |
| 7 | `05_costos_y_reportes.sql` | Supabase |

- Hazlo con el **negocio cerrado** y sin cobros a medias en ningún celular.
- Cada SQL se aplica completo o no se aplica. Si marca `lock timeout`, no cambió nada: vuelve a darle Run.
- **Los números no van en orden a propósito:** el 06 va **antes** de publicar, porque la web nueva lo necesita para las
  mesas. El 05 va **al final**: la web anterior lee los costos directamente, y si lo corres antes de publicar, sus pantallas
  Insumos y Recetas dejan de abrir.
- Si algo falla, ve a [Cómo revertir](#cómo-revertir).

Para correr un SQL: abre el archivo en GitHub (rama `unificar-apps`, carpeta `supabase/`), cópialo **completo**,
pégalo en Supabase → **SQL Editor** → **Run**. Debe decir `Success`.

---

## 0. Preparar

1. Supabase → **Authentication → Sign In / Providers**: confirma que **"Allow new users to sign up" esté
   desactivado**. Si está activado, cualquiera puede crearse una cuenta de cajero desde internet.
2. Supabase → **Authentication → Users**: para probar como cajero necesitas una cuenta de cajero. Si no la tienes,
   **Add user** con "Auto Confirm". Debe quedar como *Cajero* en la pantalla Usuarios de la app.
3. En tu compu:

   ```bash
   git fetch origin
   git checkout unificar-apps
   git pull
   npm ci
   ```

4. Netlify → **Deploys**: anota la fecha del que dice **Published**. Es la versión a la que regresarías.

## 1. Respaldo

Copia todas las tablas dentro de la misma base, en un lugar que la app no puede leer:

```sql
begin;
create schema respaldo_antes_03;
revoke all on schema respaldo_antes_03 from public, anon, authenticated;
create table respaldo_antes_03.categoria             as table public.categoria;
create table respaldo_antes_03.producto              as table public.producto;
create table respaldo_antes_03.insumo                as table public.insumo;
create table respaldo_antes_03.producto_insumo       as table public.producto_insumo;
create table respaldo_antes_03.empleado              as table public.empleado;
create table respaldo_antes_03.venta                 as table public.venta;
create table respaldo_antes_03.detalle_venta         as table public.detalle_venta;
create table respaldo_antes_03.movimiento_inventario as table public.movimiento_inventario;
create table respaldo_antes_03.perfil                as table public.perfil;
commit;
```

**Comprueba** que `original` y `copia` sean iguales en los 9 renglones:

```sql
select 'categoria' as tabla, (select count(*) from public.categoria) as original, (select count(*) from respaldo_antes_03.categoria) as copia
union all select 'producto', (select count(*) from public.producto), (select count(*) from respaldo_antes_03.producto)
union all select 'insumo', (select count(*) from public.insumo), (select count(*) from respaldo_antes_03.insumo)
union all select 'producto_insumo', (select count(*) from public.producto_insumo), (select count(*) from respaldo_antes_03.producto_insumo)
union all select 'empleado', (select count(*) from public.empleado), (select count(*) from respaldo_antes_03.empleado)
union all select 'venta', (select count(*) from public.venta), (select count(*) from respaldo_antes_03.venta)
union all select 'detalle_venta', (select count(*) from public.detalle_venta), (select count(*) from respaldo_antes_03.detalle_venta)
union all select 'movimiento_inventario', (select count(*) from public.movimiento_inventario), (select count(*) from respaldo_antes_03.movimiento_inventario)
union all select 'perfil', (select count(*) from public.perfil), (select count(*) from respaldo_antes_03.perfil);
```

Esa copia protege de un error en estos pasos, pero vive en la misma base. Ten también una **fuera de Supabase**:

- **Plan Pro o mayor:** revisa en **Database → Backups** que haya uno de hoy o de ayer.
- **Plan gratis:** no incluye respaldos. En **Table Editor**, abre cada tabla y expórtala como CSV. Si tienes Docker,
  es más completo [`supabase db dump`](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).

Los archivos del respaldo tienen datos del negocio y correos: **no los subas a GitHub**, el repositorio es público.
Las fotos de los productos no entran en el respaldo, pero estos pasos no las tocan.

## 2. SQL 03

Corre `supabase/03_unificar_apps.sql`. Solo agrega columnas vacías y funciones nuevas.

**Comprueba** que salga `5` y `5`:

```sql
select
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in
    ('cobrar_venta', 'registrar_entrada', 'ajustar_inventario', 'reporte_metodos_pago', 'reporte_categorias')) as funciones,
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'venta' and column_name in
    ('servicio', 'mesa', 'nota', 'efectivo_recibido', 'pedido_id')) as columnas;
```

Abre también la web actual: Ventas debe cargar los productos como siempre.

## 3. SQL 04

Corre `supabase/04_permisos_cajero.sql`. El cajero solo podrá leer las ventas de hoy no canceladas.

**Comprueba** que salgan 2 renglones con `limitada = true`:

```sql
select tablename, policyname, qual <> 'true' as limitada
from pg_policies
where schemaname = 'public' and tablename in ('venta', 'detalle_venta')
order by tablename;
```

Con la **web actual** (todavía la anterior), como admin: cobra un producto barato, búscalo en Reportes → el día de hoy
y cancélalo. Si las dos cosas funcionan, sigue.

## 4. SQL 06

Corre `supabase/06_cuentas_abiertas.sql`. Agrega las mesas y sus cuentas; no toca nada de lo que ya existe.

**Comprueba** que salga `9`, `true` y `Ventana, Refri, Puerta negra, Puerta blanca`:

```sql
select
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in
    ('abrir_cuenta', 'agregar_a_cuenta', 'quitar_de_cuenta', 'cambiar_nota_cuenta', 'pasar_productos',
     'juntar_cuentas', 'cambiar_mesa', 'cancelar_cuenta', 'cobrar_cuenta')) as funciones,
  (select count(*) = 5 and bool_and(relrowsecurity) from pg_class where relnamespace = 'public'::regnamespace
    and relname in ('mesa', 'cuenta', 'cuenta_producto', 'cuenta_registro', 'cuenta_operacion')) as tablas_protegidas,
  (select string_agg(nombre, ', ' order by id) from public.mesa) as mesas;
```

Abre otra vez Ventas en la web actual: debe cargar como siempre.

## 5. Publicar en Netlify

1. Revisa que en la carpeta del proyecto exista `.env.local` con tu URL y tu clave **publishable**
   (`sb_publishable_…`). Nunca pongas la `secret` ni la `service_role`: todo lo que está en la web lo puede leer cualquiera.
2. Genera la web. Debe terminar sin errores:

   ```bash
   npm run build
   ```

3. Netlify → tu sitio → **Deploys** → arrastra ahí la carpeta **`out/`** completa (la carpeta, no lo que tiene dentro).
   Al terminar de subir queda publicada; el nuevo deploy dice **Published**.

**Comprueba**

- Cierra y vuelve a abrir la web en **todos** los celulares.
- **Más → Acerca de** dice **Versión 4.2.0**. Si no, sigues viendo la anterior: recarga.
- No aparece la franja amarilla de "MODO DEMO".
- Inicio, Ventas, Mesas, Historial, Reportes e Insumos abren sin avisos rojos. En Mesas, las 4 dicen **Libre**.

Cuando termines el paso 7, une `unificar-apps` a `main` en GitHub para que quede igual que lo publicado. Eso no publica nada.

<details>
<summary>Si algún día conectas Netlify con GitHub</summary>

Agrega en Netlify las dos variables de `.env.example`, con `npm run build` como comando y `out` como carpeta. Desde
entonces, cada cambio en `main` se publica solo. Los commits de esta rama dicen `[skip netlify]`: si ese texto queda en
el último commit de `main`, Netlify no publica y hay que usar **Trigger deploy**.

</details>

## 6. Ventas de prueba y cancelarlas

Como **admin**. Usa un producto que tenga receta y, antes de empezar, anota en Insumos el stock de un insumo que use.

**A. Una para llevar**

1. En Ventas, agrega el producto y cóbralo en efectivo con "Paga con" mayor al total.
2. El cambio es correcto y da un folio. En **Ver ticket** dice "Para llevar".

**B. Una mesa dividida**

1. En **Mesas → Puerta negra**, agrega el producto 3 veces y toca **Guardar**.
2. Abre Mesas en **otro celular**: en unos segundos aparece ocupada, con el mismo total.
3. Toca la nota, escribe "prueba" y guárdala.
4. **Dividir**: pasa 1 a la cuenta 2. Arriba se ven las dos cuentas con su total.
5. Todavía no hay venta: en Insumos, el stock solo bajó por la venta A.
6. Entra a la **cuenta 2** y cóbrala. El ticket dice "Puerta negra".
7. Entra a la **cuenta 1**, quita 1 producto y luego **Cancelar cuenta**. Puerta negra vuelve a estar **Libre**.
8. En **Mesas → Registro** se ve lo que se quitó y la cuenta cancelada, con tu nombre y la hora.

**C. Cancelar las dos ventas**

1. En Historial, abre cada uno de los dos tickets y toca **Cancelar venta** → **Sí, cancelar venta**.
2. El stock regresó al número que anotaste, y Reportes → Hoy no cuenta ninguna de las dos.

**Comprueba** en la base. Deben salir tus 2 ventas (`mesa` y `llevar`), con `cancelada = true`,
`con_identificador = true`, `descuadre = 0` y `cuentas_abiertas = 0`:

```sql
select v.id, v.servicio, v.total, v.cancelada, v.pedido_id is not null as con_identificador,
       (select count(*) from (
          select insumo_id from public.movimiento_inventario m where m.venta_id = v.id
          group by insumo_id having sum(case when tipo = 'entrada' then cantidad else -cantidad end) <> 0
        ) x) as descuadre,
       (select count(*) from public.cuenta where estado = 'abierta') as cuentas_abiertas
from public.venta v
order by v.id desc
limit 2;
```

## 7. SQL 05

Solo si los pasos 5 y 6 salieron bien. Corre `supabase/05_costos_y_reportes.sql`.

**Comprueba** que salga `false`, `true`, `true`, `true`:

```sql
select
  has_column_privilege('authenticated', 'public.insumo', 'costo_unitario', 'SELECT') as costo_abierto,
  has_column_privilege('authenticated', 'public.insumo', 'stock_actual', 'SELECT')   as stock_visible,
  to_regprocedure('public.costos_insumos()') is not null                            as funcion_de_costos,
  (select qual ilike '%es_admin%' from pg_policies
   where schemaname = 'public' and tablename = 'movimiento_inventario' and policyname = 'leer') as movimientos_solo_admin;
```

En la app:

- **Admin:** Insumos y Recetas muestran costos; Reportes muestra datos; movimientos abre.
- **Cajero:** puede cobrar para llevar, abrir y cobrar una mesa, ver Historial de hoy y registrar una compra. No ve
  costos, Reportes, movimientos ni el registro de mesas, y no puede cancelar cuentas.
- Cancela como admin las ventas que hayas hecho como cajero. Si registraste una compra de prueba, corrige el stock con
  **Ajustar**, motivo "Prueba".

Listo. Si algún día vuelves a correr 01, 02 o 03, corre después 04 y 05 otra vez. El 06 no hace falta repetirlo.

---

## Cómo revertir

El orden es **05 → Netlify → 06 → 04 → 03**. Ninguna reversión borra ventas, compras ni movimientos.
Empieza en el renglón de hasta dónde llegaste y sigue hacia abajo:

| Orden | Llegaste a… | Haz esto | Comprueba |
|---|---|---|---|
| 1 | Paso 7 | Corre `supabase/05_revertir.sql` | Insumos muestra costos como admin |
| 2 | Paso 5 o 6 | **Primero cobra o cancela todas las cuentas abiertas** en Mesas. Después, Netlify → **Deploys** → el que anotaste → **Publish deploy**. Recarga todos los celulares | Ya no existe "Mesas"; cobra y cancela una venta |
| 3 | Paso 4 | Corre `supabase/06_revertir.sql` | La consulta del paso 4 da `0` funciones |
| 4 | Paso 3 | Corre `supabase/04_revertir.sql` | La consulta del paso 3 da `limitada = false` |
| 5 | Paso 2 | Corre `supabase/03_revertir.sql` | La web sigue cobrando |

- **Detente en cuanto se resuelva.** Si el problema es solo del 05, basta el renglón 1. Si es de la web nueva, bastan el 1
  y el 2: el 03, el 04 y el 06 no estorban a la web anterior.
- **Las cuentas abiertas solo se ven en la web nueva.** Si `06_revertir.sql` dice "Hay cuentas abiertas", no cambió nada:
  vuelve a publicar la web nueva, cóbralas o cancélalas, y repite desde el renglón 2.
- **Nunca corras `06_revertir.sql` ni `03_revertir.sql` con la web nueva publicada o abierta en un celular:** no podría
  cobrar.
- **Antes de regresar Netlify**, revisa que ningún celular diga "Se cortó la conexión" ni "Falta reintentar". Si lo dice,
  reintenta ahí primero: solo la web nueva sabe si eso ya quedó.
- **No copies el respaldo encima de las tablas:** perderías las ventas hechas después. Sirve para consultar o comparar.

## Semanas después

Cuando todo lleve tiempo funcionando y tengas un respaldo fuera de Supabase, puedes borrar la copia del paso 1.
Es **definitivo**:

```sql
drop schema respaldo_antes_03 cascade;
```
