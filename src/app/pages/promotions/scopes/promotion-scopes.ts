import { Component, computed, inject, input, output, signal } from '@angular/core';
import { Observable, firstValueFrom } from 'rxjs';

import { ProductVariant } from '../../../models/product-variant';
import { Promotion, PromotionScope, PromotionScopeType, PromotionVariant } from '../../../models/promotion';
import { AuthService } from '../../../services/auth.service';
import { PromotionService } from '../../../services/promotion.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { formatMoney, supportsDynamicScopes } from '../../../shared/promotion/promotion-labels';
import { fixedPriceProblem, parseAmount } from '../../../shared/promotion/promotion-rules';
import { ToastService } from '../../../shared/toast/toast.service';
import { apiErrorMessage } from '../../../shared/validation/api-error';
import { DYNAMIC_KINDS, SCOPE_KINDS, SCOPE_KIND_HINTS, SCOPE_KIND_LABELS, SCOPE_KIND_TABS, ScopeKind } from './scope-kinds';
import { ScopeTarget, TargetPicker } from './target-picker';
import { VariantPicker } from './variant-picker';

/** Una variante elegida de una promoción de precio fijo que todavía espera su precio para agregarse. */
export interface PendingVariant {
    variant: ProductVariant;
    price: string;
}

/**
 * Alcances de una promoción existente: lo que ya tiene (variantes específicas y productos, categorías y marcas completos,
 * cada tipo diferenciado) y, con `PROMOTION_MANAGE_SCOPE`, cómo agregar y quitar.
 *
 *  - Cada operación llama al backend y avisa con `changed` la promoción actualizada, para que la pantalla se refresque.
 *  - `FIXED_PRICE` solo admite variantes, y cada una necesita su precio promocional: se pide antes de agregarla y se puede
 *    corregir después. Mientras falten precios se avisa (el backend no deja activar la promoción).
 *  - Se evita lo que el backend rechazaría (duplicados, alcances dinámicos en precio fijo, un descuento por unidad que no es
 *    menor que el precio); lo demás lo decide el backend y su mensaje se muestra tal cual.
 *  - Quitar pide confirmación.
 */
@Component({
    selector: 'app-promotion-scopes',
    imports: [VariantPicker, TargetPicker],
    templateUrl: './promotion-scopes.html',
    styleUrls: ['../../../shared/admin/admin-ui.css', '../../../shared/promotion/scope-ui.css', './promotion-scopes.css']
})
export class PromotionScopes {

    private readonly service = inject(PromotionService);
    private readonly auth = inject(AuthService);
    private readonly modal = inject(ModalService);
    private readonly toast = inject(ToastService);

    readonly promotion = input.required<Promotion>();
    /** La promoción ya actualizada, después de cada operación. */
    readonly changed = output<Promotion>();

    readonly money = formatMoney;
    readonly kindLabels = SCOPE_KIND_LABELS;
    readonly kindTabs = SCOPE_KIND_TABS;
    readonly kindHints = SCOPE_KIND_HINTS;
    readonly dynamicKinds = DYNAMIC_KINDS;

    readonly canManage = computed(() => this.auth.hasPermission('PROMOTION_MANAGE_SCOPE'));
    readonly fixedPrice = computed(() => this.promotion().type === 'FIXED_PRICE');

    /** Solapas del selector: precio fijo solo admite variantes específicas. */
    readonly kinds = computed<readonly ScopeKind[]>(() => (supportsDynamicScopes(this.promotion().type) ? SCOPE_KINDS : ['VARIANT']));
    readonly tab = signal<ScopeKind>('VARIANT');
    /** La solapa que se ve: si el tipo cambia y la elegida deja de existir, vuelve a variantes. */
    readonly currentTab = computed<ScopeKind>(() => (this.kinds().includes(this.tab()) ? this.tab() : 'VARIANT'));

    /** Qué operación está en curso (evita enviar dos veces); null si ninguna. */
    readonly busy = signal<string | null>(null);

