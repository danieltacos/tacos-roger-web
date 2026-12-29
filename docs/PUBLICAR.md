# Cómo publicar la versión 4.1.1

Sigue los pasos **en este orden** y no pases al siguiente si una comprobación no sale como dice aquí.

| Paso | Qué | Dónde |
|---|---|---|
| 0 | Preparar | Tu compu y Supabase |
| 1 | Respaldo | Supabase |
| 2 | `03_unificar_apps.sql` | Supabase |
| 3 | `04_permisos_cajero.sql` | Supabase |
| 4 | Publicar la web | Netlify |
| 5 | Venta de prueba y cancelarla | La app |
| 6 | `05_costos_y_reportes.sql` | Supabase |

- Hazlo con el **negocio cerrado** y sin cobros a medias en ningún celular.
- Cada SQL se aplica completo o no se aplica. Si marca `lock timeout`, no cambió nada: vuelve a darle Run.
- **Por qué el 05 va al final:** la web anterior lee los costos directamente. Si lo corres antes de
  publicar, sus pantallas Insumos y Recetas dejan de abrir.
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

## 4. Publicar en Netlify

Usa la opción que corresponda a tu sitio. Si en **Deploys** dice que está conectado a GitHub, es la B; si siempre has
arrastrado la carpeta, es la A.

**A. Arrastrando la carpeta**

1. Revisa que exista `.env.local` con tu URL y tu clave **publishable** (`sb_publishable_…`). Nunca pongas la `secret`
   ni la `service_role`: todo lo que está en la web lo puede leer cualquiera.
2. Genera la web:

   ```bash
   npm run build
   ```

3. Netlify → **Deploys** → arrastra la carpeta **`out/`** completa.
4. Cuando todo funcione, une `unificar-apps` a `main` en GitHub para que quede igual que lo publicado.

**B. Con GitHub conectado**

1. Une `unificar-apps` a `main` con un pull request y **Create a merge commit**. Eso publica solo.
2. Los commits de esta rama dicen `[skip netlify]` para no publicar por accidente. Si ese texto queda en el último
   commit de `main` (por ejemplo, con *Squash*), Netlify no publica: usa **Trigger deploy** en Deploys.

**Comprueba**

- Cierra y vuelve a abrir la web en **todos** los celulares.
- **Más → Acerca de** dice **Versión 4.1.1**. Si no, sigues viendo la anterior: recarga.
- No aparece la franja amarilla de "MODO DEMO".
- Inicio, Ventas, Historial, Reportes e Insumos abren sin avisos rojos.

## 5. Venta de prueba y cancelarla

Como **admin**, con un producto que tenga receta:

1. En Insumos, anota el stock de un insumo que use ese producto.
2. En Ventas, cóbralo en efectivo con "Paga con" mayor al total. El cambio debe ser correcto y la venta dar un folio.
3. En Insumos, el stock bajó lo que dice la receta.
4. Abre su ticket desde Historial: producto, total, pago y cambio correctos.
5. En ese ticket, **Cancelar venta** → **Sí, cancelar venta**. Debe decir CANCELADA.
6. El stock regresó al número que anotaste, y Reportes → Hoy ya no cuenta esa venta.

**Comprueba** en la base. Debe ser tu venta, con `cancelada = true`, `con_identificador = true` y `descuadre = 0`:

```sql
select v.id, v.total, v.cancelada, v.pedido_id is not null as con_identificador,
       (select count(*) from (
          select insumo_id from public.movimiento_inventario m where m.venta_id = v.id
          group by insumo_id having sum(case when tipo = 'entrada' then cantidad else -cantidad end) <> 0
        ) x) as descuadre
from public.venta v
order by v.id desc
limit 1;
```

## 6. SQL 05

Solo si los pasos 4 y 5 salieron bien. Corre `supabase/05_costos_y_reportes.sql`.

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
- **Cajero:** puede cobrar, ver Historial de hoy y registrar una compra; no ve costos, Reportes ni movimientos.
- Cancela como admin la venta que hayas hecho como cajero. Si registraste una compra de prueba, corrige el stock con
  **Ajustar**, motivo "Prueba".

Listo. Si algún día vuelves a correr 01, 02 o 03, corre después 04 y 05 otra vez.

---

## Cómo revertir

Se deshace **al revés de como se instaló**. Ninguna reversión borra ventas, compras ni movimientos.
Empieza en el renglón de hasta dónde llegaste y sigue hacia abajo:

| Orden | Llegaste a… | Haz esto | Comprueba |
|---|---|---|---|
| 1 | Paso 6 | Corre `supabase/05_revertir.sql` | Insumos muestra costos como admin |
| 2 | Paso 4 o 5 | Netlify → **Deploys** → el que anotaste → **Publish deploy**. Recarga todos los celulares | Ya no existe "Acerca de"; cobra y cancela una venta |
| 3 | Paso 3 | Corre `supabase/04_revertir.sql` | La consulta del paso 3 da `limitada = false` |
| 4 | Paso 2 | Corre `supabase/03_revertir.sql` | La web sigue cobrando |

- **Detente en cuanto se resuelva.** Si el problema es solo del 05, basta el renglón 1. Si es de la web nueva, bastan el 1
  y el 2: el 03 y el 04 no estorban a la web anterior.
- **Nunca corras `03_revertir.sql` con la web nueva publicada o abierta en un celular:** no podría cobrar.
- **Antes de regresar Netlify**, revisa que ningún celular diga "Se cortó la conexión al cobrar". Si lo dice, reintenta
  ahí primero: solo la web nueva sabe si esa venta ya quedó.
- Con GitHub conectado, usa **Stop auto publishing** en Deploys para que otro cambio no publique de nuevo la versión nueva.
- **No copies el respaldo encima de las tablas:** perderías las ventas hechas después. Sirve para consultar o comparar.

## Semanas después

Cuando todo lleve tiempo funcionando y tengas un respaldo fuera de Supabase, puedes borrar la copia del paso 1.
Es **definitivo**:

```sql
drop schema respaldo_antes_03 cascade;
```
