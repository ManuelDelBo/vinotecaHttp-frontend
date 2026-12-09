import { HttpClient, HttpParams } from '@angular/common/http';
import { Service, inject } from '@angular/core';
import { Observable, Subject, tap } from 'rxjs';

import { API_URL } from '../config/api';
import { CustomerNotificationPage } from '../models/customer-notification';

/** Avisos propios del cliente autenticado. */
@Service()
export class CustomerNotificationService {

    private http = inject(HttpClient);
    private url = `${API_URL}/api/notifications`;

    /** Algo se marcó como leído desde esta pestaña. */
    readonly changed = new Subject<void>();

    mine(page: number, size: number): Observable<CustomerNotificationPage> {
        return this.http.get<CustomerNotificationPage>(`${this.url}/mine`,
            { params: new HttpParams().set('page', page).set('size', size) });
    }

    markRead(id: string): Observable<unknown> {
        return this.http.patch(`${this.url}/${id}/read`, null).pipe(tap(() => this.changed.next()));
    }

    markAllRead(): Observable<unknown> {
        return this.http.patch(`${this.url}/mine/read-all`, null).pipe(tap(() => this.changed.next()));
    }
}
