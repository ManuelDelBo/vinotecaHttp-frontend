import { Routes } from '@angular/router';
import { guestOnlyGuard } from './guards/guest-only-guard';
import { managementGuard, managementMatchGuard } from './guards/management-guard';
import { customerGuard } from './guards/customer-guard';
import { cartAccessGuard } from './guards/cart-access-guard';
import { authGuard } from './guards/auth-guard';

// Home
import { Home } from './pages/home/home';

// Authentication
import { Login } from './pages/auth/login/login';
import { Register } from './pages/auth/register/register';
import { ForgotPassword } from './pages/auth/forgot-password/forgot-password';
import { ResetPassword } from './pages/auth/reset-password/reset-password';
import { CheckEmail } from './pages/auth/check-email/check-email';
import { VerifyEmail } from './pages/auth/verify-email/verify-email';

// Profile
import { Profile } from './pages/profile/profile';

// Products (el catálogo también lo usa la gestión: ver management.routes.ts)
import { ProductList } from './pages/products/product-list/product-list';
import { ProductDetail } from './pages/products/product-detail/product-detail';

// Orders
import { OrderList } from './pages/orders/order-list/order-list';
import { OrderDetail } from './pages/orders/order-detail/order-detail';

// Cart
import { Cart } from './pages/cart/cart/cart';

// Checkout
import { Checkout } from './pages/checkout/checkout/checkout';

export const routes: Routes = [

    // Public pages
    { path: '', component: Home, pathMatch: 'full' },
    { path: 'home', component: Home },

    // Authentication
    { path: 'login', component: Login, canActivate: [guestOnlyGuard] },
    { path: 'register', component: Register, canActivate: [guestOnlyGuard] },
    // Recuperacion de contrasena: sin guestOnlyGuard a proposito. Quien tiene la sesion abierta puede pedirla
    // desde el perfil y abrir el enlace del correo en el mismo navegador sin que lo manden al inicio.
    { path: 'forgot-password', component: ForgotPassword },
    { path: 'reset-password', component: ResetPassword },

    // Verificacion de correo: "revisa tu correo" (sin sesion) y destino del enlace del correo.
    // verify-email es publica y SIN guestOnlyGuard: una persona con sesion tambien confirma asi
    // un cambio de correo.
    // check-email decide sola: con sesion y sin confirmacion pendiente va al inicio, pero si la cuenta que
    // esperaba se confirmo en otra pestana muestra el aviso (tambien despues de recargar).
    { path: 'check-email', component: CheckEmail },
    { path: 'verify-email', component: VerifyEmail },

    // Profile
    { path: 'profile', component: Profile, canActivate: [authGuard] },

    // Public catalog
    { path: 'products', component: ProductList },
    { path: 'products/:id', component: ProductDetail },

    // Shopping cart: visible sin iniciar sesión (carrito de invitado). Finalizar la compra exige sesión de cliente.
    {
        path: 'cart',
        component: Cart,
        canActivate: [cartAccessGuard]
    },

    // Checkout (requiere sesión de cliente)
    {
        path: 'checkout',
        component: Checkout,
        canActivate: [customerGuard]
    },

    // Customer orders
    {
        path: 'orders',
        component: OrderList,
        canActivate: [customerGuard]
    },
    {
        path: 'orders/:id',
        component: OrderDetail,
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


