// Reemplaza environment.ts en el build de produccion (ver angular.json).
// Cambiar apiUrl por la URL publica del backend antes de desplegar.
export const environment = {
    production: true,
    apiUrl: 'http://localhost:8081',
    // Mercado Pago (Checkout Pro) apagado por defecto: se activa solo tras completar las pruebas de Sandbox.
    mercadoPagoEnabled: false,
    mercadoPagoMode: 'production' as 'sandbox' | 'production'
};
