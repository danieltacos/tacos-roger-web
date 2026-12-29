# Tacos el Roger · v4 (web)

Punto de venta para la taquería **Tacos el Roger**: ventas, inventario y reportes,
desde cualquier navegador. Es la reescritura de la app de Flutter, usando **la misma
base de datos de Supabase** (no se pierde nada de lo que ya hay).

- **Frontend:** Next.js 16 + React 19 + TypeScript + Tailwind CSS 4
- **Backend:** Supabase (PostgreSQL, Auth, Storage)
- **Hosting:** Netlify (sitio estático)

## Qué cambió respecto a la versión de Flutter

| | Flutter (v1–v3) | Esta versión |
|---|---|---|
| Código | 1 archivo de ~2,240 líneas | Una carpeta por pantalla |
| Registrar venta | 4+ llamadas sueltas desde el navegador | 1 función SQL en una transacción (`registrar_venta`) |
| Si se cae el internet a media venta | Venta sin detalle o inventario a medias | No se guarda nada; o todo o nada |
| Dos cajas vendiendo a la vez | Una podía pisar el stock de la otra | El stock se resta dentro de la base |
| Cancelar venta | Se borraba | Se marca como cancelada (queda en el historial) y devuelve exactamente lo que se descontó |
| Reportes | Traía todo al navegador (se cortaba en 1,000 filas) | Se calculan en la base, por rango de fechas |
| Seguridad | Sin login; cualquiera con la URL podía leer o borrar | Login + roles (admin / cajero) |
| Borrar con historial | Fallaba | Se desactiva en su lugar |
| Empleados | Solo desde Supabase | Pantalla propia |

## Pantallas

- **Inicio** (todos): accesos rápidos, stock bajo, últimas ventas de hoy y aviso si quedó una cuenta de mesa abierta de otro día. Admin además ve lo vendido hoy, ticket promedio, ganancia y lo más vendido.
- **Ventas** (todos): pedidos para llevar, que se cobran al momento. Catálogo con fotos, filtro por categoría y búsqueda, carrito que sobrevive a una recarga, precio especial por venta, empleado y método de pago.
- **Mesas** (todos): cuentas abiertas en Ventana, Refri, Puerta negra y Puerta blanca, que se ven y editan desde cualquier celular. Agregar, quitar, nota, precio especial, dividir en dos y juntar (en las dos Puertas), cambiar de mesa, "Ver cuenta" para enseñarla antes de pagar, y cobrar. Admin además cancela cuentas y ve el registro de quién quitó qué y cuándo.
- **Historial** (todos): ventas de hoy y ticket imprimible de cada una. Admin además ve todas las fechas, el total del día y las canceladas, y puede cancelar.
- **Insumos** (todos): buscador, los bajos primero, qué productos usan cada insumo y registrar compras con nota. Admin además ve y cambia costos, ajusta el inventario con motivo, ve los movimientos y agrega/edita/desactiva.
- **Reportes** (admin): hoy / 7 días / 30 días / mes / fechas a elegir; vendido, ganancia, número de ventas, ticket promedio; gráfica; mejor día; totales por método de pago y por categoría; por día y productos más vendidos. No cuenta canceladas.
- **Detalle del día** (admin): cada venta con su hora, empleado, productos y método de pago; total por método; cancelar venta.
- **Recetas** (admin): insumos por producto, con costo y margen.
- **Productos** (admin): agrupados por categoría, con su receta en el mismo formulario.
- **Productos, Categorías, Empleados** (admin): alta, edición, activar/desactivar y borrado seguro.
- **Usuarios** (admin): cambiar roles.
- **Acerca de** (todos): qué hace la app, quién la desarrolló y versión publicada.

El **cajero** cobra, lleva las cuentas de las mesas, ve las ventas de hoy y sus tickets, ve insumos y registra compras. No ve totales, costos,
ganancias, reportes, ventas canceladas ni el registro de mesas, y no puede cancelar ventas ni cuentas.

## Estructura

