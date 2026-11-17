export interface User {
    id: string;
    email: string;
    name: string;
    lastName: string;
    roles: Role[];
    active: boolean;
}

export interface UserRequest {
    email: string;
    name: string;
    lastName: string;
    password: string;
    role: Role;
}

/** Registro público: sin rol, el backend siempre crea un cliente. */
export interface RegisterRequest {
    email: string;
    name: string;
    lastName: string;
    password: string;
}

/** Respuesta del registro: los datos del usuario y el token de su sesión. */
export interface RegisteredUser extends User {
    token: string;
}

export interface UserProfileUpdate {
    name: string;
    lastName: string;
    email: string;
}

/** Edición de un usuario por un administrador: sin contraseña. */
export interface UserUpdateRequest {
    name: string;
    lastName: string;
    email: string;
    /** Solo para empleados y administradores; los clientes no cambian de rol. */
    role?: Role;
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
