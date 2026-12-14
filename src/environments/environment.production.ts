// Reemplaza environment.ts en el build de produccion (ver angular.json).
// apiUrl vacia: la API se sirve en el mismo origen que la tienda (rutas /api/...), detras de un proxy.
export const environment = {
    production: true,
    apiUrl: '',
    // Mercado Pago (Checkout Pro) apagado por defecto: se activa solo tras completar las pruebas de Sandbox.
    mercadoPagoEnabled: false,
    mercadoPagoMode: 'production' as 'sandbox' | 'production'
};