```
supabase/
  01_mejoras.sql      ← funciones y columnas nuevas (no rompe la app vieja)
  02_seguridad.sql    ← login obligatorio y permisos por rol
  03_unificar_apps.sql   ← cobro con cambio, servicio y nota (correr ANTES de publicar la web que lo usa)
  04_permisos_cajero.sql ← el cajero solo lee las ventas de hoy no canceladas
  05_costos_y_reportes.sql ← solo admin ve costos, movimientos y reportes (correr DESPUÉS de publicar la web nueva)
  06_cuentas_abiertas.sql  ← mesas y cuentas abiertas (correr ANTES de publicar la web nueva)
  03_revertir.sql … 06_revertir.sql ← para deshacer cada una
docs/PUBLICAR.md      ← pasos para publicar y para revertir
public/               ← íconos de la app instalada
src/
  app/
    manifest.ts       ← datos para instalarla en el celular
    login/            ← inicio de sesión
    (app)/            ← todo lo que requiere sesión (menú lateral / barra inferior)
      inicio/  ventas/  mesas/  mesas/cuenta/  mesas/ver/  mesas/registro/  historial/  historial/ticket/  reportes/  reportes/dia/  insumos/  recetas/
      productos/  categorias/  empleados/  usuarios/  acerca/
  components/         ← botones, campos, modales, avisos
  lib/                ← cliente de Supabase, sesión, tipos, formatos de fecha y dinero
```

## Puesta en marcha

### 1. Base de datos (una sola vez)

1. Supabase → **SQL Editor** → pega `supabase/01_mejoras.sql` → **Run**.
   Solo agrega cosas; la app de Flutter sigue funcionando.
2. Supabase → **Authentication → Sign In / Providers**: desactiva **"Allow new users to sign up"**
   (así nadie de fuera puede crearse una cuenta).
3. **Authentication → Users → Add user**: crea tu cuenta (correo + contraseña, marca "Auto Confirm").
   La primera cuenta que crees queda como **admin** automáticamente; las siguientes, como cajero
   (lo cambias en la pantalla Usuarios).

### 2. Correr en tu compu

```bash
npm install
cp .env.example .env.local   # y pon tu URL y tu publishable key
npm run dev                  # http://localhost:3000
```

#### Modo demo (sin ventas reales)

```bash
npm run demo                 # muestra la dirección para abrirla en el celular
```

Usa datos inventados que viven en memoria y nunca se conecta a Supabase, así que no necesita
`.env.local`. Sirve para probar todas las pantallas, menos guardar en Usuarios y subir fotos, desde un celular en la misma red Wi-Fi.
Entra con cualquier correo y contraseña (`cajero@demo.mx` entra como cajero). Para probar una falla de
conexión al cobrar en Ventas, escribe `sin internet` en la nota del pedido. En Mesas hay dos botones: "Otro celular agrega" y
"Cortar conexión". El demo solo existe en desarrollo: `npm run build` lo elimina.

### 3. Publicar en Netlify

> **Para pasar a la versión 4.2.0** (SQL 03, 04, 05 y 06) sigue [docs/PUBLICAR.md](docs/PUBLICAR.md): el orden importa.

```bash
npm run build                # genera la carpeta out/
```

Sube la carpeta **`out/`** a Netlify (arrastrar y soltar), igual que antes con `build/web`.
O conecta el repositorio: comando de build `npm run build`, carpeta a publicar `out`, y agrega
las dos variables de `.env.example` en *Site settings → Environment variables*.

### 4. Cerrar la puerta (cuando ya uses solo la versión nueva)

Supabase → SQL Editor → pega `supabase/02_seguridad.sql` → **Run**.

⚠️ Después de esto la app de Flutter deja de funcionar (no tiene login). Quita las políticas
abiertas de la v1: solo usuarios con sesión leen datos, solo admin modifica catálogos, y las
ventas e inventario solo cambian a través de las funciones SQL.

### 5. Instalarla en el celular

Con la web ya publicada (necesita `https`):

- **Android (Chrome):** menú ⋮ → **Agregar a la pantalla principal** → **Instalar**.
- **iPhone (Safari):** Compartir → **Agregar a inicio**.

Se abre a pantalla completa con su ícono. Sigue necesitando internet: no hay modo sin conexión.

## Notas

- Las fechas se agrupan en hora de Guadalajara (`America/Mexico_City`).
- Una cuenta de mesa abierta no es una venta: el inventario se descuenta y entra a reportes al cobrarla, con la fecha de ese día.
- Cada producto de una mesa conserva el precio que tenía al pedirse.
- La ganancia usa el **costo actual** de cada insumo × su receta (igual que antes).
- Las ventas canceladas se ven tachadas en el detalle del día y no cuentan en los reportes.
- Las ventas hechas con la app de Flutter también se pueden cancelar: como no tienen sus
  movimientos ligados, se devuelve el inventario según la receta actual.
