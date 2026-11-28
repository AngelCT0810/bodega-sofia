# Bodega Sofía

Prototipo académico de un sistema interno de ventas para apoyar la operación de una bodega de un solo local. La interfaz está pensada para el personal: registrar ventas de mostrador, consultar ventas, revisar productos y existencias, administrar clientes y visualizar indicadores.

## Alcance actual

- Panel administrativo con navegación lateral, resumen e indicadores operativos.
- Registro de ventas de mostrador, historial y selección de método de pago.
- Productos, inventario, clientes y analítica básica.
- Base MySQL-compatible TiDB con ventas, detalle de venta, inventario por lotes y movimientos de stock.
- El catálogo de productos inicia vacío; las ventas y existencias de demostración no se presentan como información real de Bodega Sofía.
- No es una tienda virtual: no incluye catálogo público ni carrito para compradores.

La fotografía, el logo y el pin de ubicación fueron proporcionados para contextualizar el proyecto. Antes de incorporar productos, precios, existencias o datos de clientes reales, deben validarse con la bodega.

## Tecnologías

- Next.js App Router, React y TypeScript.
- TiDB Cloud o cualquier base MySQL-compatible, consultada desde el servidor mediante `mysql2`.
- Tailwind CSS y estilos propios.

## Requisitos y ejecución local

Se requiere Node.js 20.9 o posterior, pnpm y una base MySQL-compatible. El archivo `.env.local` contiene la conexión privada a TiDB Cloud y no debe compartirse.

```sh
pnpm install
pnpm dev
```

Con la base configurada, abre `http://localhost:3000`.

## Esquema y catálogo

El esquema actualizado agrega SKU único, marca, proveedor independiente, costo de compra, unidad comercial estandarizada, imagen y lotes con costo y vencimiento. Las ventas descuentan existencias de los lotes con vencimiento más próximo. El POS muestra el descuento, la base imponible y el IGV incluido en los precios de venta.

El formulario usa unidades elegidas de una lista (`und`, `gr`, `kg`, `ml`, `lt`, `gl`, `mt`, entre otras); el sistema determina si admite cantidades fraccionarias a partir de esa unidad. Se retiraron los campos de venta mayorista y conversión de compra que no se usarán.

Los datos de cliente incluyen nombres, apellidos, teléfono, DNI, correo electrónico y dirección. Si se registra un DNI o teléfono en una venta, el cliente se reutiliza para evitar duplicados.

El catálogo de TiDB quedó vacío por solicitud. La instancia contiene las categorías iniciales de minimarket, sin productos, existencias ni lotes. Para una instalación nueva:

```sh
mysql -h host -P 4000 -u usuario -p --ssl-mode=VERIFY_IDENTITY < database/schema.sql
mysql -h host -P 4000 -u usuario -p --ssl-mode=VERIFY_IDENTITY bodega_sofia < database/seed.sql
```

`database/schema.sql` es la definición vigente y completa del esquema. No ejecutes scripts incrementales antiguos encima de esta definición: pueden intentar volver a crear columnas o eliminar campos que ya no existen. En una instancia TiDB existente, conserva los datos y aplica solo cambios preparados para la versión exacta de su esquema. Configura `TIDB_HOST`, `TIDB_PORT`, `TIDB_USER`, `TIDB_PASSWORD`, `TIDB_DATABASE` y `TIDB_ENABLE_SSL=true` en `.env.local`. También se admite `DATABASE_URL` para una conexión MySQL compatible. Mantén todas las credenciales solo en el servidor; el archivo `.env.local` está excluido por `.gitignore` y no debe subirse a GitHub.

El panel y las rutas de escritura requieren una sesión interna. Usa `.env.example` como referencia para crear `.env.local`; en Vercel agrega `ADMIN_USERNAME`, `ADMIN_PASSWORD` y `AUTH_SECRET` como variables privadas del servidor, sin el prefijo `NEXT_PUBLIC_`. Genera `AUTH_SECRET` con `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"` y define credenciales propias. En desarrollo, si omites `ADMIN_USERNAME`, el usuario es `admin`; en producción es obligatorio configurarlo. Después de tres intentos fallidos, el acceso desde esa dirección IP se bloquea por 15 minutos; la tabla `admin_login_attempt` forma parte de `database/schema.sql`. La sesión dura 12 horas y se guarda en una cookie `HttpOnly`, `SameSite=Strict` y `Secure` en producción. `ENABLE_POS_WRITES` permanece en `false` por defecto; actívalo solo después de validar la base y el esquema.

## Despliegue académico

La aplicación Next.js puede desplegarse en Vercel y conectarse a una base MySQL administrada externa. TiDB Cloud Starter es una alternativa MySQL-compatible con cuota gratuita para desarrollo; verifica la cuota vigente, la región y la compatibilidad del esquema antes de elegirla. La base de datos no vive dentro del despliegue de Vercel.

Antes de publicar:

1. Configura `ADMIN_PASSWORD`, `AUTH_SECRET`, `TIDB_HOST`, `TIDB_PORT`, `TIDB_USER`, `TIDB_PASSWORD`, `TIDB_DATABASE` y `TIDB_ENABLE_SSL=true` como variables privadas del servidor en Vercel; también se admite `DATABASE_URL`. Nunca uses el prefijo `NEXT_PUBLIC_`.
2. Para una instancia vacía, carga `database/schema.sql` y `database/seed.sql`. No ejecutes esos archivos sobre una base existente con datos.
3. Mantén `ENABLE_POS_WRITES=false` hasta validar la base de datos y el flujo de ventas en un entorno de prueba.
4. Carga productos y existencias reales desde el administrador, tras validarlos con la propietaria.
5. Revisa los cambios locales antes de publicarlos en GitHub; configura el remoto cuando el repositorio esté listo.

## Alcance acordado

El punto de venta es una herramienta interna para la propietaria y el personal de Bodega Sofía. No tendrá acceso para clientes, catálogo público, carrito ni pedidos web. Aunque el caso adjunto describe inicialmente un portal para clientes, el alcance definido para este proyecto es únicamente la operación interna de ventas, inventario y reportes.

## Estructura principal

- `src/app/page.tsx`: carga inicial del panel.
- `src/app/dashboard.tsx`: interfaz administrativa y operaciones del punto de venta.
- `src/lib/operations.ts`: consultas, datos de demostración y registro transaccional de ventas.
- `src/lib/db.ts`: pool de conexiones TiDB/MySQL compatible del servidor.
- `src/app/api`: rutas de ventas, productos, inventario y clientes.
- `database/schema.sql`: entidades relacionales e índices.
- `database/seed.sql`: sede y categorías iniciales; no carga productos de demostración.
