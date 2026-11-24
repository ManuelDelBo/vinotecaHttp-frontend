import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { AuthRequest, AuthResponse } from '../models/auth';
import { BehaviorSubject, Observable, tap } from 'rxjs';
import { RegisterRequest, RegisteredUser } from '../models/user';
import { API_URL } from '../config/api';
import { announceEmailVerified } from '../shared/verification/email-verified-signal';

interface TokenPayload {
    sub?: string;
    exp?: number;
    roles?: string[];
}

@Injectable({
    providedIn: 'root'
})
export class AuthService {
    private static readonly TOKEN_KEY = 'token';

    private http = inject(HttpClient);
    private apiUrl = `${API_URL}/api/auth`;

    private loggedInSubject = new BehaviorSubject<boolean>(false);

    loggedIn$ = this.loggedInSubject.asObservable();

    private rolesSubject = new BehaviorSubject<string[]>([]);
    roles$ = this.rolesSubject.asObservable();

    private permissionsSubject = new BehaviorSubject<string[]>([]);
    permissions$ = this.permissionsSubject.asObservable();

    constructor() {
        const token = this.getValidToken();

        this.loggedInSubject.next(!!token);

        if (token) {
            this.loadAuthorities(token);
        }
    }

    login(credentials: AuthRequest): Observable<AuthResponse> {
        return this.http.post<AuthResponse>(
            `${this.apiUrl}/login`,
            credentials
        ).pipe(
            tap(response => this.startSession(response.token))
        );
    }

    /**
     * Crea la cuenta PENDIENTE de verificar su correo. No inicia sesión: el
     * backend no entrega token hasta que se confirme la dirección.
     */
    register(user: RegisterRequest): Observable<RegisteredUser> {
        return this.http.post<RegisteredUser>(
            `${this.apiUrl}/register`,
            user
        );
    }

    /**
     * Confirma el correo con el token del enlace. Si es válido, el backend activa
     * la cuenta (o aplica el cambio de correo) y devuelve el token de sesión.
     */
    verifyEmail(token: string): Observable<AuthResponse> {
        return this.http.post<AuthResponse>(
            `${this.apiUrl}/verify-email`,
            { token }
        ).pipe(
            tap(response => {
                this.startSession(response.token);
                // Si otra pestaña tiene el login abierto con el aviso de cuenta pendiente, se entera.
                announceEmailVerified(this.decodePayload(response.token)?.sub);
            })
        );
    }

    /**
     * Pide un enlace nuevo. La respuesta es la misma exista o no la cuenta;
     * el backend limita a 60 s entre pedidos (429 con Retry-After).
     */
    resendVerification(email: string): Observable<string> {
        return this.http.post(
            `${this.apiUrl}/resend-verification`,
            { email },
            { responseType: 'text' }
        );
    }

    /**
     * Pide el enlace de recuperación. La respuesta es la misma exista o no el
     * email, así que no sirve para averiguar qué cuentas están registradas.
     */
    forgotPassword(email: string): Observable<string> {
        return this.http.post(
            `${this.apiUrl}/forgot-password`,
            { email },
            { responseType: 'text' }
        );
    }

    resetPassword(token: string, newPassword: string): Observable<void> {
        return this.http.post<void>(
            `${this.apiUrl}/reset-password`,
            { token, newPassword }
        );
    }

    /** Único lugar donde se guarda el token y se actualiza el estado de sesión. */
    private startSession(token: string): void {
        localStorage.setItem(AuthService.TOKEN_KEY, token);
        this.loadAuthorities(token);
        this.loggedInSubject.next(true);
    }

    logout(): void {
        localStorage.removeItem(AuthService.TOKEN_KEY);

        this.loggedInSubject.next(false);
        this.rolesSubject.next([]);
        this.permissionsSubject.next([]);
    }

    getToken(): string | null {
        return this.getValidToken();
    }

    isLoggedIn(): boolean {
        return !!this.getValidToken();
    }

    hasRole(role: string): boolean {
        return this.rolesSubject.value.includes(role);
    }

    hasPermission(permission: string): boolean {
        return this.permissionsSubject.value.includes(permission);
    }

    hasAnyPermission(permissions: string[]): boolean {
        return permissions.some(permission =>
            this.hasPermission(permission)
        );
    }

    /**
     * Devuelve el token solo si existe y no está vencido.
     * Si el token guardado ya expiró (o no se puede leer), limpia la sesión
     * para que el header vuelva al estado de invitado.
     */
    private getValidToken(): string | null {
        const token = localStorage.getItem(AuthService.TOKEN_KEY);

        if (!token) {
            return null;
        }

        const payload = this.decodePayload(token);

        if (!payload) {
            this.logout();
            return null;
        }

        if (typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now()) {
            this.logout();
            return null;
        }

        return token;
    }

    private decodePayload(token: string): TokenPayload | null {
        try {
            const payload = token.split('.')[1];

            if (!payload) {
                return null;
            }

            const base64 = payload
                .replace(/-/g, '+')
                .replace(/_/g, '/');

            const padded = base64.padEnd(
                base64.length + ((4 - (base64.length % 4)) % 4),
                '='
            );

            return JSON.parse(atob(padded));
        } catch {
            return null;
        }
    }

    private loadAuthorities(token: string): void {
        const data = this.decodePayload(token);

        if (!data) {
            this.rolesSubject.next([]);
            this.permissionsSubject.next([]);
            return;
        }

        const authorities: string[] = Array.isArray(data.roles)
            ? data.roles
            : [];

        const roles = authorities.filter(authority =>
            authority.startsWith('ROLE_')
        );

        const permissions = authorities.filter(authority =>
            !authority.startsWith('ROLE_')
        );

        this.rolesSubject.next(roles);
        this.permissionsSubject.next(permissions);
    }
}
