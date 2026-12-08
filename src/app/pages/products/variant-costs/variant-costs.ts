import { DatePipe } from '@angular/common';
import { Component, OnInit, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { COST_HISTORY_LABELS, COST_SOURCE_LABELS, CostHistory, VariantCost } from '../../../models/cost';
import { AuthService } from '../../../services/auth.service';
import { CostService } from '../../../services/cost.service';
import { COSTS_PENDING_MESSAGE, costAccess } from '../../../shared/auth/cost-access';
import { MoneyPipe } from '../../../shared/money/money';

/** Costos de una variante en el detalle de gestión: promedio actual, costo inicial e historial de ingresos. */
@Component({
    selector: 'app-variant-costs',
    imports: [DatePipe, RouterLink, MoneyPipe],
    templateUrl: './variant-costs.html',
    styleUrl: './variant-costs.css'
})
export class VariantCosts implements OnInit {

    readonly variantId = input.required<string>();

    private costs = inject(CostService);

    readonly access = costAccess(inject(AuthService));
    readonly pendingMessage = COSTS_PENDING_MESSAGE;
    readonly sourceLabels = COST_SOURCE_LABELS;
    readonly kindLabels = COST_HISTORY_LABELS;

    readonly cost = signal<VariantCost | null>(null);
    readonly history = signal<CostHistory | null>(null);
    readonly open = signal(false);
    readonly error = signal('');

    ngOnInit(): void {
        if (this.access !== 'ready') {
            return;
        }

        this.costs.getVariantCost(this.variantId()).subscribe({
            next: cost => this.cost.set(cost),
            error: () => this.error.set('No se pudo consultar el costo.')
        });
    }

    toggle(): void {
        this.open.update(open => !open);

        if (!this.open() || this.history()) {
            return;
        }

        this.error.set('');
        this.costs.getHistory(this.variantId()).subscribe({
            next: history => this.history.set(history),
            error: () => this.error.set('No se pudo consultar el historial.')
        });
    }
}
