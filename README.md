# Vinoteca HTTP — frontend

Aplicación web de **Vinoteca HTTP**, una tienda online de vinos, hecha con [Angular](https://angular.dev) 22 (componentes *standalone*, rutas con carga bajo demanda), Tailwind CSS 4 y probada con [Vitest](https://vitest.dev/). Consume la API del repositorio `vinotecaHttp-backend` (el backend) y es un proyecto académico de la UTN.

Una sola aplicación sirve a tres públicos: **visitantes y clientes** (la tienda) y **personal** (administradores y empleados, en `/management`). Lo que cada persona ve y puede hacer depende de su rol y de sus permisos.

> Instalación y configuración del backend, base de datos y variables de entorno: `docs/guia-final.md` en el repositorio del backend. Aquí solo está lo propio del frontend.

## Funcionalidades

### Clientes y visitantes

| Área | Qué se puede hacer |
|---|---|
| Catálogo | Home, listado de productos con filtros, búsqueda global, detalle con variantes y disponibilidad («Sin stock») |
| Ofertas | Campañas y promociones vigentes, y el detalle público de cada campaña (`/campaigns/:slug`) |
| Carrito | Carrito **sin iniciar sesión** (se guarda en el navegador) que se fusiona con la cuenta al ingresar |
| Cuenta | Registro con confirmación de correo, inicio de sesión, recuperación de contraseña (solo si el backend la habilita) |
| Compra | Checkout con envío o retiro, dirección con búsqueda asistida y mapa, pedidos con fecha límite de pago |
| Pagos | **Transferencia** (datos de cobro, aviso de transferencia y baja) y **Mercado Pago en Sandbox** (solo si está habilitado en el entorno). No hay pago en efectivo |
| Pedidos | Historial, detalle, cancelación y comprobante en PDF |
| Perfil | Datos personales, direcciones, cambio de contraseña y de correo (con confirmación) |
| Avisos | Campanita y listado de notificaciones del cliente |

### Administradores y empleados (`/management`)

El menú de gestión muestra cada opción según los permisos del usuario, y el backend exige el permiso correspondiente en cada pedido. En la tabla, «Personal» significa que la ruta solo exige rol de administrador o empleado en el frontend: ahí el control por permiso lo hacen el menú y el backend.

| Pantalla | Quién |
|---|---|
| Panel del empleado (estadísticas operativas, sin importes) | `STATS_READ` |
| Panel administrador (estadísticas financieras) | `PROFITABILITY_READ` |
| Productos (con variantes e imágenes), categorías, marcas, proveedores | Personal |
| Stock y movimientos, ingreso de mercadería | Personal |
| Campañas y promociones | Según `CAMPAIGN_*` y `PROMOTION_*` |
| Órdenes | Personal |
| Gestión de pagos (transferencias por revisar, historial) y datos de cobro por transferencia | `PAYMENT_CONFIRM` (editar los datos de cobro: solo administradores) |
| Usuarios (administradores, empleados y clientes) | Solo administradores |

> **Mercado Pago se usa solo en Sandbox.** En el frontend, `mercadoPagoEnabled` está en `true` únicamente en `environment.ts` (desarrollo) y apagado en `environment.production.ts`. El backend también lo trae apagado (`MERCADOPAGO_ENABLED`) y en modo de prueba (`MERCADOPAGO_MODE=test`). El código contempla un modo de producción, que no está habilitado en esta configuración: cobrar dinero real exigiría activarlo y cargar credenciales propias.

## Tecnologías

| Uso | Tecnología |
|---|---|
| Framework y lenguaje | Angular 22 (componentes *standalone*, señales), TypeScript 6 |
| Navegación, HTTP y formularios | Angular Router, `HttpClient`, formularios reactivos y por plantilla |
| Estado observable | RxJS |
| Estilos | Tailwind CSS 4, CSS por componente y variables CSS (tema claro y oscuro) |
| Gráficos y mapas | ECharts y Leaflet |
| Pruebas | Vitest con jsdom |

La API REST la provee el backend (Spring Boot), en un repositorio aparte. El frontend solo no reemplaza a la API ni a la base de datos.

## Arquitectura

- **Componentes *standalone*, sin NgModules.** Solo `Home` viaja en el bundle inicial; el resto se carga bajo demanda.
- **Capas:** las pantallas (`pages/`) usan servicios (`services/`), uno por recurso de la API, que devuelven `Observable` con los tipos de `models/`.
- **Estado:** no hay una biblioteca de estado global. `BehaviorSubject` para la sesión y el carrito; señales para el estado de cada componente y el tema.
- **El backend es la autoridad:** precios, stock, permisos y estado de los pagos los decide el servidor.

El detalle está en [`docs/arquitectura.md`](docs/arquitectura.md).

## Requisitos

- **Node.js** `^22.22.3`, `^24.15.0` o `>=26` (lo que exige Angular CLI 22) y **npm** (el repositorio fija `npm@11.19.1` en `packageManager`).
- El **backend** corriendo, por defecto en `http://localhost:8081`.

## Instalación y ejecución

```powershell
npm install           # o `npm ci`, para instalar exactamente lo que fija package-lock.json
npx ng serve          # http://localhost:4200
```

`npm start` hace lo mismo. El backend debe permitir el origen del frontend en su variable `APP_CORS_ALLOWED_ORIGINS` (por defecto `http://localhost:4200`).

## Configuración

La conexión con el backend y los interruptores por entorno están en `src/environments/`:

| Archivo | Se usa en | Contenido |
|---|---|---|
| `environment.ts` | Desarrollo | `apiUrl: 'http://localhost:8081'`, `mercadoPagoEnabled: true`, `mercadoPagoMode: 'sandbox'` |
| `environment.production.ts` | `ng build` (producción) | `apiUrl` vacía (la API se sirve en el mismo dominio, detrás de un proxy), Mercado Pago apagado y modo `production` |
| `environment.docker.ts` | Imagen Docker | `apiUrl` vacía y Mercado Pago apagado |
| `environment.docker-sandbox.ts` | Imagen Docker con Mercado Pago | `apiUrl` vacía y Mercado Pago en Sandbox |

`src/app/config/api.ts` expone `API_URL`, que usan todos los servicios; no se escriben URLs en los componentes. No hay credenciales en el frontend.

## Pruebas y build

```powershell
npx ng test --watch=false     # Vitest con jsdom: última medición registrada: 2180 pruebas (2026-12-12)
npx ng build                  # build de producción en dist/
```

El build avisa de dos presupuestos de tamaño superados por muy poco (el bundle inicial y `product-detail.css`); el límite de error no se alcanza. Es una advertencia conocida.

### Integración continua

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) instala con `npm ci`, ejecuta las pruebas y compila en cada Pull Request y en cada push a `main` y `develop`. No usa secretos.

