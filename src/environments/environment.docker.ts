// Build de la imagen Docker local (ver Dockerfile y angular.json). Mercado Pago apagado.
// Todo lo de este archivo es publico: nunca poner claves.
export const environment = {
    production: true,
    apiUrl: '',
    mercadoPagoEnabled: false,
    mercadoPagoMode: 'sandbox' as 'sandbox' | 'production'
};
