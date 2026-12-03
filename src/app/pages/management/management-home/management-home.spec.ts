import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { AuthService } from '../../../services/auth.service';
import { ManagementHome } from './management-home';

describe('ManagementHome', () => {
  let component: ManagementHome;
  let fixture: ComponentFixture<ManagementHome>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ManagementHome],
    }).compileComponents();

    fixture = TestBed.createComponent(ManagementHome);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('ManagementHome cards for campaigns and promotions', () => {
  const render = async (permissions: string[], roles: string[] = ['ROLE_EMPLOYEE']) => {
    await TestBed.configureTestingModule({
      imports: [ManagementHome],
      providers: [
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            hasRole: (role: string) => roles.includes(role),
            hasAnyPermission: (wanted: string[]) => wanted.some(permission => permissions.includes(permission))
          }
        }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(ManagementHome);
    fixture.detectChanges();
    await fixture.whenStable();

    return (fixture.nativeElement.textContent as string).replace(/\s+/g, ' ');
  };

  it('shows both cards to someone with the list permissions', async () => {
    const text = await render(['CAMPAIGN_LIST', 'PROMOTION_LIST']);

    expect(text).toContain('Campañas');
    expect(text).toContain('Promociones');
  });

  it('shows only the card the person has permissions for', async () => {
    const text = await render(['PROMOTION_LIST']);

    expect(text).toContain('Promociones');
    expect(text).not.toContain('Campañas');
  });

  it('shows neither without the permissions', async () => {
    const text = await render(['PRODUCT_LIST']);

    expect(text).not.toContain('Campañas');
    expect(text).not.toContain('Promociones');
  });
});
