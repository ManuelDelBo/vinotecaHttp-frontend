import { Routes } from '@angular/router';

import { adminGuard } from './guards/admin-guard';
import { permissionGuard } from './guards/permission-guard';

// Estas cuatro pantallas también las usa la tienda (catálogo y pedidos del cliente): ya viajan en el bundle inicial,
// así que acá se importan normalmente (cargarlas "bajo demanda" no ahorraría nada).
import { OrderDetail } from './pages/orders/order-detail/order-detail';
import { OrderList } from './pages/orders/order-list/order-list';
import { ProductDetail } from './pages/products/product-detail/product-detail';
import { ProductList } from './pages/products/product-list/product-list';

/**
 * Rutas de la gestión interna (`/management/**`). Se cargan bajo demanda desde `app.routes.ts` (`loadChildren`): quien
 * entra a la tienda no descarga ninguna pantalla administrativa. Cada pantalla propia de gestión también se carga bajo
 * demanda (`loadComponent`).
 *
 * Las rutas, sus orden, sus guardas y sus datos son exactamente los de antes. El acceso al área en sí (rol ADMIN o
 * EMPLOYEE) lo decide `managementMatchGuard`/`managementGuard` en la ruta padre, antes de descargar este archivo.
 */
export const MANAGEMENT_ROUTES: Routes = [
    {
        path: '',
        pathMatch: 'full',
        loadComponent: () => import('./pages/management/management-home/management-home').then(module => module.ManagementHome)
    },

    // Panel del empleado: estadísticas operativas (sin importes). El backend exige STATS_READ en cada pedido.
    {
        path: 'panel',
        loadComponent: () => import('./pages/management/employee-dashboard/employee-dashboard').then(module => module.EmployeeDashboard),
        canActivate: [permissionGuard],
        data: { permissions: ['STATS_READ'], title: 'Panel del empleado' }
    },

    // Panel administrador: estadísticas financieras. El backend exige PROFITABILITY_READ en cada pedido.
    {
        path: 'finance-panel',
        loadComponent: () => import('./pages/management/finance-dashboard/finance-dashboard').then(module => module.FinanceDashboard),
        canActivate: [permissionGuard],
        data: { permissions: ['PROFITABILITY_READ'], title: 'Panel administrador' }
    },

    // Transferencias por revisar e historial. El backend exige PAYMENT_CONFIRM en cada pedido.
    {
        path: 'payment-management',
        loadComponent: () => import('./pages/management/payment-management/payment-management').then(module => module.PaymentManagementPage),
        canActivate: [permissionGuard],
        data: { permissions: ['PAYMENT_CONFIRM'], title: 'Gestión de pagos' }
    },

    // Datos de cobro por transferencia: los consultan administradores y empleados; solo un administrador los modifica.
    {
        path: 'transfer-settings',
        loadComponent: () => import('./pages/management/transfer-settings/transfer-settings').then(module => module.TransferSettingsPage),
        canActivate: [permissionGuard],
        data: { permissions: ['PAYMENT_CONFIRM'], title: 'Datos de cobro por transferencia' }
    },

    // Products
    { path: 'products', component: ProductList },
    {
        path: 'products/new',
        loadComponent: () => import('./pages/products/product-form/product-form').then(module => module.ProductForm)
    },
    { path: 'products/:id', component: ProductDetail },
    {
        path: 'products/:id/edit',
        loadComponent: () => import('./pages/products/product-form/product-form').then(module => module.ProductForm)
    },

    // Categories
    {
        path: 'categories',
        loadComponent: () => import('./pages/categories/category-list/category-list').then(module => module.CategoryList)
    },
    {
        path: 'categories/new',
        loadComponent: () => import('./pages/categories/category-form/category-form').then(module => module.CategoryForm)
    },
    {
        path: 'categories/:id/edit',
        loadComponent: () => import('./pages/categories/category-form/category-form').then(module => module.CategoryForm)
    },

    // Brands
    {
        path: 'brands',
        loadComponent: () => import('./pages/brands/brand-list/brand-list').then(module => module.BrandList)
    },
    {
        path: 'brands/new',
        loadComponent: () => import('./pages/brands/brand-form/brand-form').then(module => module.BrandForm)
    },
    {
        path: 'brands/:id/edit',
        loadComponent: () => import('./pages/brands/brand-form/brand-form').then(module => module.BrandForm)
    },

    // Suppliers
    {
        path: 'suppliers',
        loadComponent: () => import('./pages/suppliers/supplier-list/supplier-list').then(module => module.SupplierList)
    },
    {
        path: 'suppliers/new',
        loadComponent: () => import('./pages/suppliers/supplier-form/supplier-form').then(module => module.SupplierForm)
    },
    {
        path: 'suppliers/:id/edit',
        loadComponent: () => import('./pages/suppliers/supplier-form/supplier-form').then(module => module.SupplierForm)
    },

    // Stock movements
    {
        path: 'stock-movements',
        loadComponent: () => import('./pages/stock/stock-movement-list/stock-movement-list').then(module => module.StockMovementList)
    },

    // Ingreso de mercadería: administradores y empleados (el área ya exige uno de esos roles; el backend, STOCK_ENTRY).
    {
        path: 'stock-movements/receipt',
        // La pantalla de stock con la ventana de ingreso abierta (?variantId= la deja elegida).
        loadComponent: () => import('./pages/stock/stock-movement-list/stock-movement-list').then(module => module.StockMovementList),
        data: { title: 'Ingreso de mercadería', receipt: true }
    },

    // Campañas y promociones (VHT-17). Cada ruta se habilita por permiso, no por rol: ADMIN y EMPLOYEE entran según
    // los permisos de su token.
    {
        path: 'campaigns',
        loadComponent: () => import('./pages/campaigns/campaign-list/campaign-list').then(module => module.CampaignList),
        canActivate: [permissionGuard],
        data: { permissions: ['CAMPAIGN_LIST'], title: 'Campañas' }
    },
    {
        path: 'campaigns/new',
        loadComponent: () => import('./pages/campaigns/campaign-form/campaign-form').then(module => module.CampaignForm),
        canActivate: [permissionGuard],
        data: { permissions: ['CAMPAIGN_CREATE'], title: 'Nueva campaña' }
    },
    {
        path: 'campaigns/:id/edit',
        loadComponent: () => import('./pages/campaigns/campaign-form/campaign-form').then(module => module.CampaignForm),
        canActivate: [permissionGuard],
        data: { permissions: ['CAMPAIGN_UPDATE'], title: 'Editar campaña' }
    },
    {
        path: 'campaigns/:id',
        loadComponent: () => import('./pages/campaigns/campaign-detail/campaign-detail').then(module => module.CampaignDetail),
        canActivate: [permissionGuard],
        data: { permissions: ['CAMPAIGN_READ'], title: 'Detalle de campaña' }
    },
    {
        path: 'promotions',
        loadComponent: () => import('./pages/promotions/promotion-list/promotion-list').then(module => module.PromotionList),
        canActivate: [permissionGuard],
        data: { permissions: ['PROMOTION_LIST'], title: 'Promociones' }
    },
    {
        path: 'promotions/new',
        loadComponent: () => import('./pages/promotions/promotion-form/promotion-form').then(module => module.PromotionForm),
        canActivate: [permissionGuard],
        data: { permissions: ['PROMOTION_CREATE'], title: 'Nueva promoción' }
    },
    {
        path: 'promotions/:id',
        loadComponent: () => import('./pages/promotions/promotion-detail/promotion-detail').then(module => module.PromotionDetail),
        canActivate: [permissionGuard],
        data: { permissions: ['PROMOTION_READ'], title: 'Detalle de promoción' }
    },
    {
        path: 'promotions/:id/edit',
        loadComponent: () => import('./pages/promotions/promotion-form/promotion-form').then(module => module.PromotionForm),
        canActivate: [permissionGuard],
        data: { permissions: ['PROMOTION_UPDATE'], title: 'Editar promoción' }
    },

    // Users
    {
        path: 'users',
        loadComponent: () => import('./pages/users/user-list/user-list').then(module => module.UserList),
        canActivate: [adminGuard]
    },
    {
        path: 'users/admin',
        loadComponent: () => import('./pages/users/user-role-list/user-role-list').then(module => module.UserRoleList),
        canActivate: [adminGuard],
        data: { role: 'ROLE_ADMIN' }
    },
    {
        path: 'users/employee',
        loadComponent: () => import('./pages/users/user-role-list/user-role-list').then(module => module.UserRoleList),
        canActivate: [adminGuard],
        data: { role: 'ROLE_EMPLOYEE' }
    },
    {
        path: 'users/customer',
        loadComponent: () => import('./pages/users/user-role-list/user-role-list').then(module => module.UserRoleList),
        canActivate: [adminGuard],
        data: { role: 'ROLE_CUSTOMER' }
    },
    {
        path: 'users/:role/new',
        loadComponent: () => import('./pages/users/user-form/user-form').then(module => module.UserForm),
        canActivate: [adminGuard]
    },
    {
        path: 'users/:id/edit',
        loadComponent: () => import('./pages/users/user-form/user-form').then(module => module.UserForm),
        canActivate: [adminGuard]
    },

    // Orders
    { path: 'orders', component: OrderList },
    { path: 'orders/:id', component: OrderDetail },

    // Payments
    {
        path: 'payments',
        loadComponent: () => import('./pages/payments/payment-list/payment-list').then(module => module.PaymentList),
        canActivate: [adminGuard]
    },
    {
        path: 'payments/:id',
        loadComponent: () => import('./pages/payments/payment-detail/payment-detail').then(module => module.PaymentDetail),
        canActivate: [adminGuard]
    }
];
