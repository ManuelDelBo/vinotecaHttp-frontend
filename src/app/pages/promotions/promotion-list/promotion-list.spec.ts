import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';

import { Page } from '../../../models/page';
import { Promotion } from '../../../models/promotion';
import { AuthService } from '../../../services/auth.service';
import { CampaignService } from '../../../services/campaign.service';
import { PromotionService } from '../../../services/promotion.service';
import { campaignFixture, httpError, pageOf, promotionFixture } from '../../../testing/campaign-fixtures';
import { PromotionList } from './promotion-list';

const CAMPAIGN_ID = '11111111-2222-4333-8444-555555555555';

const ALL = { active: null, campaignId: null, independent: null };
const FIRST = { page: 0, size: 20 };

describe('PromotionList', () => {
    let fixture: ComponentFixture<PromotionList>;
    let component: any;
    let service: Record<string, ReturnType<typeof vi.fn>>;
    let campaigns: Record<string, ReturnType<typeof vi.fn>>;
    let permissions: string[];
    let query: Record<string, string>;
    let navigate: ReturnType<typeof vi.fn>;

    const root = (): HTMLElement => fixture.nativeElement;
    const text = (): string => (root().textContent ?? '').replace(/\s+/g, ' ');
    const chip = (label: string): HTMLButtonElement =>
        Array.from(root().querySelectorAll<HTMLButtonElement>('.chip')).find(button => button.textContent?.trim() === label)!;
    const select = (): HTMLSelectElement => root().querySelector('select')!;
    const hrefs = (): string[] => Array.from(root().querySelectorAll('article a')).map(link => link.getAttribute('href') ?? '');

    const create = async () => {
        await TestBed.configureTestingModule({
            imports: [PromotionList],
            providers: [
                provideRouter([]),
                { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
                { provide: PromotionService, useValue: service },
                { provide: CampaignService, useValue: campaigns },
                { provide: AuthService, useValue: { hasPermission: (permission: string) => permissions.includes(permission) } }
            ]
        }).compileComponents();

        navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true) as unknown as ReturnType<typeof vi.fn>;

        fixture = TestBed.createComponent(PromotionList);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    };

    beforeEach(() => {
        permissions = ['PROMOTION_CREATE', 'PROMOTION_READ', 'PROMOTION_LIST', 'PROMOTION_UPDATE', 'CAMPAIGN_LIST', 'CAMPAIGN_READ'];
        query = {};
        service = {
            list: vi.fn().mockReturnValue(of(pageOf([
                promotionFixture({ id: 'p1', name: '2x1 de fin de semana' }),
                promotionFixture({
                    id: 'p2', name: 'Liquidación', type: 'PERCENT_OFF', detail: '20 %', active: false, status: 'INACTIVE',
                    campaignId: null, campaignName: null, campaignSlug: null,
                    variants: [], scopes: [{ type: 'CATEGORY', targetId: 'cat1', targetName: 'Tintos' }]
                })
            ])))
        };
        campaigns = {
            list: vi.fn().mockReturnValue(of(pageOf([
                campaignFixture({ id: 'c1', name: 'Hot Sale' }),
                campaignFixture({ id: 'c2', name: 'Navidad', active: false, status: 'INACTIVE' })
            ])))
        };
    });

    describe('loading', () => {
        it('loads the first page, newest first, with no filters', async () => {
            await create();

            expect(service['list']).toHaveBeenCalledTimes(1);
            expect(service['list']).toHaveBeenCalledWith(ALL, FIRST);
            expect(root().querySelectorAll('article')).toHaveLength(2);
        });

        it('shows a loading message until the first answer arrives', async () => {
            const pending = new Subject<Page<Promotion>>();
            service['list'].mockReturnValue(pending);
            await create();

            expect(text()).toContain('Cargando promociones');

            pending.next(pageOf([promotionFixture()]));
            fixture.detectChanges();

            expect(text()).not.toContain('Cargando promociones');
            expect(root().querySelectorAll('article')).toHaveLength(1);
        });

        it('shows name, type, state, dates, campaign and scopes of each promotion', async () => {
            await create();

            const [first, second] = Array.from(root().querySelectorAll('article')).map(card => (card.textContent ?? '').replace(/\s+/g, ' '));

            expect(first).toContain('2x1 de fin de semana');
            expect(first).toContain('Llevá X y pagá Y (2x1, 3x2) · 2x1');
            expect(first).toContain('Aplicándose');
            expect(first).toContain('05/12/2026 00:00 → 07/12/2026 23:59');
            expect(first).toContain('Hot Sale');
            expect(first).toContain('1 variante');

            expect(second).toContain('Liquidación');
            expect(second).toContain('Porcentaje de descuento · 20 %');
            expect(second).toContain('Inactiva');
            expect(second).toContain('Independiente');
            expect(second).toContain('1 categoría');
        });

        it('says when a promotion has nothing associated yet', async () => {
            service['list'].mockReturnValue(of(pageOf([promotionFixture({ variants: [], scopes: [], campaignId: null, campaignName: null })])));
            await create();

            expect(text()).toContain('Sin variantes ni alcances');
        });

        it.each([
            ['SCHEDULED', 'Programada'],
            ['EXPIRED', 'Vencida'],
            ['INACTIVE', 'Inactiva']
        ] as const)('shows the %s state as "%s"', async (status, label) => {
            service['list'].mockReturnValue(of(pageOf([promotionFixture({ status, active: status !== 'INACTIVE' })])));
            await create();

            expect(text()).toContain(label);
        });
    });

    describe('effective state with the campaign', () => {
        it('explains that an active promotion is not applied while its campaign is not published', async () => {
            service['list'].mockReturnValue(of(pageOf([promotionFixture({ campaignId: 'c2', campaignName: 'Navidad' })])));
            await create();

            expect(text()).toContain('Activa, no se aplica');
            expect(text()).toContain('La campaña «Navidad» no está publicada.');
        });

        it('says the campaign was not verified when the campaigns cannot be consulted (no permission)', async () => {
            permissions = permissions.filter(permission => permission !== 'CAMPAIGN_LIST');
            await create();

            expect(campaigns['list']).not.toHaveBeenCalled();
            expect(text()).toContain('Activa (campaña sin verificar)');
            expect(select().querySelectorAll('option')).toHaveLength(2);
        });

        it('keeps listing the promotions when the campaigns fail to load', async () => {
            campaigns['list'].mockReturnValue(throwError(() => httpError(500, 'Falla')));
            await create();

            expect(root().querySelectorAll('article')).toHaveLength(2);
            expect(text()).not.toContain('Falla');
            expect(text()).toContain('Activa (campaña sin verificar)');
        });

        it('offers the campaigns in the selector', async () => {
            await create();

            const options = Array.from(select().querySelectorAll('option')).map(option => option.textContent?.trim());

            expect(options).toEqual(['Todas las promociones', 'Independientes (sin campaña)', 'Campaña: Hot Sale', 'Campaña: Navidad']);
        });

        it('warns when there are more campaigns than the selector offers', async () => {
            campaigns['list'].mockReturnValue(of(pageOf([campaignFixture({ id: 'c1' })], { totalElements: 150, totalPages: 2 })));
            await create();

            expect(text()).toContain('El selector muestra las primeras campañas');
        });
    });

    describe('pagination', () => {
        it('asks the backend for another page or size, keeping the filters', async () => {
            service['list'].mockReturnValue(of(pageOf([promotionFixture()], { totalElements: 45, totalPages: 3 })));
            await create();
            component.setStateFilter('active');
            service['list'].mockClear();

            component.goToPage(2);
            expect(service['list']).toHaveBeenLastCalledWith({ ...ALL, active: true }, { page: 2, size: 20 });

            component.changeSize(50);
            expect(service['list']).toHaveBeenLastCalledWith({ ...ALL, active: true }, { page: 0, size: 50 });
        });

        it('renders the paginator with the totals', async () => {
            service['list'].mockReturnValue(of(pageOf([promotionFixture()], { totalElements: 45, totalPages: 3 })));
            await create();

            expect(root().querySelector('app-paginator')).not.toBeNull();
            expect(text()).toContain('45');
        });

        it('goes back to the last page when the one asked for no longer exists', async () => {
            service['list'].mockReturnValue(of(pageOf([promotionFixture()], { totalElements: 21, totalPages: 2 })));
            await create();
            service['list'].mockClear();
            service['list'].mockReturnValueOnce(of(pageOf([], { page: 5, totalElements: 21, totalPages: 2 })));

            component.goToPage(5);

            expect(service['list']).toHaveBeenLastCalledWith(ALL, { page: 1, size: 20 });
            expect(service['list']).toHaveBeenCalledTimes(2);
        });

        it('returns to the first page when a filter changes', async () => {
            service['list'].mockReturnValue(of(pageOf([promotionFixture()], { totalElements: 45, totalPages: 3 })));
            await create();
            component.goToPage(2);

            component.setStateFilter('inactive');

            expect(service['list']).toHaveBeenLastCalledWith({ ...ALL, active: false }, FIRST);
        });
    });

    describe('filters (only the ones the backend supports)', () => {
        it('has "Todas" pressed by default', async () => {
            await create();

            expect(chip('Todas').getAttribute('aria-pressed')).toBe('true');
            expect(chip('Activas').getAttribute('aria-pressed')).toBe('false');
            expect(root().textContent).not.toContain('Quitar filtros');
        });

        it('filters active ones', async () => {
            await create();
            chip('Activas').click();

            expect(service['list']).toHaveBeenLastCalledWith({ ...ALL, active: true }, FIRST);
        });

        it('filters inactive ones', async () => {
            await create();
            chip('Inactivas').click();

            expect(service['list']).toHaveBeenLastCalledWith({ ...ALL, active: false }, FIRST);
        });

        it('goes back to all', async () => {
            await create();
            chip('Activas').click();
            fixture.detectChanges();
            chip('Todas').click();

            expect(service['list']).toHaveBeenLastCalledWith(ALL, FIRST);
        });

        it('filters the independent promotions', async () => {
            await create();
            select().value = 'independent';
            select().dispatchEvent(new Event('change'));

            expect(service['list']).toHaveBeenLastCalledWith({ active: null, campaignId: null, independent: true }, FIRST);
        });

        it('filters the promotions of a campaign chosen in the selector', async () => {
            await create();
            select().value = 'c1';
            select().dispatchEvent(new Event('change'));

            expect(service['list']).toHaveBeenLastCalledWith({ active: null, campaignId: 'c1', independent: null }, FIRST);
        });

        it('does not repeat the request when the same option is chosen again', async () => {
            await create();
            service['list'].mockClear();

            component.setStateFilter('all');
            component.setOrigin('');

            expect(service['list']).not.toHaveBeenCalled();
        });

        it('combines activation and campaign', async () => {
            await create();
            component.setStateFilter('active');
            component.setOrigin('c1');

            expect(service['list']).toHaveBeenLastCalledWith({ active: true, campaignId: 'c1', independent: null }, FIRST);
        });

        it('combines activation and independent', async () => {
            await create();
            component.setOrigin('independent');
            component.setStateFilter('inactive');

            expect(service['list']).toHaveBeenLastCalledWith({ active: false, campaignId: null, independent: true }, FIRST);
        });

        it('replaces the campaign by "independent" instead of sending both', async () => {
            await create();
            component.setOrigin('c1');
            component.setOrigin('independent');

            expect(service['list']).toHaveBeenLastCalledWith({ active: null, campaignId: null, independent: true }, FIRST);
        });

        it('removes every filter at once', async () => {
            await create();
            component.setStateFilter('active');
            component.setOrigin('c1');
            fixture.detectChanges();

            const clear = Array.from(root().querySelectorAll('button')).find(button => button.textContent?.includes('Quitar filtros'))!;
            clear.click();

            expect(service['list']).toHaveBeenLastCalledWith(ALL, FIRST);
            expect(component.stateFilter()).toBe('all');
            expect(component.origin()).toBe('');
        });

        it('never filters locally: it always shows what the backend returned', async () => {
            service['list'].mockReturnValue(of(pageOf([promotionFixture({ id: 'x', status: 'EXPIRED' })])));
            await create();
            component.setStateFilter('active');

            expect(root().querySelectorAll('article')).toHaveLength(1);
        });
    });

    describe('empty and error states', () => {
        it('shows an empty state when there are no promotions at all', async () => {
            service['list'].mockReturnValue(of(pageOf([])));
            await create();

            expect(text()).toContain('Todavía no hay promociones.');
            expect(root().querySelector('app-paginator')).toBeNull();
        });

        it('shows another empty state when the filters leave nothing', async () => {
            service['list'].mockReturnValue(of(pageOf([])));
            query = { active: 'true' };
            await create();

            expect(text()).toContain('No hay promociones con estos filtros.');
            expect(text()).toContain('Quitar filtros');
        });

        it('shows the backend message and a retry on error, and retries', async () => {
            service['list'].mockReturnValue(throwError(() => httpError(500, 'Falla del servidor')));
            await create();

            expect(text()).toContain('Falla del servidor');
            expect(root().querySelector('[role="alert"]')).not.toBeNull();
            expect(root().querySelectorAll('article')).toHaveLength(0);

            service['list'].mockReturnValue(of(pageOf([promotionFixture()])));
            Array.from(root().querySelectorAll('button')).find(button => button.textContent?.includes('Reintentar'))!.click();
            fixture.detectChanges();

            expect(text()).not.toContain('Falla del servidor');
            expect(root().querySelectorAll('article')).toHaveLength(1);
        });

        it('uses a generic message when the error has no text', async () => {
            service['list'].mockReturnValue(throwError(() => ({ status: 0 })));
            await create();

            expect(text()).toContain('No se pudieron cargar las promociones.');
        });
    });

    describe('navigation and permissions', () => {
        it('links each promotion to its detail and to its edition, and its campaign to the campaign detail', async () => {
            await create();

            expect(hrefs()).toEqual([
                '/management/campaigns/c1', '/management/promotions/p1', '/management/promotions/p1/edit',
                '/management/promotions/p2', '/management/promotions/p2/edit'
            ]);
        });

        it('offers creating a promotion', async () => {
            await create();

            expect(root().querySelector('a.btn[href="/management/promotions/new"]')?.textContent).toContain('Nueva promoción');
        });

        it('hides edit and create without those permissions, and keeps the detail', async () => {
            permissions = ['PROMOTION_LIST', 'PROMOTION_READ', 'CAMPAIGN_LIST'];
            await create();

            expect(text()).toContain('Ver detalle');
            expect(text()).not.toContain('Editar');
            expect(text()).not.toContain('Nueva promoción');
            expect(hrefs()).not.toContain('/management/campaigns/c1');
            expect(text()).toContain('Hot Sale');
        });

        it('hides the detail without PROMOTION_READ', async () => {
            permissions = ['PROMOTION_LIST', 'PROMOTION_UPDATE'];
            await create();

            expect(text()).not.toContain('Ver detalle');
            expect(text()).toContain('Editar');
        });

        it('has no activation buttons here (they belong to the detail)', async () => {
            await create();

            const buttons = Array.from(root().querySelectorAll('article button'));

            expect(buttons).toHaveLength(0);
        });
    });

    describe('stale answers', () => {
        it('ignores an older answer that arrives after a newer one', async () => {
            const old = new Subject<Page<Promotion>>();
            const recent = new Subject<Page<Promotion>>();
            await create();
            service['list'].mockReturnValueOnce(old).mockReturnValueOnce(recent);

            component.setStateFilter('active');
            component.setStateFilter('inactive');

            recent.next(pageOf([promotionFixture({ id: 'new', name: 'Respuesta nueva' })]));
            old.next(pageOf([promotionFixture({ id: 'old', name: 'Respuesta vieja' })]));
            fixture.detectChanges();

            expect(text()).toContain('Respuesta nueva');
            expect(text()).not.toContain('Respuesta vieja');
            expect(component.loading()).toBe(false);
        });

        it('ignores an older error too', async () => {
            const old = new Subject<Page<Promotion>>();
            await create();
            service['list'].mockReturnValueOnce(old).mockReturnValueOnce(of(pageOf([promotionFixture({ name: 'Vigente' })])));

            component.setStateFilter('active');
            component.setStateFilter('inactive');
            old.error(httpError(500, 'Error viejo'));
            fixture.detectChanges();

            expect(text()).toContain('Vigente');
            expect(text()).not.toContain('Error viejo');
        });

        it('keeps showing the previous results while the next page loads', async () => {
            await create();
            service['list'].mockReturnValueOnce(new Subject<Page<Promotion>>());

            component.goToPage(1);
            fixture.detectChanges();

            expect(root().querySelectorAll('article')).toHaveLength(2);
            expect(root().querySelector('.cards')?.getAttribute('aria-busy')).toBe('true');
        });
    });

    describe('url', () => {
        it('writes the filters and the page in the url, leaving out the defaults', async () => {
            await create();

            expect(navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
                replaceUrl: true,
                queryParamsHandling: 'merge',
                queryParams: { active: null, campaignId: null, independent: null, page: null, size: null }
            }));

            component.setStateFilter('active');
            expect(navigate.mock.lastCall![1].queryParams).toEqual({ active: 'true', campaignId: null, independent: null, page: null, size: null });

            component.setOrigin('c1');
            expect(navigate.mock.lastCall![1].queryParams).toEqual({ active: 'true', campaignId: 'c1', independent: null, page: null, size: null });

            component.setOrigin('independent');
            expect(navigate.mock.lastCall![1].queryParams).toEqual({ active: 'true', campaignId: null, independent: 'true', page: null, size: null });

            component.setStateFilter('inactive');
            expect(navigate.mock.lastCall![1].queryParams.active).toBe('false');

            component.goToPage(3);
            component.changeSize(50);
            expect(navigate.mock.lastCall![1].queryParams).toMatchObject({ page: null, size: 50 });
            component.goToPage(2);
            expect(navigate.mock.lastCall![1].queryParams).toMatchObject({ page: 2, size: 50 });
        });

        it('restores the filters, the campaign, the page and the size from the url', async () => {
            query = { active: 'true', campaignId: CAMPAIGN_ID, page: '2', size: '50' };
            await create();

            expect(service['list']).toHaveBeenCalledTimes(1);
            expect(service['list']).toHaveBeenCalledWith({ active: true, campaignId: CAMPAIGN_ID, independent: null }, { page: 2, size: 50 });
            expect(chip('Activas').getAttribute('aria-pressed')).toBe('true');
            expect(text()).toContain('Campaña seleccionada');
        });

        it('restores independent promotions and inactive ones', async () => {
            query = { active: 'false', independent: 'true' };
            await create();

            expect(service['list']).toHaveBeenCalledWith({ active: false, campaignId: null, independent: true }, FIRST);
            expect(select().value).toBe('independent');
        });

        it('names the campaign in the selector once the campaigns arrive', async () => {
            campaigns['list'].mockReturnValue(of(pageOf([campaignFixture({ id: CAMPAIGN_ID, name: 'Verano' })])));
            query = { campaignId: CAMPAIGN_ID };
            await create();

            expect(select().value).toBe(CAMPAIGN_ID);
            expect(text()).toContain('Campaña: Verano');
            expect(text()).not.toContain('Campaña seleccionada');
        });

        it('lets the campaign win over independent when both come in the url', async () => {
            query = { campaignId: CAMPAIGN_ID, independent: 'true' };
            await create();

            expect(service['list']).toHaveBeenCalledWith({ active: null, campaignId: CAMPAIGN_ID, independent: null }, FIRST);
        });

        it('ignores nonsense in the url', async () => {
            query = { active: 'maybe', campaignId: 'no-es-un-uuid', independent: 'si', page: '-3', size: '7' };
            await create();

            expect(service['list']).toHaveBeenCalledWith(ALL, FIRST);

            TestBed.resetTestingModule();
            query = { page: 'abc', size: 'abc' };
            await create();

            expect(service['list']).toHaveBeenLastCalledWith(ALL, FIRST);
        });
    });
});
