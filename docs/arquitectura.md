# Arquitectura del frontend

Cómo está organizada la aplicación Angular para poder continuar su desarrollo. Instalación, rutas y guards: [README](../README.md). Verificado contra el código el 2026-12-11.

## Principios

- **Componentes *standalone*, sin NgModules.** Las pantallas se cargan bajo demanda con `loadComponent` / `loadChildren`; solo `Home` está en el bundle inicial.
- **Una pantalla = una carpeta** en `src/app/pages/<área>/<pantalla>/` con su `.ts`, `.html` y `.css`.
- **El backend es la autoridad.** El frontend oculta o redirige por comodidad (roles, permisos), pero valida de nuevo todo lo que importa: precios, stock, permisos y estado de los pagos los decide el servidor.

## Organización por funcionalidades

```
src/app/
├── pages/
│   ├── auth/          login, registro, recuperar y restablecer contraseña, "revisá tu correo", verificar correo
│   ├── home/, products/, offers-public/, campaigns-public/   tienda pública
│   ├── cart/, checkout/, orders/, notifications/, profile/    cliente
│   ├── management/    inicio, paneles, gestión de pagos, datos de cobro
│   ├── categories/, brands/, suppliers/, stock/, campaigns/, promotions/, users/, payments/   administración
├── services/          un servicio por recurso de la API (más el estado compartido)
├── models/            interfaces TypeScript de lo que devuelve y recibe la API
├── guards/, interceptors/, config/
└── shared/            componentes reutilizables
```

Las pantallas de **administración** viven en carpetas propias y se montan en `management.routes.ts`; algunas (lista y detalle de productos, lista y detalle de pedidos) son las mismas que usa la tienda y se ajustan según la URL (`/management/...` o no).

## Componentes compartidos (`shared/`)

| Carpeta | Para qué |
|---|---|
| `header`, `footer`, `navigation` | Encabezado con búsqueda global, carrito, tema y menú; la campanita del cliente (`customer-bell`) y la del personal (`payment-bell`) consultan al backend cada 30 s (`polling-bell`) |
| `modal`, `confirm-dialog`, `toast` | Diálogos de confirmación y aviso (`ModalService`) y avisos breves |
| `listing`, `pagination`, `paginator` | Estado de listados (filtros, orden, página) y paginación |
| `chart`, `stats` | Gráficos con ECharts y filtros de período de los paneles |
| `address-dialog`, `address-form`, `location-picker` | Direcciones con búsqueda asistida y mapa (Leaflet) |
| `product-card`, `promo-note`, `promotion`, `campaign`, `offers`, `carousel` | Presentación de productos, promociones y campañas |
| `order-summary`, `payment-review`, `receipt`, `status-badge`, `money`, `datetime`, `date-picker` | Piezas de pedidos y pagos; formato de importes y fechas |
| `validation`, `password-requirements`, `password-toggle`, `url` | Validaciones compartidas con las del backend y utilidades de formularios |
| `reveal`, `guest-cart-transfer`, `auth`, `admin` | Utilidades varias de interfaz |

## Servicios y modelos

Cada servicio de `services/` envuelve un recurso del backend con `HttpClient` y devuelve `Observable`. La URL base sale de `API_URL` (`config/api.ts`, que lee `src/environments/`). Los tipos de `models/` describen las respuestas; no se reutilizan entre recursos distintos aunque se parezcan.

Servicios con lógica propia, además del acceso a la API:

| Servicio | Responsabilidad |
|---|---|
| `AuthService` | Sesión: guarda, valida y decodifica el JWT; publica `loggedIn$`, `roles$`, `permissions$` |
| `CartService`, `cart-session-sync`, `guest-cart.store`, `guest-cart-transfer` | Carrito de la cuenta, carrito de invitado en el navegador y su fusión al ingresar |
| `OrderService` | Pedidos y checkout (envía el encabezado `Idempotency-Key`) |
| `mercadopago-checkout`, `config/mercadopago` | Inicio de Checkout Pro; solo se acepta redirigir a URLs `https` de los dominios oficiales del modo configurado |
| `ThemeService` | Tema claro u oscuro |

## Manejo de estado

No hay una biblioteca de estado global. Se usa lo que ofrece Angular:

