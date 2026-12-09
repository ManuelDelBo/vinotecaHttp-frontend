export const environment = {
    production: false,
    apiUrl: 'http://localhost:8081',
    // Mercado Pago (Checkout Pro) apagado por defecto: se activa solo tras completar las pruebas de Sandbox.
    mercadoPagoEnabled: false,
    mercadoPagoMode: 'sandbox' as 'sandbox' | 'production'
};
