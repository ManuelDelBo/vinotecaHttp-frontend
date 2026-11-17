import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable } from 'rxjs';
import { ActivatedRoute, Router } from '@angular/router';
import { CategoryService } from '../../../services/category.service';
import { Category } from '../../../models/category';
import { apiErrorMessage } from '../../../shared/validation/api-error';

@Component({
    imports: [FormsModule],
    selector: 'app-category-form',
    styleUrl: './category-form.css',
    templateUrl: './category-form.html',
})
export class CategoryForm implements OnInit {

    category: Category = {
        id: '',
        name: '',
        active: true
    };

    editMode = false;
    errorMessage = '';
    saving = false;

    constructor(
        private categoryService: CategoryService,
        private route: ActivatedRoute,
        private router: Router,
        private changeDetector: ChangeDetectorRef
    ) {}

    ngOnInit(): void {
        const id = this.route.snapshot.paramMap.get('id');

        if (id) {
            this.editMode = true;
            this.loadCategory(id);
        }
    }

    loadCategory(id: string): void {
        this.categoryService.getCategoryById(id).subscribe({
            next: data => {
                this.category = data;
                this.changeDetector.markForCheck();
            },
            error: error => {
                this.errorMessage = apiErrorMessage(error, 'No se pudo cargar el categoría.');
                this.changeDetector.markForCheck();
            }
        });
    }

    saveCategory(): void {
        if (this.saving) return;

        if (!this.category.name.trim()) {
            this.errorMessage = 'Ingresá el nombre de la categoría.';
            return;
        }

        this.errorMessage = '';
        this.saving = true;

        const request: Observable<unknown> = this.editMode
            ? this.categoryService.updateCategory(this.category)
            : this.categoryService.addCategory(this.category);

        request.subscribe({
            next: () => {
                this.saving = false;
                this.router.navigate(['/management/categories']);
            },
            error: error => {
                this.saving = false;
                this.errorMessage = apiErrorMessage(
                    error,
                    'No se pudo guardar el categoría. Intentá nuevamente.'
                );
                this.changeDetector.markForCheck();
            }
        });
    }

    cancel(): void {
        this.router.navigate(['/management/categories']);
    }
}
