import { ChangeDetectorRef, Component, OnInit, computed, signal } from '@angular/core';
import { ConfirmDialog } from '../../../shared/confirm-dialog/confirm-dialog';
import { ModalService } from '../../../shared/modal/modal.service';
import { BrandService } from '../../../services/brand.service';
import { Brand } from '../../../models/brand';
import { NameList, filterByName } from '../../../shared/admin/name-list/name-list';
import { DEFAULT_PAGE_SIZE } from '../../../models/page';
import { paginate } from '../../../shared/pagination/page-utils';

interface PendingDeletion {
    id: string;
    name: string;
    count: number;
}

@Component({
    imports: [ConfirmDialog, NameList],
    selector: 'app-brand-list',
    templateUrl: './brand-list.html'
})
export class BrandList implements OnInit {

    brands = signal<Brand[]>([]);
    inactiveBrands = signal<Brand[]>([]);
    /** El backend devuelve la lista completa (la usan también los desplegables): acá se muestra de a una página. */
    pageSize = signal(DEFAULT_PAGE_SIZE);
    activePage = signal(0);
    inactivePage = signal(0);
    search = signal('');
    activeLoaded = signal(false);
    inactiveLoaded = signal(false);
    activeView = computed(() =>
        paginate(filterByName(this.brands(), this.search()), { page: this.activePage(), size: this.pageSize() }));
    inactiveView = computed(() =>
        paginate(filterByName(this.inactiveBrands(), this.search()), { page: this.inactivePage(), size: this.pageSize() }));
    mostrarInactivas = signal<boolean>(false);
    mensaje = signal<string>('');
    pendingDeletion = signal<PendingDeletion | null>(null);
    checkingDeletion = signal<boolean>(false);
    deleting = signal<boolean>(false);

    constructor(
        private brandService: BrandService,
        private modal: ModalService,
        private cdr: ChangeDetectorRef
    ) {}

    changeSize(size: number): void {
        this.pageSize.set(size);
        this.activePage.set(0);
        this.inactivePage.set(0);
    }

    changeSearch(term: string): void {
        this.search.set(term);
        this.activePage.set(0);
        this.inactivePage.set(0);
    }

    ngOnInit(): void {
        this.loadBrands();
    }

    loadBrands(): void {
        this.brandService.getBrands().subscribe(data => {
            this.brands.set(data);
            this.activeLoaded.set(true);
            this.cdr.markForCheck();
        });
    }

    requestDelete(brand: Brand): void {
        if (this.checkingDeletion() || this.deleting()) {
            return;
        }

        this.mensaje.set('');
        this.checkingDeletion.set(true);
        this.cdr.markForCheck();

        this.brandService.getRelatedProductCount(brand.id).subscribe({
            next: async ({ count }) => {
                this.checkingDeletion.set(false);

                if (count <= 0) {
                    const confirmar = await this.modal.confirm({
                        title: 'Eliminar marca',
                        message: `¿Estás seguro de que querés eliminar la marca "${brand.name}"?`,
                        confirmLabel: 'Eliminar',
                        cancelLabel: 'Cancelar',
                        variant: 'danger'
                    });

                    if (confirmar) {
                        this.performDelete(brand.id, false);
                    } else {
                        this.cdr.markForCheck();
                    }

                    return;
                }

                this.pendingDeletion.set({
                    id: brand.id,
                    name: brand.name,
                    count
                });
                this.cdr.markForCheck();
            },
            error: () => {
                this.checkingDeletion.set(false);
                this.mensaje.set('No se pudo verificar si la marca tiene productos asociados.');
                this.cdr.markForCheck();
            }
        });
    }

    deleteMessage(pending: PendingDeletion): string {
        return `¿Estás seguro de que querés eliminar la marca "${pending.name}"?`;
    }

    deleteDetail(pending: PendingDeletion): string {
        const productos = pending.count === 1 ? 'producto asociado' : 'productos asociados';
        return `Esta marca tiene ${pending.count} ${productos}.`;
    }

    confirmCascadeDelete(): void {
        const pending = this.pendingDeletion();

        if (!pending) {
            return;
        }

        this.performDelete(pending.id, true);
    }

    cancelDelete(): void {
        if (this.deleting()) {
            return;
        }

        this.pendingDeletion.set(null);
        this.cdr.markForCheck();
    }

    private performDelete(id: string, cascade: boolean): void {
        this.mensaje.set('');
        this.deleting.set(true);
        this.cdr.markForCheck();

        this.brandService.deleteBrand(id).subscribe({
            next: () => {
                this.deleting.set(false);
                this.pendingDeletion.set(null);
                this.mensaje.set(
                    cascade
                        ? 'Marca eliminada. También se desactivaron sus productos y variantes.'
                        : 'Marca eliminada correctamente.'
                );
                this.loadBrands();
                this.cdr.markForCheck();
            },
            error: (error) => {
                this.deleting.set(false);
                this.pendingDeletion.set(null);
                this.mensaje.set(this.resolveError(error, 'No se pudo eliminar la marca.'));
                this.cdr.markForCheck();
            }
        });
    }

    private resolveError(error: any, fallback: string): string {
        if (typeof error?.error === 'string' && error.error.trim()) {
            return error.error;
        }

        return error?.error?.message || fallback;
    }

    loadInactiveBrands(): void {
        this.brandService.getInactiveBrands().subscribe(data => {
            this.inactiveBrands.set(data);
            this.inactiveLoaded.set(true);
            this.cdr.markForCheck();
        });
    }

    toggleInactiveBrands(): void {
        this.mostrarInactivas.update(valor => !valor);

        if (this.mostrarInactivas()) {
            this.loadInactiveBrands();
        }

        this.cdr.markForCheck();
    }

    async activateBrand(id: string): Promise<void> {
        const confirmar = await this.modal.confirm({
            title: 'Activar marca',
            message: '¿Querés volver a activar esta marca?',
            confirmLabel: 'Activar',
            cancelLabel: 'Cancelar',
            variant: 'confirm'
        });

        if (!confirmar) return;

        this.brandService.activateBrand(id).subscribe({
            next: () => {
                this.mensaje.set('Marca activada correctamente');
                this.loadBrands();
                this.loadInactiveBrands();
                this.cdr.markForCheck();
            },
            error: () => {
                this.mensaje.set('No se pudo activar la marca');
                this.cdr.markForCheck();
            }
        });
    }
}
