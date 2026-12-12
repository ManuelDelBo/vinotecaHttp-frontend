import { CommonModule, Location } from '@angular/common';
import { ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { forkJoin } from 'rxjs';

import { Brand } from '../../../models/brand';
import { Category } from '../../../models/category';
import { ProductVariant } from '../../../models/product-variant';
import { StockMovement, StockMovementRequest, StockMovementType } from '../../../models/stock-movement';
import { Supplier } from '../../../models/supplier';

import { AuthService } from '../../../services/auth.service';
import { BrandService } from '../../../services/brand.service';
import { CategoryService } from '../../../services/category.service';
import { ProductVariantService, StockQuery, StockRow } from '../../../services/product-variant.service';
import { StockMovementService } from '../../../services/stock-movement.service';
import { SupplierService } from '../../../services/supplier.service';

import { ConfirmDialog } from '../../../shared/confirm-dialog/confirm-dialog';
import { Paginator } from '../../../shared/paginator/paginator';
import { DEFAULT_PAGE_SIZE } from '../../../models/page';
import { costAccess } from '../../../shared/auth/cost-access';
import { CostService } from '../../../services/cost.service';
import { MoneyPipe } from '../../../shared/money/money';
import { StockReceipt } from '../stock-receipt/stock-receipt';

const REASON_MIN_LENGTH = 10;
const REASON_MAX_LENGTH = 500;

type StockSortOrder = 'asc' | 'desc';

interface AdjustForm {
    desiredStock: number | null;
    reason: string;
}

@Component({
    selector: 'app-stock-movement-list',
    imports: [CommonModule, FormsModule, ConfirmDialog, Paginator, MoneyPipe, StockReceipt],
    templateUrl: './stock-movement-list.html',
    styleUrl: './stock-movement-list.css'
})
export class StockMovementList implements OnInit {
  filtersOpen = false;

  get activeFilterCount(): number {
    return [this.searchUuid, this.selectedCategory, this.selectedBrand, this.selectedSupplier].filter(Boolean).length;
  }


    private variantService = inject(ProductVariantService);
    private stockMovementService = inject(StockMovementService);
    private categoryService = inject(CategoryService);
    private brandService = inject(BrandService);
    private supplierService = inject(SupplierService);
    private authService = inject(AuthService);
    private cdr = inject(ChangeDetectorRef);

    private costService = inject(CostService);
    private route = inject(ActivatedRoute);
    private location = inject(Location);

    /** Ingreso de mercadería: administradores y empleados. */
    get showReceiptLink(): boolean {
        return costAccess(this.authService) !== 'none';
    }

    receiptOpen = false;
    receiptVariantId: string | null = null;
    /** Costo promedio por variante; solo se consulta con permiso de ver costos. */
    averageCosts = new Map<string, number | null>();

    openReceipt(variantId: string | null = null): void {
        this.successMessage = '';
        this.receiptVariantId = variantId;
        this.receiptOpen = true;
    }

    closeReceipt(): void {
        this.receiptOpen = false;
        // Si se llegó por la dirección del ingreso, recargar la página no debe volver a abrirlo.
        if (this.route.snapshot.data['receipt']) {
            this.location.replaceState('/management/stock-movements');
        }
    }

    onReceiptRegistered(message: string): void {
        this.closeReceipt();
        this.successMessage = message;
        this.loadRows();
        this.loadCosts();
    }

    private loadCosts(): void {
        if (costAccess(this.authService) !== 'ready') {
            return;
        }

        this.costService.getVariantCosts().subscribe({
            next: rows => {
                this.averageCosts = new Map(rows.map(row => [row.variantId, row.averageCost]));
                this.cdr.detectChanges();
            },
            // Sin costos, las tarjetas siguen mostrando el stock.
            error: () => this.averageCosts.clear()
        });
    }

    rows: StockRow[] = [];
    rowsPage = 0;
    rowsSize = window.innerWidth <= 700 ? 10 : DEFAULT_PAGE_SIZE;
    rowsTotal = 0;
    rowsTotalPages = 0;
    lowStockCount = 0;
    /** Lo informa el backend con cada página (null: todavía no se cargó). */
    lowStockThreshold: number | null = null;
    editingMinimum = false;
    minimumDraft: number | null = null;
    savingMinimum = false;
    minimumError = '';

    /** Cambiar el stock mínimo es solo del administrador; el resto lo ve. */
    get canEditMinimum(): boolean {
        return this.authService.hasRole('ROLE_ADMIN');
    }

    startMinimumEdit(): void {
        this.minimumDraft = this.lowStockThreshold;
        this.minimumError = '';
        this.successMessage = '';
        this.editingMinimum = true;
    }

    saveMinimum(): void {
        const value = this.minimumDraft;
        if (!this.canEditMinimum || this.savingMinimum) {
            return;
        }
        if (value === null || !Number.isInteger(value) || value < 0 || value > 100000) {
            this.minimumError = 'Ingresá un número entero entre 0 y 100000.';
            return;
        }

        this.savingMinimum = true;
        this.variantService.updateStockMinimum(value).subscribe({
            next: () => {
                this.savingMinimum = false;
                this.editingMinimum = false;
                this.successMessage = `Stock mínimo actualizado a ${value}.`;
                this.loadRows();
            },
            error: error => {
                this.savingMinimum = false;
                this.minimumError = this.extractError(error, 'No se pudo guardar el stock mínimo.');
                this.cdr.detectChanges();
            }
        });
    }
    private totalVariants = 0;
    /** Los filtros aplicados: el texto escrito y no buscado todavía no cambia la página siguiente. */
    private applied: StockQuery = { sort: 'asc' };
    private rowsRequestId = 0;
    categories: Category[] = [];
    brands: Brand[] = [];
    suppliers: Supplier[] = [];

    searchName = '';
    searchUuid = '';
    selectedCategory = '';
    selectedBrand = '';
    selectedSupplier = '';
    sortOrder: StockSortOrder = 'asc';

    loading = false;
    errorMessage = '';
    successMessage = '';

    copiedId = '';
    private copiedTimer: ReturnType<typeof setTimeout> | null = null;

    adjustTarget: StockRow | null = null;
    adjustForm: AdjustForm = { desiredStock: null, reason: '' };
    adjustError = '';
    adjusting = false;
    pendingAdjustment = false;

    historyTarget: StockRow | null = null;
    movements: StockMovement[] = [];
    historyLoading = false;
    historyError = '';
    historyPage = 0;
    historySize = DEFAULT_PAGE_SIZE;
    historyTotal = 0;
    historyTotalPages = 0;
    private historyRequestId = 0;

    ngOnInit(): void {
        this.loadData();

        if (this.route.snapshot.data['receipt']) {
            this.openReceipt(this.route.snapshot.queryParamMap.get('variantId'));
        }
    }

    get canAdjustStock(): boolean {
        return this.authService.hasPermission('STOCK_ADJUSTMENT');
    }

    get canViewMovements(): boolean {
        return this.authService.hasPermission('STOCK_MOVEMENT_LIST_BY_VARIANT');
    }

    get hasVariants(): boolean {
        return this.totalVariants > 0;
    }

    get adjustDelta(): number | null {
        if (!this.adjustTarget || this.adjustForm.desiredStock == null) {
            return null;
        }

        return this.adjustForm.desiredStock - this.adjustTarget.variant.stock;
    }

    get adjustDeltaLabel(): string {
        const delta = this.adjustDelta;

        if (delta == null || Number.isNaN(delta)) {
            return '—';
        }

        return delta > 0 ? `+${delta}` : `${delta}`;
    }

    get confirmationMessage(): string {
        if (!this.adjustTarget) {
            return '';
        }

        return `${this.adjustTarget.productName} · ${this.adjustTarget.variant.attribute}: el stock pasará de ${this.adjustTarget.variant.stock} a ${this.adjustForm.desiredStock} unidad(es).`;
    }

    get confirmationDetail(): string {
        return `Diferencia: ${this.adjustDeltaLabel} unidad(es). Motivo: ${this.adjustForm.reason.trim()}`;
    }

    /** Opciones de los filtros y la página actual de variantes. */
    loadData(): void {
        this.errorMessage = '';
        this.successMessage = '';

        forkJoin({
            categories: this.categoryService.getCategories(),
            brands: this.brandService.getBrands(),
            suppliers: this.supplierService.getSuppliers()
        }).subscribe({
            next: ({ categories, brands, suppliers }) => {
                this.categories = categories.filter(category => category.active);
                this.brands = brands.filter(brand => brand.active);
                this.suppliers = suppliers.filter(supplier => supplier.active);
                this.cdr.detectChanges();
            },
            error: error => {
                console.error('Error loading stock filters:', error);
                this.errorMessage = this.extractError(error, 'No se pudieron cargar los filtros.');
                this.cdr.detectChanges();
            }
        });

        this.loadRows();
        this.loadCosts();
    }

    applyFilters(): void {
        this.applied = {
            search: this.searchName.trim() || undefined,
            id: this.searchUuid.trim() || undefined,
            categoryId: this.selectedCategory || undefined,
            brandId: this.selectedBrand || undefined,
            supplierId: this.selectedSupplier || undefined,
            sort: this.sortOrder
        };
        this.rowsPage = 0;
        this.loadRows();
    }

    goToRowsPage(page: number): void {
        this.rowsPage = page;
        this.loadRows();
    }

    changeRowsSize(size: number): void {
        this.rowsSize = size;
        this.rowsPage = 0;
        this.loadRows();
    }

    private loadRows(): void {
        const requestId = ++this.rowsRequestId;

        this.loading = true;

        this.variantService.getStock(this.applied, { page: this.rowsPage, size: this.rowsSize }).subscribe({
            next: result => {
                if (requestId !== this.rowsRequestId) {
                    return;
                }

                if (result.items.length === 0 && result.totalPages > 0 && this.rowsPage >= result.totalPages) {
                    this.rowsPage = result.totalPages - 1;
                    this.loadRows();
                    return;
                }

                this.rows = result.items;
                this.rowsTotal = result.totalElements;
                this.rowsTotalPages = result.totalPages;
                this.totalVariants = result.totalVariants;
                this.lowStockCount = result.lowStockCount;
                this.lowStockThreshold = result.lowStockThreshold;
                this.loading = false;
                this.cdr.detectChanges();
            },
            error: error => {
                if (requestId !== this.rowsRequestId) {
                    return;
                }

                console.error('Error loading stock:', error);
                this.errorMessage = this.extractError(error, 'No se pudo cargar el stock de las variantes.');
                this.rows = [];
                this.rowsTotal = 0;
                this.rowsTotalPages = 0;
                this.loading = false;
                this.cdr.detectChanges();
            }
        });
    }

    clearFilters(): void {
        this.searchName = '';
        this.searchUuid = '';
        this.selectedCategory = '';
        this.selectedBrand = '';
        this.selectedSupplier = '';
        this.sortOrder = 'asc';
        this.applyFilters();
    }

    isLowStock(row: StockRow): boolean {
        // La misma regla con la que el servidor cuenta: así el contador y las etiquetas coinciden.
        return this.lowStockThreshold !== null && row.variant.stock <= this.lowStockThreshold;
    }

    isOutOfStock(row: StockRow): boolean {
        return row.variant.stock <= 0;
    }

    shortVariantId(id: string): string {
        return id ? `${id.slice(0, 8)}…` : '';
    }

    copyVariantId(id: string, event?: Event): void {
        event?.stopPropagation();

        const markCopied = () => {
            this.copiedId = id;

            if (this.copiedTimer) {
                clearTimeout(this.copiedTimer);
            }

            this.copiedTimer = setTimeout(() => {
                if (this.copiedId === id) {
                    this.copiedId = '';
                    this.cdr.detectChanges();
                }
            }, 1800);

            this.cdr.detectChanges();
        };

        if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(id).then(markCopied).catch(() => {
                this.fallbackCopy(id, markCopied);
            });

            return;
        }

        this.fallbackCopy(id, markCopied);
    }

    private fallbackCopy(text: string, onCopied: () => void): void {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();

        try {
            document.execCommand('copy');
            onCopied();
        } catch (error) {
            console.error('No se pudo copiar el ID:', error);
        } finally {
            document.body.removeChild(textarea);
        }
    }

    openAdjustModal(row: StockRow): void {
        this.adjustTarget = row;
        this.adjustForm = {
            desiredStock: row.variant.stock,
            reason: ''
        };
        this.adjustError = '';
        this.pendingAdjustment = false;
    }

    onDesiredStockChange(value: number | null): void {
        this.adjustForm.desiredStock = value;
        this.adjustError = '';
    }

    onReasonChange(value: string): void {
        this.adjustForm.reason = value;
        this.adjustError = '';
    }

    closeAdjustModal(): void {
        if (this.adjusting) {
            return;
        }

        this.adjustTarget = null;
        this.pendingAdjustment = false;
        this.adjustError = '';
    }

    submitAdjustment(): void {
        const error = this.validateAdjustment();

        if (error) {
            this.adjustError = error;
            return;
        }

        this.adjustError = '';
        this.pendingAdjustment = true;
    }

    cancelAdjustmentConfirmation(): void {
        if (this.adjusting) {
            return;
        }

        this.pendingAdjustment = false;
    }

    executeAdjustment(): void {
        if (!this.adjustTarget || this.adjusting) {
            return;
        }

        const target = this.adjustTarget;
        const delta = this.adjustDelta;

        if (delta == null || delta === 0) {
            this.pendingAdjustment = false;
            this.adjustError = 'El nuevo stock es igual al actual. No hay cambios para guardar.';
            return;
        }

        const request: StockMovementRequest = {
            quantity: delta,
            reason: this.adjustForm.reason.trim(),
            variantId: target.variant.id,
            // La diferencia se calculó contra este stock: si ya cambió, el
            // backend rechaza el ajuste en lugar de aplicarlo sobre otro valor.
            expectedStock: target.variant.stock
        };

        this.adjusting = true;

        this.variantService.adjustStock(request).subscribe({
            next: updatedVariant => {
                const row = this.rows.find(item => item.variant.id === updatedVariant.id);

                if (row) {
                    row.variant = updatedVariant;
                }

                this.adjusting = false;
                this.pendingAdjustment = false;
                this.adjustTarget = null;
                this.successMessage = row
                    ? `Stock de "${row.productName} · ${row.variant.attribute}" actualizado a ${updatedVariant.stock} unidad(es).`
                    : 'Stock actualizado correctamente.';

                this.loadRows();
                this.cdr.detectChanges();
            },
            error: error => {
                console.error('Error adjusting stock:', error);
                this.adjusting = false;
                this.pendingAdjustment = false;
                this.adjustError = this.extractError(error, 'No se pudo ajustar el stock de la variante.');

                if (error?.status === 409) {
                    // El stock cambió mientras se preparaba el ajuste: se trae
                    // el valor actual para que se revise y se confirme de nuevo.
                    this.refreshAdjustTarget(target);
                }

                this.cdr.detectChanges();
            }
        });
    }

    private validateAdjustment(): string {
        if (!this.adjustTarget) {
            return 'No se seleccionó una variante.';
        }

        const desired = this.adjustForm.desiredStock;

        if (desired == null || Number.isNaN(Number(desired))) {
            return 'Ingresá el nuevo stock deseado.';
        }

        if (!Number.isInteger(Number(desired))) {
            return 'El stock debe ser un número entero.';
        }

        if (Number(desired) < 0) {
            return 'El stock no puede ser negativo.';
        }

        if (Number(desired) === this.adjustTarget.variant.stock) {
            return 'El nuevo stock es igual al actual. No hay cambios para guardar.';
        }

        const reason = this.adjustForm.reason.trim();

        if (reason.length < REASON_MIN_LENGTH || reason.length > REASON_MAX_LENGTH) {
            return `El motivo es obligatorio y debe tener entre ${REASON_MIN_LENGTH} y ${REASON_MAX_LENGTH} caracteres.`;
        }

        return '';
    }

    openHistory(row: StockRow): void {
        this.historyTarget = row;
        this.historyPage = 0;
        this.historyTotal = 0;
        this.historyTotalPages = 0;
        this.loadHistory();
    }

    goToHistoryPage(page: number): void {
        this.historyPage = page;
        this.loadHistory();
    }

    changeHistorySize(size: number): void {
        this.historySize = size;
        this.historyPage = 0;
        this.loadHistory();
    }

    private loadHistory(): void {
        const target = this.historyTarget;

        if (!target) {
            return;
        }

        const requestId = ++this.historyRequestId;

        this.movements = [];
        this.historyError = '';
        this.historyLoading = true;

        this.stockMovementService.getByVariant(target.variant.id, { page: this.historyPage, size: this.historySize }).subscribe({
            next: result => {
                if (requestId !== this.historyRequestId) {
                    return;
                }

                this.movements = result.items;
                this.historyTotal = result.totalElements;
                this.historyTotalPages = result.totalPages;
                this.historyLoading = false;
                this.cdr.detectChanges();
            },
            error: error => {
                if (requestId !== this.historyRequestId) {
                    return;
                }

                console.error('Error loading stock movements:', error);
                this.historyError = this.extractError(error, 'No se pudieron cargar los movimientos de la variante.');
                this.historyLoading = false;
                this.cdr.detectChanges();
            }
        });
    }

    closeHistory(): void {
        this.historyRequestId++;
        this.historyTarget = null;
        this.movements = [];
        this.historyError = '';
        this.historyLoading = false;
    }

    movementTypeLabel(type: StockMovementType): string {
        switch (type) {
            case 'ENTRY':
                return 'Entrada';
            case 'SALE':
                return 'Venta';
            case 'CANCELLATION':
                return 'Cancelación';
            case 'ADJUSTMENT':
                return 'Ajuste';
            default:
                return type;
        }
    }

    movementTypeClass(type: StockMovementType): string {
        switch (type) {
            case 'ENTRY':
                return 'entry';
            case 'SALE':
                return 'sale';
            case 'CANCELLATION':
                return 'cancellation';
            case 'ADJUSTMENT':
                return 'adjustment';
            default:
                return '';
        }
    }

    /** Vuelve a leer la variante que se está ajustando y actualiza su fila. */
    private refreshAdjustTarget(target: StockRow): void {
        this.variantService.getVariantById(target.variant.id).subscribe({
            next: variant => {
                target.variant = variant;
                this.loadRows();
                this.cdr.detectChanges();
            },
            error: () => {
                // Se conserva el mensaje del rechazo; el dato se actualiza al recargar.
            }
        });
    }

    movementSignedQuantity(movement: StockMovement): number {
        // El backend informa el efecto real sobre el stock.
        if (typeof movement.signedQuantity === 'number') {
            return movement.signedQuantity;
        }

        switch (movement.type) {
            case 'ENTRY':
            case 'CANCELLATION':
                return Math.abs(movement.quantity);
            case 'SALE':
                return -Math.abs(movement.quantity);
            case 'ADJUSTMENT':
                return movement.quantity;
            default:
                return movement.quantity;
        }
    }

    movementQuantityLabel(movement: StockMovement): string {
        const quantity = this.movementSignedQuantity(movement);

        return quantity > 0 ? `+${quantity}` : `${quantity}`;
    }

    movementQuantityClass(movement: StockMovement): string {
        const quantity = this.movementSignedQuantity(movement);

        if (quantity > 0) {
            return 'positive';
        }

        if (quantity < 0) {
            return 'negative';
        }

        return 'neutral';
    }

    trackByVariantId(_index: number, row: StockRow): string {
        return row.variant.id;
    }

    trackByMovementId(_index: number, movement: StockMovement): string {
        return movement.id;
    }

    private extractError(error: any, fallback: string): string {
        // Ante un 403 el interceptor ya muestra el aviso general de permisos:
        // repetirlo en la página generaba un doble aviso.
        if (error?.status === 403) {
            return '';
        }

        const backendError = error?.error;

        if (typeof backendError === 'string' && backendError.trim()) {
            return backendError;
        }

        const message = backendError?.message ?? backendError?.error ?? backendError?.detail;

        if (typeof message === 'string' && message.trim()) {
            return message;
        }

        return fallback;
    }
}
