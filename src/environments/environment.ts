export const environment = {
    production: false,
    apiUrl: 'http://localhost:8081',
    // Mercado Pago (Checkout Pro) en Sandbox: solo desarrollo. En produccion sigue apagado.
    mercadoPagoEnabled: true,
    mercadoPagoMode: 'sandbox' as 'sandbox' | 'production'
};
