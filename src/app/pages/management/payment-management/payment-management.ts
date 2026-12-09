import { DatePipe } from '@angular/common';
import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import {
    OPERATION_STATE_LABELS, OperationState, PaymentEventPage, PaymentOperationPage, REVIEW_DECISION_LABELS, ReviewDecision
} from '../../../models/payment-management';
import { PAYMENT_METHOD_LABELS } from '../../../models/payment';
import { PaymentManagementService } from '../../../services/payment-management.service';
import { MoneyPipe } from '../../../shared/money/money';

@Component({
    selector: 'app-payment-management',
    imports: [DatePipe, MoneyPipe, RouterLink],
    templateUrl: './payment-management.html',
    styleUrl: './payment-management.css'
})
export class PaymentManagementPage implements OnInit, OnDestroy {

    private payments = inject(PaymentManagementService);
    private request: Subscription | null = null;

    readonly stateLabels = OPERATION_STATE_LABELS;
    readonly historyStates: OperationState[] = ['APPROVED', 'REJECTED', 'CANCELLED', 'EXPIRED'];

    readonly decisionLabels = REVIEW_DECISION_LABELS;
    readonly decisions: ReviewDecision[] = ['CONFIRMED', 'REJECTED', 'CANCELLED'];

    readonly tab = signal<'pending' | 'history' | 'events'>('pending');
    readonly decision = signal<ReviewDecision | ''>('');
    readonly events = signal<PaymentEventPage | null>(null);
    readonly filter = signal<OperationState | ''>('');
    readonly result = signal<PaymentOperationPage | null>(null);
    readonly loading = signal(true);
    readonly failed = signal(false);

    ngOnInit(): void {
        this.load(0);
    }

    ngOnDestroy(): void {
        this.request?.unsubscribe();
    }

    methodLabel(method: string): string {
        return (PAYMENT_METHOD_LABELS as Record<string, string>)[method] ?? method;
    }

    showDecision(decision: string): void {
        this.decision.set(decision as ReviewDecision | '');
        this.load(0);
    }

    showTab(tab: 'pending' | 'history' | 'events'): void {
        this.tab.set(tab);
        this.load(0);
    }

    showState(state: string): void {
        this.filter.set(state as OperationState | '');
        this.load(0);
    }

    load(page: number): void {
        // Una respuesta lenta de otra pestaña no puede pisar a la actual.
        this.request?.unsubscribe();
        this.loading.set(true);
        this.failed.set(false);
        this.result.set(null);
        this.events.set(null);

        if (this.tab() === 'events') {
            this.request = this.payments.events(this.decision(), page).subscribe({
                next: events => {
                    this.events.set(events);
                    this.loading.set(false);
                },
                error: () => {
                    this.failed.set(true);
                    this.loading.set(false);
                }
            });
            return;
        }

        const source = this.tab() === 'pending'
            ? this.payments.pending(page)
            : this.payments.history(this.filter(), page);

        this.request = source.subscribe({
            next: result => {
                this.result.set(result);
                this.loading.set(false);
            },
            error: () => {
                this.failed.set(true);
                this.loading.set(false);
            }
        });
    }
}
