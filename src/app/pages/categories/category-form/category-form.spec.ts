import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { CategoryService } from '../../../services/category.service';
import { CategoryForm } from './category-form';

describe('CategoryForm', () => {
  let fixture: ComponentFixture<CategoryForm>;
  let component: CategoryForm;
  let service: Record<string, ReturnType<typeof vi.fn>>;
  let router: Router;

  const configure = async (id: string | null = null) => {
    service = {
      getCategoryById: vi.fn().mockReturnValue(of({ id: 'e1', name: 'Existente', contact: 'c', active: true })),
      addCategory: vi.fn().mockReturnValue(of({})),
      updateCategory: vi.fn().mockReturnValue(of({}))
    };

    await TestBed.configureTestingModule({
      imports: [CategoryForm],
      providers: [
        provideRouter([]),
        { provide: CategoryService, useValue: service },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap(id ? { id } : {}) } } }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(CategoryForm);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  };

  const fill = () => {
    (component as any).category.name = 'Nuevo';
    (component as any).category.contact = 'contacto';
  };

  it('creates and goes back to the list', async () => {
    await configure();
    fill();

    component.saveCategory();

    expect(service['addCategory']).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/management/categories']);
  });

  it('does not send an empty form and says why', async () => {
    await configure();
    (component as any).category.name = '   ';

    component.saveCategory();

    expect(service['addCategory']).not.toHaveBeenCalled();
    expect(component.errorMessage).not.toBe('');
  });

  it('shows the backend reason on a duplicated name and stays on the form', async () => {
    await configure();
    fill();
    service['addCategory'].mockReturnValue(throwError(() => ({ status: 409, error: 'Ya existe.' })));

    component.saveCategory();

    expect(component.errorMessage).toBe('Ya existe.');
    expect(router.navigate).not.toHaveBeenCalled();
    expect(component.saving).toBe(false);
  });

  it('loads the item and updates it in edit mode', async () => {
    await configure('e1');

    expect(component.editMode).toBe(true);
    expect((component as any).category.name).toBe('Existente');

    component.saveCategory();

    expect(service['updateCategory']).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/management/categories']);
  });

  it('reports a failure loading the item', async () => {
    await configure();
    service['getCategoryById'].mockReturnValue(throwError(() => ({ status: 404, error: 'No existe.' })));

    (component as any).loadCategory('zzz');

    expect(component.errorMessage).toBe('No existe.');
  });
});
