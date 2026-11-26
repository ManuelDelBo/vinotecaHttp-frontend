import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { BrandService } from '../../../services/brand.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { BrandForm } from './brand-form';

describe('BrandForm', () => {
  let fixture: ComponentFixture<BrandForm>;
  let component: BrandForm;
  let service: Record<string, ReturnType<typeof vi.fn>>;
  let modal: { success: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };
  let router: Router;

  const configure = async (id: string | null = null) => {
    service = {
      getBrandById: vi.fn().mockReturnValue(of({ id: 'b1', name: 'Existente', active: true })),
      addBrand: vi.fn().mockReturnValue(of({})),
      updateBrand: vi.fn().mockReturnValue(of({}))
    };
    modal = { success: vi.fn().mockResolvedValue(true), error: vi.fn().mockResolvedValue(true) };

    await TestBed.configureTestingModule({
      imports: [BrandForm],
      providers: [
        provideRouter([]),
        { provide: BrandService, useValue: service },
        { provide: ModalService, useValue: modal },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap(id ? { id } : {}) } } }
      ]
    }).compileComponents();

    router = TestBed.inject(Router);
    vi.spyOn(router, 'navigate').mockResolvedValue(true);

    fixture = TestBed.createComponent(BrandForm);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  };

  it('creates a brand, confirms and goes back to the list', async () => {
    await configure();
    component.brand.name = 'Nueva';

    component.saveBrand();
    await fixture.whenStable();

    expect(service['addBrand']).toHaveBeenCalled();
    expect(modal.success).toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/management/brands']);
  });

  it('does not send a blank name', async () => {
    await configure();
    component.brand.name = '   ';

    component.saveBrand();

    expect(service['addBrand']).not.toHaveBeenCalled();
    expect(modal.error).toHaveBeenCalled();
  });

  it('shows the backend reason when the creation fails', async () => {
    await configure();
    component.brand.name = 'Repetida';
    service['addBrand'].mockReturnValue(throwError(() => ({ status: 409, error: 'La marca ya existe.' })));

    component.saveBrand();

    expect(modal.error).toHaveBeenCalledWith('No se pudo crear la marca', 'La marca ya existe.');
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('loads and updates in edit mode, and reports a failed update', async () => {
    await configure('b1');
    expect(component.brand.name).toBe('Existente');

    service['updateBrand'].mockReturnValue(throwError(() => ({ status: 500 })));
    component.saveBrand();
    expect(modal.error).toHaveBeenCalledWith('No se pudo actualizar la marca', 'Intentá nuevamente en unos instantes.');

    service['updateBrand'].mockReturnValue(of({}));
    component.saveBrand();
    await fixture.whenStable();
    expect(router.navigate).toHaveBeenCalledWith(['/management/brands']);
  });
});
