import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import { SupplierService } from '../../../services/supplier.service';
import { Supplier } from '../../../models/supplier';
import { apiErrorMessage } from '../../../shared/validation/api-error';

@Component({
    imports: [FormsModule],
    selector: 'app-supplier-form',
    styleUrl: './supplier-form.css',
    templateUrl: './supplier-form.html',
})
export class SupplierForm implements OnInit {

    supplier: Supplier = {
        id: '',
        name: '',
        contact: '',
        active: true
    };

    editMode = false;
    errorMessage = '';
    saving = false;

    constructor(
        private supplierService: SupplierService,
        private route: ActivatedRoute,
        private router: Router,
        private changeDetector: ChangeDetectorRef
    ) {}

    ngOnInit(): void {
        const id = this.route.snapshot.paramMap.get('id');

        if (id) {
            this.editMode = true;
            this.loadSupplier(id);
        }
    }

    loadSupplier(id: string): void {
        this.supplierService.getSupplierById(id).subscribe({
            next: data => {
                this.supplier = data;
                this.changeDetector.markForCheck();
            },
            error: error => {
                this.errorMessage = apiErrorMessage(error, 'No se pudo cargar el proveedor.');
                this.changeDetector.markForCheck();
            }
        });
    }

    saveSupplier(): void {
        if (this.saving) return;

        if (!this.supplier.name.trim() || !this.supplier.contact.trim()) {
            this.errorMessage = 'Ingresá el nombre y el contacto del proveedor.';
            return;
        }

        this.errorMessage = '';
        this.saving = true;

        const request: Observable<unknown> = this.editMode
            ? this.supplierService.updateSupplier(this.supplier)
            : this.supplierService.addSupplier(this.supplier);

        request.subscribe({
            next: () => {
                this.saving = false;
                this.router.navigate(['/management/suppliers']);
            },
            error: error => {
                this.saving = false;
                this.errorMessage = apiErrorMessage(
                    error,
                    'No se pudo guardar el proveedor. Intentá nuevamente.'
                );
                this.changeDetector.markForCheck();
            }
        });
    }

    cancel(): void {
        this.router.navigate(['/management/suppliers']);
    }
}
