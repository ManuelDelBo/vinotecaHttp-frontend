import { Component, computed, input, model, signal } from '@angular/core';

import { ProductVariant } from '../../../models/product-variant';
import { PromotionType } from '../../../models/promotion';
import { formatMoney, supportsDynamicScopes } from '../../../shared/promotion/promotion-labels';
import { amountOffProblem } from '../../../shared/promotion/promotion-rules';
import { DYNAMIC_KINDS, SCOPE_KINDS, SCOPE_KIND_HINTS, SCOPE_KIND_LABELS, SCOPE_KIND_TABS, ScopeKind } from './scope-kinds';
import { DraftScope, DraftVariant, draftScopesProblem, draftVariantProblem } from './draft-rules';
import { ScopeTarget, TargetPicker } from './target-picker';
import { VariantPicker } from './variant-picker';

/**
 * Alcances iniciales al CREAR una promoción: se eligen acá y viajan en el mismo pedido que los datos. Todo es local hasta
 * guardar: no llama al backend (salvo para buscar). `FIXED_PRICE` solo admite variantes y pide su precio a cada una; con el
 * descuento por unidad de `AMOUNT_OFF` no se aceptan variantes más baratas que el descuento.
 *
 *   <app-scope-draft [type]="..." [discountValue]="..." [showErrors]="submitted()" [(variants)]="..." [(scopes)]="..." />
 */
@Component({
    selector: 'app-scope-draft',
    imports: [VariantPicker, TargetPicker],
    templateUrl: './scope-draft.component.html',
    styleUrls: ['../../../shared/admin/admin-ui.css', '../../../shared/promotion/scope-ui.css', './scope-draft.component.css']
})
export class ScopeDraft {

    readonly type = input<PromotionType | null>(null);
    /** Descuento por unidad escrito (AMOUNT_OFF), para no aceptar variantes más baratas. */
    readonly discountValue = input<number | null>(null);
    /** Mostrar los errores de los precios (después de intentar guardar). */
    readonly showErrors = input(false);
    readonly disabled = input(false);

    readonly variants = model<DraftVariant[]>([]);
    readonly scopes = model<DraftScope[]>([]);

    readonly money = formatMoney;
    readonly kindLabels = SCOPE_KIND_LABELS;
    readonly kindTabs = SCOPE_KIND_TABS;
    readonly kindHints = SCOPE_KIND_HINTS;
    readonly dynamicKinds = DYNAMIC_KINDS;

    readonly fixedPrice = computed(() => this.type() === 'FIXED_PRICE');
    readonly kinds = computed<readonly ScopeKind[]>(() => (supportsDynamicScopes(this.type() ?? 'PERCENT_OFF') ? SCOPE_KINDS : ['VARIANT']));
    readonly tab = signal<ScopeKind>('VARIANT');
    readonly currentTab = computed<ScopeKind>(() => (this.kinds().includes(this.tab()) ? this.tab() : 'VARIANT'));

    readonly variantIds = computed(() => this.variants().map(variant => variant.variantId));
    readonly scopesProblem = computed(() => draftScopesProblem(this.type(), this.scopes()));

    selectTab(kind: ScopeKind): void {
        this.tab.set(kind);
    }

    scopesOf(type: 'PRODUCT' | 'CATEGORY' | 'BRAND'): DraftScope[] {
        return this.scopes().filter(scope => scope.type === type);
    }

    idsOf(type: 'PRODUCT' | 'CATEGORY' | 'BRAND'): string[] {
        return this.scopesOf(type).map(scope => scope.targetId);
    }

    /** Un descuento por unidad no puede ser igual o mayor que el precio de la variante (el backend lo rechaza). */
    readonly rejection = (variant: ProductVariant): string | null => {
        const problem = this.type() === 'AMOUNT_OFF' ? amountOffProblem(this.discountValue(), variant.price) : null;

        return problem ? `El descuento por unidad (${formatMoney(this.discountValue())}) no es menor que su precio de lista.` : null;
    };

    pickVariant(variant: ProductVariant): void {
        if (this.variantIds().includes(variant.id) || this.rejection(variant)) {
            return;
        }

        this.variants.update(list => [...list, {
            variantId: variant.id, productName: variant.productName, attribute: variant.attribute, price: variant.price, fixedPrice: ''
        }]);
    }

    removeVariant(variantId: string): void {
        this.variants.update(list => list.filter(variant => variant.variantId !== variantId));
    }

    setPrice(variantId: string, price: string): void {
        this.variants.update(list => list.map(variant => (variant.variantId === variantId ? { ...variant, fixedPrice: price } : variant)));
    }

    /** El problema del precio de una variante, solo cuando corresponde mostrarlo. */
    problem(variant: DraftVariant): string | null {
        return this.showErrors() || variant.fixedPrice.trim() !== '' ? draftVariantProblem(this.type(), this.discountValue(), variant) : null;
    }

    pickTarget(type: 'PRODUCT' | 'CATEGORY' | 'BRAND', target: ScopeTarget): void {
        if (this.idsOf(type).includes(target.id) || !this.kinds().includes(type)) {
            return;
        }

        this.scopes.update(list => [...list, { type, targetId: target.id, name: target.name }]);
    }

    removeScope(scope: DraftScope): void {
        this.scopes.update(list => list.filter(item => !(item.type === scope.type && item.targetId === scope.targetId)));
    }

    clearScopes(): void {
        this.scopes.set([]);
    }
}