    /** Variantes de precio fijo elegidas que esperan su precio. */
    readonly pending = signal<PendingVariant[]>([]);
    readonly pendingSubmitted = signal(false);
    /** Precios que se están corrigiendo en las variantes que ya están (por id de variante). */
    readonly priceDrafts = signal<Record<string, string>>({});

    readonly variantIds = computed(() => this.promotion().variants.map(variant => variant.variantId));
    readonly pendingIds = computed(() => this.pending().map(item => item.variant.id));
    /** Las variantes que ya están y las que esperan su precio: ninguna se puede agregar de nuevo. */
    readonly takenVariantIds = computed(() => [...this.variantIds(), ...this.pendingIds()]);
    readonly hasAny = computed(() => this.promotion().variants.length > 0 || this.promotion().scopes.length > 0);

    /** Variantes de una promoción de precio fijo que todavía no tienen precio. */
    readonly missingPrices = computed(() => (this.fixedPrice() ? this.promotion().variants.filter(variant => variant.fixedPrice === null).length : 0));

    // ------------------------------------------------------------------ lectura

    scopesOf(type: PromotionScopeType): PromotionScope[] {
        return this.promotion().scopes.filter(scope => scope.type === type);
    }

    idsOf(type: PromotionScopeType): string[] {
        return this.scopesOf(type).map(scope => scope.targetId);
    }

    selectTab(kind: ScopeKind): void {
        this.tab.set(kind);
    }

    /** Un descuento por unidad no puede ser igual o mayor que el precio de la variante (el backend lo rechaza). */
    readonly rejection = (variant: ProductVariant): string | null => {
        const promotion = this.promotion();

        return promotion.type === 'AMOUNT_OFF' && promotion.discountValue !== null && promotion.discountValue >= variant.price
            ? `El descuento por unidad (${formatMoney(promotion.discountValue)}) no es menor que su precio de lista.`
            : null;
    };

    // ------------------------------------------------------------------ variantes

    /** Se eligió una variante: en precio fijo espera su precio; en los demás tipos se agrega en el acto. */
    async pickVariant(variant: ProductVariant): Promise<void> {
        if (this.takenVariantIds().includes(variant.id) || this.rejection(variant)) {
            return;
        }

        if (this.fixedPrice()) {
            this.pending.update(list => [...list, { variant, price: '' }]);
            return;
        }

        await this.run('add-variant', () => this.service.addVariants(this.promotion().id, [{ variantId: variant.id }]),
            `Se agregó «${variant.productName} · ${variant.attribute}».`, 'No se pudo agregar la variante');
    }

    setPendingPrice(variantId: string, price: string): void {
        this.pending.update(list => list.map(item => (item.variant.id === variantId ? { ...item, price } : item)));
    }

    pendingProblem(item: PendingVariant): string | null {
        return fixedPriceProblem(item.price, item.variant.price);
    }

    discardPending(variantId?: string): void {
        this.pending.update(list => (variantId ? list.filter(item => item.variant.id !== variantId) : []));
        this.pendingSubmitted.set(false);
    }

    /** Agrega las variantes que esperaban su precio, todas juntas y solo si todos los precios son válidos. */
    async confirmPending(): Promise<void> {
        this.pendingSubmitted.set(true);

        const items = this.pending();

        if (items.length === 0 || items.some(item => this.pendingProblem(item))) {
            return;
        }

        const done = await this.run('add-variant',
            () => this.service.addVariants(this.promotion().id, items.map(item => ({ variantId: item.variant.id, fixedPrice: parseAmount(item.price) }))),
            items.length === 1 ? 'Se agregó la variante con su precio.' : `Se agregaron ${items.length} variantes con su precio.`,
            'No se pudieron agregar las variantes');

        if (done) {
            this.discardPending();
        }
    }

    // ------------------------------------------------------------------ precio de las variantes que ya están

    priceText(variant: PromotionVariant): string {
        return this.priceDrafts()[variant.variantId] ?? (variant.fixedPrice === null ? '' : String(variant.fixedPrice));
    }

    setPrice(variant: PromotionVariant, price: string): void {
        this.priceDrafts.update(drafts => ({ ...drafts, [variant.variantId]: price }));
    }

