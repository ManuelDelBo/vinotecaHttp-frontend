// Build de la imagen Docker local (ver Dockerfile y angular.json). Mercado Pago encendido SOLO en Sandbox (DOCKER_MERCADOPAGO_ENABLED=true).
// Todo lo de este archivo es publico: nunca poner claves.
export const environment = {
    production: true,
    apiUrl: '',
    mercadoPagoEnabled: true,
    mercadoPagoMode: 'sandbox' as 'sandbox' | 'production'
};
