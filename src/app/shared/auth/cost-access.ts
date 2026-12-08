import { AuthService } from '../../services/auth.service';

/**
 * Costos de compra (dato operativo, de administradores y empleados; no incluye ganancias ni márgenes):
 *   - ready: la sesión tiene COST_READ.
 *   - pending: es personal interno pero la sesión todavía no tiene el permiso (backend sin la migración de costos, o
 *     sesión iniciada antes de aplicarla). Ve dónde va cada cosa, avisada como no disponible, y conserva la carga de stock.
 *   - none: cliente o visitante.
 */
export type CostAccess = 'ready' | 'pending' | 'none';

export const COSTS_PENDING_MESSAGE =
    'Los costos todavía no están disponibles: falta aplicar la migración V11, reiniciar el backend y volver a iniciar sesión.';

export function costAccess(auth: Pick<AuthService, 'hasRole' | 'hasPermission'>): CostAccess {
    if (auth.hasPermission('COST_READ')) {
        return 'ready';
    }

    return auth.hasRole('ROLE_ADMIN') || auth.hasRole('ROLE_EMPLOYEE') ? 'pending' : 'none';
}