    priceProblem(variant: PromotionVariant): string | null {
        return fixedPriceProblem(this.priceText(variant), variant.price);
    }

    /** ¿Hay un precio escrito distinto del guardado? */
    priceChanged(variant: PromotionVariant): boolean {
        return variant.variantId in this.priceDrafts() && parseAmount(this.priceText(variant)) !== variant.fixedPrice;
    }

    async savePrice(variant: PromotionVariant): Promise<void> {
        if (this.priceProblem(variant) || !this.priceChanged(variant)) {
            this.priceDrafts.update(drafts => ({ ...drafts, [variant.variantId]: this.priceText(variant) }));
            return;
        }

        const done = await this.run(`price-${variant.variantId}`,
            () => this.service.addVariants(this.promotion().id, [{ variantId: variant.variantId, fixedPrice: parseAmount(this.priceText(variant)) }]),
            `Precio de «${variant.productName} · ${variant.attribute}» guardado.`, 'No se pudo guardar el precio');

        if (done) {
            this.priceDrafts.update(drafts => {
                const { [variant.variantId]: _saved, ...rest } = drafts;
                return rest;
            });
        }
    }

    async removeVariant(variant: PromotionVariant): Promise<void> {
        if (this.busy()) {
            return;
        }

        const confirmed = await this.modal.confirm({
            title: 'Quitar variante',
            message: `¿Querés quitar «${variant.productName} · ${variant.attribute}» de la promoción?`,
            detail: 'Deja de tener este descuento. Podés volver a agregarla cuando quieras.',
            confirmLabel: 'Quitar',
            cancelLabel: 'Cancelar',
            variant: 'danger'
        });

        if (confirmed) {
            await this.run(`remove-variant-${variant.variantId}`, () => this.service.removeVariant(this.promotion().id, variant.variantId),
                `Se quitó «${variant.productName} · ${variant.attribute}».`, 'No se pudo quitar la variante');
        }
    }

    // ------------------------------------------------------------------ productos, categorías y marcas completos

    async pickTarget(type: PromotionScopeType, target: ScopeTarget): Promise<void> {
        if (this.idsOf(type).includes(target.id) || !this.kinds().includes(type)) {
            return;
        }

        await this.run(`add-${type}`, () => this.service.addScopes(this.promotion().id, [{ type, targetId: target.id }]),
            `Se asoció ${this.kindLabels[type].toLowerCase()} «${target.name}».`, 'No se pudo agregar');
    }

    async removeScope(scope: PromotionScope): Promise<void> {
        if (this.busy()) {
            return;
        }

        const label = this.kindLabels[scope.type].toLowerCase();
        const confirmed = await this.modal.confirm({
            title: `Quitar ${label}`,
            message: `¿Querés quitar ${label} «${scope.targetName}» de la promoción?`,
            detail: 'Dejan de tener este descuento todas sus variantes, también las que se creen después.',
            confirmLabel: 'Quitar',
            cancelLabel: 'Cancelar',
            variant: 'danger'
        });

        if (confirmed) {
            await this.run(`remove-${scope.type}-${scope.targetId}`, () => this.service.removeScope(this.promotion().id, scope.type, scope.targetId),
                `Se quitó ${label} «${scope.targetName}».`, 'No se pudo quitar');
        }
    }

    // ------------------------------------------------------------------ común

    /** Una operación a la vez: avisa el resultado, informa el error tal cual lo dio el backend y devuelve si salió bien. */
    private async run(key: string, call: () => Observable<Promotion>, success: string, errorTitle: string): Promise<boolean> {
        if (this.busy()) {
            return false;
        }

        this.busy.set(key);

        try {
            const updated = await firstValueFrom(call());

            this.changed.emit(updated);
            this.toast.show({ variant: 'success', message: success });

            return true;
        } catch (error) {
            void this.modal.error(errorTitle, apiErrorMessage(error, 'Probá de nuevo en unos instantes.'));

            return false;
        } finally {
            this.busy.set(null);
        }
    }
}
