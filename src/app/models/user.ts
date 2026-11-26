export interface User {
    id: string;
    email: string;
    name: string;
    lastName: string;
    roles: Role[];
    active: boolean;
    /** false mientras la cuenta no confirmó su correo. */
    emailVerified?: boolean;
    /** Verificado, pendiente (enlace vigente) o con el enlace vencido; lo calcula el backend. */
    verificationStatus?: VerificationStatus;
    /** Dirección nueva a la espera de confirmación (el correo actual sigue vigente hasta entonces). */
    pendingEmail?: string | null;
    /** `AAAA-MM-DD`. El backend solo la envía en el perfil propio (`/api/users/me`), nunca en listados. */
    birthDate?: string;
}

export type VerificationStatus = 'VERIFIED' | 'PENDING' | 'LINK_EXPIRED';

/**
 * Totales de «Gestión de usuarios», calculados por el backend sobre usuarios activos.
 * `verifiedCustomers` es el número de la tarjeta «Clientes»: los pendientes y los de enlace vencido
 * se informan aparte y NO se suman.
 */
export interface UserSummary {
    administrators: number;
    employees: number;
    verifiedCustomers: number;
    pendingCustomers: number;
    expiredCustomers: number;
}

export interface UserRequest {
    email: string;
    name: string;
    lastName: string;
    password: string;
    /** `AAAA-MM-DD`, de una persona mayor de 18 años (solo al crear). */
    birthDate: string;
    role: Role;
}

/** Registro público: sin rol, el backend siempre crea un cliente. */
export interface RegisterRequest {
    email: string;
    name: string;
    lastName: string;
    password: string;
    /** `AAAA-MM-DD`. Obligatoria y de una persona de al menos 18 años (el backend también lo valida). */
    birthDate: string;
}

/**
 * Respuesta del registro: los datos de la cuenta, que queda PENDIENTE de verificar
 * su correo. No trae token: la sesión empieza recién al confirmar el correo.
 */
export interface RegisteredUser extends User {
    emailVerificationRequired: boolean;
}

export interface UserProfileUpdate {
    name: string;
    lastName: string;
    email: string;
    /** `AAAA-MM-DD`, de una persona de al menos 18 años y no futura (el backend también lo valida). */
    birthDate: string;
}

/** Edición de un usuario por un administrador: sin contraseña. */
export interface UserUpdateRequest {
    name: string;
    lastName: string;
    email: string;
    /** Solo para empleados y administradores; los clientes no cambian de rol. */
    role?: Role;
}

/** Resultado de la eliminación definitiva: DELETED (se borró) o ANONYMIZED (tenía pedidos: se conserva el historial). */
export interface UserPurgeResult {
    outcome: 'DELETED' | 'ANONYMIZED';
    message: string;
}

export interface ChangePasswordRequest {
    currentPassword: string;
    newPassword: string;
}

export type Role =
    | 'ROLE_GUEST'
    | 'ROLE_CUSTOMER'
    | 'ROLE_EMPLOYEE'
    | 'ROLE_ADMIN';
