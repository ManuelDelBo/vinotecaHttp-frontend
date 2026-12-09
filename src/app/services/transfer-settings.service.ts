import { HttpClient } from '@angular/common/http';
import { inject, Service } from '@angular/core';
import { map, Observable } from 'rxjs';

import { API_URL } from '../config/api';
import { TransferAccountData, TransferSettings } from '../models/transfer-settings';

@Service()
export class TransferSettingsService {

    private http = inject(HttpClient);
    private url = `${API_URL}/api/transfer-settings`;

    get(): Observable<TransferSettings> {
        return this.http.get<TransferSettings>(this.url);
    }

    save(data: TransferAccountData): Observable<TransferSettings> {
        return this.http.put<TransferSettings>(this.url, data);
    }

    isAvailable(): Observable<boolean> {
        return this.http.get<{ available: boolean }>(`${this.url}/availability`).pipe(map(response => response.available));
    }
}
