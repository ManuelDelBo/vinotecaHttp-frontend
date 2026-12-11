# Vinoteca HTTP — frontend

Aplicación web de **Vinoteca HTTP**, una tienda online de vinos, hecha con [Angular](https://angular.dev) 22 (componentes *standalone*, rutas con carga bajo demanda), Tailwind CSS 4 y probada con [Vitest](https://vitest.dev/). Consume la API del repositorio `corralon-api-utn` (el backend; el nombre es heredado del original) y es un proyecto académico de la UTN.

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
| Pagos | **Transferencia** (datos de cobro, aviso de transferencia y baja) y **Mercado Pago en Sandbox** (solo si está habilitado en el entorno) |
| Pedidos | Historial, detalle, cancelación y comprobante en PDF |
| Perfil | Datos personales, direcciones, cambio de contraseña y de correo (con confirmación) |
| Avisos | Campanita y listado de notificaciones del cliente |

### Administradores y empleados (`/management`)

Cada pantalla se habilita por permiso; el backend vuelve a exigirlo en cada pedido.

| Pantalla | Quién |
|---|---|
| Panel del empleado (estadísticas operativas, sin importes) | `STATS_READ` |
| Panel administrador (estadísticas financieras) | `PROFITABILITY_READ` |
| Productos (con variantes e imágenes), categorías, marcas, proveedores | Personal |
| Stock y movimientos, ingreso de mercadería | Personal |
| Campañas y promociones | Según `CAMPAIGN_*` y `PROMOTION_*` |
| Órdenes | Personal |
| Gestión de pagos (transferencias por revisar, historial) y datos de cobro por transferencia | `PAYMENT_CONFIRM` (editar los datos de cobro: solo administradores) |
| Usuarios (administradores, empleados y clientes) y pagos | Solo administradores |

> **Mercado Pago es solo Sandbox.** `mercadoPagoEnabled` está en `true` únicamente en `environment.ts` (desarrollo); en `environment.production.ts` está apagado. No se cobra dinero real.

## Requisitos

- **Node.js** y **npm** compatibles con Angular 22 (el repositorio fija `npm@11.19.1` en `packageManager`).
- El **backend** corriendo, por defecto en `http://localhost:8081`.

## Instalación y ejecución

```powershell
npm install
npx ng serve          # http://localhost:4200
```

`npm start` hace lo mismo. El backend debe permitir el origen del frontend en su variable `APP_CORS_ALLOWED_ORIGINS` (por defecto `http://localhost:4200`).

## Configuración

La conexión con el backend y los interruptores por entorno están en `src/environments/`:

| Archivo | Se usa en | Contenido |
|---|---|---|
| `environment.ts` | Desarrollo | `apiUrl: 'http://localhost:8081'`, `mercadoPagoEnabled: true`, `mercadoPagoMode: 'sandbox'` |
| `environment.production.ts` | `ng build` (producción) | Mercado Pago apagado y modo `production`. **Hay que poner `apiUrl` con la URL pública del backend antes de desplegar** |

`src/app/config/api.ts` expone `API_URL`, que usan todos los servicios; no se escriben URLs en los componentes. No hay credenciales en el frontend.

## Pruebas y build

```powershell
npx ng test --watch=false     # Vitest con jsdom: 132 archivos, 2180 pruebas (2026-12-11)
npx ng build                  # build de producción en dist/
```

El build avisa de dos presupuestos de tamaño superados por muy poco (el bundle inicial y `product-detail.css`); el límite de error no se alcanza. Es una advertencia conocida.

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

Cómo se relacionan estas piezas: [`docs/arquitectura.md`](docs/arquitectura.md).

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
| `/management/**` | `ROLE_ADMIN` o `ROLE_EMPLOYEE`; cada pantalla además por permiso, o solo administradores (`/management/users`, `/management/payments`) |
| Cualquier otra | Redirige al inicio |

## Autenticación, guards e interceptor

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

  Los guards son una comodidad de la pantalla: **la seguridad la impone el backend** en cada pedido. Los permisos viajan en el token y se fijan al iniciar sesión: tras un cambio de permisos hay que volver a ingresar.
- **Interceptor** (`authInterceptor`). Agrega `Authorization: Bearer <token>` a los pedidos a la API, salvo a los endpoints públicos de autenticación. Ante un **401** cierra la sesión local, limpia el carrito y manda a `/login` con un aviso de sesión vencida; ante un **403** muestra «No tenés permisos para realizar esta acción» una sola vez.

## Documentación

| Documento | Contenido |
|---|---|
| [`docs/arquitectura.md`](docs/arquitectura.md) | Estructura, estado, errores, responsive y modo oscuro |
| [`docs/auditoria/responsive.md`](docs/auditoria/responsive.md) | Informe de la auditoría mobile y responsive del 10/12/2026 (registro histórico) |
