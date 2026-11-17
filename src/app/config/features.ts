/**
 * Recuperación de contraseña por email.
 *
 * Desactivada hasta que se implemente y pruebe el envío real de correos
 * (etapa de notificaciones): el backend valida el pedido pero todavía no envía
 * el enlace. Las pantallas (forgot-password, reset-password) y su código se
 * conservan; esta bandera solo oculta los enlaces que llevan a ellas.
 * Ver docs/pendientes-notificaciones.md en el backend.
 */
export const PASSWORD_RECOVERY_ENABLED = false;