## Despliegue con Docker

El `Dockerfile` compila la aplicación y la sirve con Caddy, que además reenvía `/api/` al backend: por eso `apiUrl` va vacía. No se levanta desde este repositorio sino desde el `compose.yaml` del backend, que espera esta carpeta (`vinotecaHttp-frontend`) al lado de la suya:

```powershell
docker compose --profile app up -d --build
```

La tienda queda en `http://localhost:8088` y se publica en [vinoteca-http.website](https://vinoteca-http.website) con un túnel de Cloudflare. Las variables y los pasos están en el README del backend.

## Organización de carpetas

```
src/
├── environments/      # configuración por entorno
├── styles.css         # tema (variables CSS, modo oscuro) y Tailwind
└── app/
    ├── app.routes.ts          # rutas de la tienda
    ├── management.routes.ts   # rutas de /management (carga bajo demanda)
    ├── config/        # API_URL y configuración de Mercado Pago
    ├── guards/        # control de acceso a rutas
    ├── interceptors/  # token y manejo de 401/403
    ├── models/        # tipos de la API
    ├── services/      # acceso a la API y estado compartido
    ├── shared/        # componentes reutilizables (header, modales, gráficos, listados…)
    └── pages/         # pantallas, una carpeta por área
```

## Rutas y navegación

Solo `Home` viaja en el bundle inicial; el resto se descarga bajo demanda y los guards se evalúan **antes** de descargar cada pantalla.

| Ruta | Acceso |
|---|---|
| `/`, `/home`, `/products`, `/products/:id`, `/offers`, `/campaigns/:slug` | Público |
| `/cart` | Visitantes y clientes (el personal vuelve al inicio) |
| `/login`, `/register` | Solo sin sesión |
| `/forgot-password`, `/reset-password`, `/check-email`, `/verify-email` | Público |
| `/profile` | Con sesión |
| `/checkout`, `/orders`, `/orders/:id`, `/orders/:id/transfer`, `/notifications`, `/pagos/mercadopago/retorno` | Solo clientes (`ROLE_CUSTOMER`) |
| `/management/**` | `ROLE_ADMIN` o `ROLE_EMPLOYEE`. Además exigen permiso los paneles, la gestión de pagos, los datos de cobro, las campañas y las promociones; `/management/users` es solo de administradores y `/management/payments` redirige a la gestión de pagos |
| Cualquier otra | Redirige al inicio |

## Autenticación y seguridad

El inicio de sesión envía las credenciales al backend y recibe un token JWT. `AuthService` administra la sesión, el interceptor adjunta el token a los pedidos a la API y los guards restringen la navegación según sesión, rol y permisos. **La autorización definitiva la valida el backend**, no Angular. El frontend no contiene claves ni usuarios de prueba.

- **Sesión.** `AuthService` guarda el JWT en `localStorage` (clave `token`), lee de él los roles y los permisos y los publica como `roles$` y `permissions$`. Al cargar la página, un token vencido se descarta. No hay refresh token.
- **Guards** (`src/app/guards/`):

| Guard | Regla |
|---|---|
| `authGuard` | Hay sesión; si no, va a `/login` recordando la página pedida |
| `customerGuard` | Es cliente; sin sesión va a `/login`, con otro rol vuelve al inicio |
| `cartAccessGuard` | Visitante o cliente; el personal vuelve al inicio |
| `guestOnlyGuard` | Solo sin sesión |
| `managementGuard` / `managementMatchGuard` | Administrador o empleado, antes de descargar el área de gestión |
| `permissionGuard` | Tiene alguno de los permisos que declara la ruta (`data.permissions`); una ruta sin permisos declarados se rechaza |
| `adminGuard` | Solo administradores |

  Los guards son una comodidad de la pantalla: **la seguridad la impone el backend** en cada pedido. La interfaz toma los permisos del token, así que tras un cambio de permisos hay que volver a ingresar para verlo reflejado; el backend, en cambio, los lee de la base en cada pedido y aplica el cambio de inmediato.
- **Interceptor** (`authInterceptor`). Agrega `Authorization: Bearer <token>` a los pedidos a la API, salvo a los endpoints públicos de autenticación. Ante un **401** cierra la sesión local, limpia el carrito y manda a `/login` con un aviso de sesión vencida; ante un **403** muestra «No tenés permisos para realizar esta acción» una sola vez.

## Documentación

| Documento | Contenido |
|---|---|
| [`docs/arquitectura.md`](docs/arquitectura.md) | Estructura, estado, errores, responsive y modo oscuro |
| [`docs/auditoria/responsive.md`](docs/auditoria/responsive.md) | Informe de la auditoría mobile y responsive del 10/12/2026 (registro histórico) |
