import { Routes } from '@angular/router';
import { guestOnlyGuard } from './guards/guest-only-guard';
import { managementGuard } from './guards/management-guard';
import { customerGuard } from './guards/customer-guard';
import { cartAccessGuard } from './guards/cart-access-guard';
import { adminGuard } from './guards/admin-guard';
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

// Products
import { ProductList } from './pages/products/product-list/product-list';
import { ProductForm } from './pages/products/product-form/product-form';
import { ProductDetail } from './pages/products/product-detail/product-detail';

// Categories
import { CategoryList } from './pages/categories/category-list/category-list';
import { CategoryForm } from './pages/categories/category-form/category-form';

// Brands
import { BrandList } from './pages/brands/brand-list/brand-list';
import { BrandForm } from './pages/brands/brand-form/brand-form';

// Suppliers
import { SupplierList } from './pages/suppliers/supplier-list/supplier-list';
import { SupplierForm } from './pages/suppliers/supplier-form/supplier-form';

// Stock
import { StockMovementList } from './pages/stock/stock-movement-list/stock-movement-list';

// Users
import { UserList } from './pages/users/user-list/user-list';
import { UserForm } from './pages/users/user-form/user-form';

// Orders
import { OrderList } from './pages/orders/order-list/order-list';
import { OrderDetail } from './pages/orders/order-detail/order-detail';

// Cart
import { Cart } from './pages/cart/cart/cart';

// Checkout
import { Checkout } from './pages/checkout/checkout/checkout';

// Payments
import { PaymentList } from './pages/payments/payment-list/payment-list';
import { PaymentDetail } from './pages/payments/payment-detail/payment-detail';

//Management
import { ManagementHome } from './pages/management/management-home/management-home';
import { UserRoleList } from './pages/users/user-role-list/user-role-list';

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

    // Internal management
    {
        path: 'management',
        canActivate: [managementGuard],
        children: [
            { path: '', component: ManagementHome, pathMatch: 'full' },

            // Products
            { path: 'products', component: ProductList },
            { path: 'products/new', component: ProductForm },
            { path: 'products/:id', component: ProductDetail },
            { path: 'products/:id/edit', component: ProductForm },

            // Categories
            { path: 'categories', component: CategoryList },
            { path: 'categories/new', component: CategoryForm },
            { path: 'categories/:id/edit', component: CategoryForm },

            // Brands
            { path: 'brands', component: BrandList },
            { path: 'brands/new', component: BrandForm },
            { path: 'brands/:id/edit', component: BrandForm },

            // Suppliers
            { path: 'suppliers', component: SupplierList },
            { path: 'suppliers/new', component: SupplierForm },
            { path: 'suppliers/:id/edit', component: SupplierForm },

            // Stock movements
            { path: 'stock-movements', component: StockMovementList },

            // Users
            {
                path: 'users',
                component: UserList,
                canActivate: [adminGuard]
            },
            {
                path: 'users/admin',
                component: UserRoleList,
                canActivate: [adminGuard],
                data: { role: 'ROLE_ADMIN' }
            },
            {
                path: 'users/employee',
                component: UserRoleList,
                canActivate: [adminGuard],
                data: { role: 'ROLE_EMPLOYEE' }
            },
            {
                path: 'users/customer',
                component: UserRoleList,
                canActivate: [adminGuard],
                data: { role: 'ROLE_CUSTOMER' }
            },
            {
                path: 'users/:role/new',
                component: UserForm,
                canActivate: [adminGuard]
            },
            {
                path: 'users/:id/edit',
                component: UserForm,
                canActivate: [adminGuard]
            },

            // Orders
            { path: 'orders', component: OrderList },
            { path: 'orders/:id', component: OrderDetail },

            // Payments
            { path: 'payments', component: PaymentList, canActivate: [adminGuard] },
            { path: 'payments/:id', component: PaymentDetail, canActivate: [adminGuard] }
        ]
    },

    // Unknown routes
    { path: '**', redirectTo: '' }
];


