import { Routes } from '@angular/router';
import { guestOnlyGuard } from './guards/guest-only-guard';
import { managementGuard, managementMatchGuard } from './guards/management-guard';
import { customerGuard } from './guards/customer-guard';
import { cartAccessGuard } from './guards/cart-access-guard';
import { authGuard } from './guards/auth-guard';

// Home
import { Home } from './pages/home/home';

// Solo Home se carga con la aplicación (es la primera pantalla). Todas las demás pantallas se descargan bajo demanda (loadComponent):
// los guards se evalúan igual ANTES de descargar cada una, y las rutas y sus permisos no cambian.

export const routes: Routes = [

    // Public pages
    { path: '', component: Home, pathMatch: 'full' },
    { path: 'home', component: Home },

    // Authentication
    { path: 'login', loadComponent: () => import('./pages/auth/login/login').then(module => module.Login), canActivate: [guestOnlyGuard] },
    { path: 'register', loadComponent: () => import('./pages/auth/register/register').then(module => module.Register), canActivate: [guestOnlyGuard] },
    // Recuperacion de contrasena: sin guestOnlyGuard a proposito. Quien tiene la sesion abierta puede pedirla
    // desde el perfil y abrir el enlace del correo en el mismo navegador sin que lo manden al inicio.
    { path: 'forgot-password', loadComponent: () => import('./pages/auth/forgot-password/forgot-password').then(module => module.ForgotPassword) },
    { path: 'reset-password', loadComponent: () => import('./pages/auth/reset-password/reset-password').then(module => module.ResetPassword) },

    // Verificacion de correo: "revisa tu correo" (sin sesion) y destino del enlace del correo.
    // verify-email es publica y SIN guestOnlyGuard: una persona con sesion tambien confirma asi
    // un cambio de correo.
    // check-email decide sola: con sesion y sin confirmacion pendiente va al inicio, pero si la cuenta que
    // esperaba se confirmo en otra pestana muestra el aviso (tambien despues de recargar).
    { path: 'check-email', loadComponent: () => import('./pages/auth/check-email/check-email').then(module => module.CheckEmail) },
    { path: 'verify-email', loadComponent: () => import('./pages/auth/verify-email/verify-email').then(module => module.VerifyEmail) },

    // Profile
    { path: 'profile', loadComponent: () => import('./pages/profile/profile').then(module => module.Profile), canActivate: [authGuard] },

    // Public catalog
    { path: 'products', loadComponent: () => import('./pages/products/product-list/product-list').then(module => module.ProductList) },
    { path: 'products/:id', loadComponent: () => import('./pages/products/product-detail/product-detail').then(module => module.ProductDetail) },

    // Ofertas vigentes (campañas y promociones independientes): públicas, sin sesión. Carga bajo demanda.
    {
        path: 'offers',
        loadComponent: () => import('./pages/offers-public/offers-public').then(module => module.OffersPublic)
    },

    // Detalle público de una campaña: sin sesión (es el destino del enlace del email de la campaña). Carga bajo demanda.
    {
        path: 'campaigns/:slug',
        loadComponent: () => import('./pages/campaigns-public/campaign-public').then(module => module.CampaignPublic)
    },

    // Shopping cart: visible sin iniciar sesión (carrito de invitado). Finalizar la compra exige sesión de cliente.
    {
        path: 'cart',
        loadComponent: () => import('./pages/cart/cart/cart').then(module => module.Cart),
        canActivate: [cartAccessGuard]
    },

    // Checkout (requiere sesión de cliente)
    {
        path: 'checkout',
        loadComponent: () => import('./pages/checkout/checkout/checkout').then(module => module.Checkout),
        canActivate: [customerGuard]
    },

    // Historial de avisos del cliente
    {
        path: 'notifications',
        loadComponent: () => import('./pages/notifications/notifications').then(module => module.Notifications),
        canActivate: [customerGuard]
    },

    // Customer orders
    {
        path: 'orders',
        loadComponent: () => import('./pages/orders/order-list/order-list').then(module => module.OrderList),
        canActivate: [customerGuard]
    },
    {
        path: 'orders/:id',
        loadComponent: () => import('./pages/orders/order-detail/order-detail').then(module => module.OrderDetail),
        canActivate: [customerGuard]
    },
    {
        path: 'orders/:id/transfer',
        loadComponent: () => import('./pages/orders/transfer-payment/transfer-payment').then(module => module.TransferPayment),
        canActivate: [customerGuard]
    },

    // Vuelta desde Mercado Pago (una sola URL para exito, pendiente y fallo). No confirma nada: consulta al backend.
    {
        path: 'pagos/mercadopago/retorno',
        loadComponent: () => import('./pages/orders/mercadopago-return/mercadopago-return').then(module => module.MercadoPagoReturn),
        canActivate: [customerGuard]
    },

    // Internal management. Todo el área se carga bajo demanda (ver management.routes.ts): `canMatch` decide el acceso ANTES
    // de descargarla (quien no es de gestión no baja ninguna pantalla administrativa) y `canActivate` conserva la regla de siempre.
    {
        path: 'management',
        canMatch: [managementMatchGuard],
        canActivate: [managementGuard],
        loadChildren: () => import('./management.routes').then(module => module.MANAGEMENT_ROUTES)
    },

    // Unknown routes
    { path: '**', redirectTo: '' }
];


