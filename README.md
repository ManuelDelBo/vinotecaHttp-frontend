# Vinoteca (frontend)

Aplicación web de la vinoteca, hecha con [Angular](https://angular.dev) 22 y probada con [Vitest](https://vitest.dev/). Consume la API del repositorio `corralon-api-utn`.

> Guía completa de instalación, configuración, ejecución y pruebas (backend y frontend): `docs/guia-final.md` en el repositorio del backend.

## Qué incluye

- Catálogo público con filtros y disponibilidad («Sin stock»), detalle de producto con variantes.
- Carrito, checkout (envío o retiro), pedidos con fecha límite de pago, pago simulado y cancelación.
- Perfil: datos personales, direcciones y cambio de contraseña.
- Gestión interna según permisos: productos con variantes e imágenes, categorías, marcas, proveedores, stock, usuarios y pedidos.
- Registro, ingreso y cierre de sesión por vencimiento del token.

Pendiente (etapa de notificaciones y ofertas): recuperación de contraseña por email, notificaciones y ofertas. Las pantallas de recuperación existen pero su enlace está oculto (`src/app/config/features.ts`).

## Requisitos

Node.js y npm compatibles con Angular 22 y el backend en `http://localhost:8081`.

```bash
npm install
```

## Configuración

La URL del backend está en `src/environments/`:

| Archivo | Uso |
|---|---|
| `environment.ts` | Desarrollo (`apiUrl: 'http://localhost:8081'`) |
| `environment.production.ts` | Build de producción: **cambiar `apiUrl` por la URL pública del backend antes de desplegar** |

El backend debe permitir el origen del frontend en `APP_CORS_ALLOWED_ORIGINS` (por defecto `http://localhost:4200`).

## Ejecución

```bash
npx ng serve          # http://localhost:4200
```

## Pruebas y build

```bash
npx ng test --watch=false     # Vitest
npx ng build                  # build de producción en dist/
```

El build avisa que el bundle inicial supera el presupuesto de 500 kB (límite de error: 1 MB). Es una advertencia conocida.

## Estructura

```
src/app/
├── config/        # api.ts (URL del backend), features.ts (banderas)
├── guards/        # auth, cliente, gestión, administrador, solo invitados
├── interceptors/  # token, vencimiento de sesión (401) y aviso de permisos (403)
├── models/        # Tipos de la API
├── pages/         # Pantallas por área (auth, products, cart, orders, users, ...)
├── services/      # Acceso a la API
└── shared/        # Header, modales, validaciones compartidas con el backend
src/environments/  # Configuración por entorno
```

Las pantallas vacías (`dashboard`, notificaciones, ofertas, `stock-movement-form`, `user-detail`) se conservan sin ruta para futuras etapas.