- **RxJS (`BehaviorSubject`)** para el estado que varias pantallas observan: la sesión (`AuthService`) y el carrito (`CartService`).
- **Señales (`signal`)** para el estado propio de un componente y para el tema.
- **Almacenamiento del navegador**, con claves propias:

| Clave | Dónde | Qué guarda |
|---|---|---|
| `token` | `localStorage` | JWT de la sesión |
| `vinoteca-theme` | `localStorage` | `light` o `dark` |
| `vinoteca.guestCart.v1` | `localStorage` | Carrito de invitado: solo variante y cantidad, nunca precios |
| `vinoteca.guestCart.transfer.v1`, `vinoteca.guestCart.transferLock.v1` | `localStorage` | Control de la fusión del carrito de invitado (idempotencia y bloqueo entre pestañas) |
| `vinoteca.checkout.idempotency` | navegador | Clave de idempotencia del checkout en curso |
| `vinoteca.mercadopago.order` | `sessionStorage` | Pedido que se está pagando, para la pantalla de retorno (vigencia de 3 horas) |
| `vinoteca.emailVerified`, `vinoteca.passwordReset` | navegador | Avisos entre pestañas al confirmar el correo o restablecer la contraseña |

`token` y el resto del estado de la cuenta se limpian al cerrar sesión o ante un 401.

## Manejo de errores

- El **interceptor** resuelve lo transversal: 401 → cierra la sesión y manda a `/login` con aviso; 403 → un aviso único de «sin permisos». El error **sigue su camino** y cada pantalla decide qué mostrar (`SKIP_FORBIDDEN_NOTICE` evita el aviso general cuando la pantalla ya muestra el suyo).
- Cada pantalla traduce el `HttpErrorResponse` a un mensaje en español con una función propia (`resolveError`), que lee el mensaje del backend y tiene un texto de reserva. Esa función está **repetida** en varias pantallas; unificarla es una mejora pendiente.
- Los errores del backend siguen su convención (400, 401, 403, 404, 409, 429, 502, 503), documentada en el README del backend.
- **Mercado Pago:** la pantalla de retorno no confía en los parámetros de la URL: consulta el estado del pedido al backend (cuatro consultas automáticas, una cada 5 s, y un botón para reintentar).

## Diseño responsive y modo oscuro

- **Estilos:** `src/styles.css` define el tema con variables CSS (paleta «vino», `--wine-*`) e importa Tailwind; cada componente tiene además su `.css`, con sus propios puntos de corte (`@media`). Respeta `prefers-reduced-motion`.
- **Responsive:** los componentes se adaptan con consultas `max-width`. La auditoría del 10/12/2026 midió 320, 375, 430, 768 y 1280 px; el informe está en [`auditoria/responsive.md`](auditoria/responsive.md). En pantallas angostas algunos textos descriptivos se ocultan a propósito.
- **Modo oscuro:** `ThemeService` guarda la elección (`vinoteca-theme`) y la aplica agregando la clase `dark` a `<html>`; las variables de `styles.css` y los estilos de cada componente se redefinen bajo `html.dark`. **No** sigue la preferencia del sistema: arranca en claro salvo que el usuario haya elegido oscuro.
- **Localización:** `es-AR` (`locale.ts`, `LOCALE_ID`) para fechas y moneda.

## Pruebas

Vitest con jsdom (`ng test`). Muchos guards, servicios y componentes tienen su `.spec.ts` al lado; las utilidades de prueba compartidas están en `src/app/testing/`. Al agregar una pantalla, se agrega su prueba junto a ella.

## Cómo agregar una pantalla

1. Crear `pages/<área>/<pantalla>/` con `.ts`, `.html`, `.css` (componente *standalone*).
2. Registrar la ruta con `loadComponent` en `app.routes.ts` (tienda) o `management.routes.ts` (gestión), con su guard: `customerGuard`, `permissionGuard` con `data.permissions`, `adminGuard`, etc.
3. Si usa un recurso nuevo de la API: un servicio en `services/` y sus tipos en `models/`.
4. Agregar la entrada al menú de gestión (`management-home.ts`) si corresponde, con los permisos que la habilitan.
5. Escribir la prueba y correr `npx ng test --watch=false` y `npx ng build`.
