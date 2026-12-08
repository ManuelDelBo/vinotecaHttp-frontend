import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { map, Observable } from 'rxjs';
import { ChangePasswordRequest, Role, User, UserProfileUpdate, UserPurgeResult, UserRequest, UserSummary, UserUpdateRequest } from '../models/user';
import { API_URL } from '../config/api';
import { Page, PageRequest } from '../models/page';
import { BackendPage, fromBackendPage, pageParams } from '../shared/pagination/page-utils';

@Service()
export class UserService {

    private http = inject(HttpClient);
    private url = `${API_URL}/api/users`;

    getUsers(role: Role, request: Partial<PageRequest> = {}): Observable<Page<User>> {
        return this.listUsers(this.url, role, request);
    }

    /** Totales de la gestión de usuarios (calculados en el backend). */
    getSummary(): Observable<UserSummary> {
        return this.http.get<UserSummary>(`${this.url}/summary`);
    }

    getInactiveUsers(role: Role, request: Partial<PageRequest> = {}): Observable<Page<User>> {
        return this.listUsers(`${this.url}/inactive`, role, request);
    }

    private listUsers(url: string, role: Role, request: Partial<PageRequest>): Observable<Page<User>> {
        return this.http.get<BackendPage<any>>(url, { params: { role, ...pageParams(request) } }).pipe(
            map(body => fromBackendPage(body, user => ({ ...user, id: user.id ?? user.externalId }) as User))
        );
    }

    getMe(): Observable<User> {
        return this.http.get<any>(`${this.url}/me`).pipe(
            map(user => ({
                ...user,
                id: user.externalId ?? user.id
            }))
        );
    }

    updateMyProfile(profile: UserProfileUpdate): Observable<User> {
        return this.http.put<any>(`${this.url}/me`, profile).pipe(
            map(user => ({
                ...user,
                id: user.externalId ?? user.id
            }))
        );
    }

    /** Reenvía el enlace de confirmación de un cambio de correo pendiente (requiere sesión). */
    resendEmailChangeVerification(): Observable<void> {
        return this.http.post<void>(`${this.url}/me/email-verification`, {});
    }

    getUserById(id: string): Observable<User> {
        return this.http.get<any>(`${this.url}/${id}`).pipe(
            map(user => ({
                ...user,
                id: user.externalId
            }))
        );
    }

    createUser(user: UserRequest): Observable<User> {
        return this.http.post<User>(this.url, user);
    }

    updateUser(id: string, user: UserUpdateRequest): Observable<User> {
        return this.http.put<any>(`${this.url}/${id}`, user).pipe(
            map(updated => ({
                ...updated,
                id: updated.externalId ?? updated.id
            }))
        );
    }

    /** Cambio de contraseña del usuario con sesión iniciada. */
    changeMyPassword(request: ChangePasswordRequest): Observable<void> {
        return this.http.put<void>(`${this.url}/me/password`, request);
    }

    deleteUser(id: string): Observable<void> {
        return this.http.delete<void>(`${this.url}/${id}`);
    }

    /**
     * Elimina definitivamente a un cliente DESHABILITADO (solo ADMIN). El backend repite todas las
     * validaciones; `confirmEmail` debe ser el correo exacto de la cuenta.
     */
    purgeUser(id: string, confirmEmail: string): Observable<UserPurgeResult> {
        return this.http.delete<UserPurgeResult>(`${this.url}/${id}/permanent`, { body: { confirmEmail } });
    }

    activateUser(id: string): Observable<void> {
        return this.http.patch<void>(`${this.url}/${id}/activate`, {});
    }
}
