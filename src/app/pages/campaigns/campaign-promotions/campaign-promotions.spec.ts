import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { Campaign } from '../../../models/campaign';
import { AuthService } from '../../../services/auth.service';
import { PromotionService } from '../../../services/promotion.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { ToastService } from '../../../shared/toast/toast.service';
import { campaignFixture, httpError, pageOf, promotionFixture } from '../../../testing/campaign-fixtures';
import { CampaignPromotions } from './campaign-promotions';

describe('CampaignPromotions', () => {
    let fixture: ComponentFixture<CampaignPromotions>;
    let component: any;
    let service: Record<string, ReturnType<typeof vi.fn>>;
    let modal: { confirm: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };
    let toast: { show: ReturnType<typeof vi.fn> };
    let permissions: string[];
    let changed: number;

    const text = (): string => ((fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');

    const create = async (campaign: Campaign = campaignFixture()) => {
        await TestBed.configureTestingModule({
            imports: [CampaignPromotions],
            providers: [
                provideRouter([]),
                { provide: PromotionService, useValue: service },
                { provide: ModalService, useValue: modal },
                { provide: ToastService, useValue: toast },
                { provide: AuthService, useValue: { hasPermission: (permission: string) => permissions.includes(permission) } }
            ]
        }).compileComponents();

        fixture = TestBed.createComponent(CampaignPromotions);
        component = fixture.componentInstance;
        component.changed.subscribe(() => changed++);
        fixture.componentRef.setInput('campaign', campaign);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    };

    beforeEach(() => {
        changed = 0;
        permissions = ['PROMOTION_LIST', 'PROMOTION_UPDATE'];
        service = {
            list: vi.fn().mockImplementation((filters: any) => of(filters.independent
                ? pageOf([promotionFixture({ id: 'p9', name: 'Suelta', campaignId: null, campaignName: null, campaignSlug: null })])
                : pageOf([promotionFixture({ id: 'p1', name: '2x1 de fin de semana' })]))),
            detachFromCampaign: vi.fn().mockReturnValue(of(promotionFixture({ id: 'p1', campaignId: null }))),
            assignToCampaign: vi.fn().mockReturnValue(of(promotionFixture({ id: 'p9' })))
        };
        modal = { confirm: vi.fn().mockResolvedValue(true), error: vi.fn().mockResolvedValue(true) };
        toast = { show: vi.fn() };
    });

    it('lists the promotions of this campaign only', async () => {
        await create();

        expect(service['list']).toHaveBeenCalledWith({ campaignId: 'c1' }, { page: 0, size: 10 });
        expect(text()).toContain('2x1 de fin de semana');
        expect(text()).toContain('Llevá X y pagá Y');
    });

    it('shows an empty state that explains why the campaign cannot be published', async () => {
        service['list'].mockReturnValue(of(pageOf([])));
        await create();

        expect(text()).toContain('todavía no tiene promociones');
        expect(text()).toContain('no se puede publicar');
    });

    describe('editing and publication notice', () => {
        const notice = 'todavía no se muestra en la tienda';
        const serve = (...items: Parameters<typeof promotionFixture>[0][]) =>
            service['list'].mockReturnValue(of(pageOf(items.map(item => promotionFixture(item)))));
        const editLink = () => fixture.nativeElement.querySelector('a[href*="/edit"]') as HTMLAnchorElement | null;

        it('offers to edit an expired promotion and comes back to the campaign', async () => {
            serve({ id: 'p1', status: 'EXPIRED' });
            await create();

            expect(editLink()!.getAttribute('href'))
                .toBe('/management/promotions/p1/edit?returnUrl=%2Fmanagement%2Fcampaigns%2Fc1');
        });

        it('hides the edit link without permission to update', async () => {
            permissions = ['PROMOTION_LIST'];
            await create();

            expect(editLink()).toBeNull();
        });

        it('warns when the published campaign has no active and current promotion', async () => {
            serve({ id: 'p1', status: 'EXPIRED' }, { id: 'p2', status: 'INACTIVE', active: false });
            await create(campaignFixture({ status: 'ACTIVE' }));

            expect(text()).toContain(notice);
        });

        it('does not warn when one promotion applies, or while the campaign is not current', async () => {
            serve({ id: 'p1', status: 'EXPIRED' }, { id: 'p2' });
            await create(campaignFixture({ status: 'ACTIVE' }));
            expect(text()).not.toContain(notice);

            TestBed.resetTestingModule();
            serve({ id: 'p1', status: 'INACTIVE', active: false });
            await create(campaignFixture({ status: 'EXPIRED' }));
            expect(text()).not.toContain(notice);
        });
    });

    describe('active versus really applying', () => {
        it('shows "Aplicándose" when the promotion and its campaign are in force', async () => {
            await create(campaignFixture({ status: 'ACTIVE' }));

            expect(text()).toContain('Aplicándose');
            expect(text()).not.toContain('no se aplica');
        });

        it('shows "Activa, no se aplica" with the reason when the campaign is not published', async () => {
            await create(campaignFixture({ status: 'INACTIVE', active: false }));

            expect(text()).toContain('Activa, no se aplica');
            expect(text()).toContain('no está publicada');
        });

        it('says the campaign did not start or has ended', async () => {
            await create(campaignFixture({ status: 'SCHEDULED' }));
            expect(text()).toContain('todavía no empezó');

            fixture.componentRef.setInput('campaign', campaignFixture({ status: 'EXPIRED' }));
            fixture.detectChanges();
            expect(text()).toContain('ya terminó');
        });

        it('follows the campaign when it is published afterwards', async () => {
            await create(campaignFixture({ status: 'INACTIVE', active: false }));
            expect(text()).toContain('Activa, no se aplica');

            fixture.componentRef.setInput('campaign', campaignFixture({ status: 'ACTIVE' }));
            fixture.detectChanges();

            expect(text()).toContain('Aplicándose');
            // No se vuelven a pedir las promociones por cambiar el estado de la campaña
            expect(service['list']).toHaveBeenCalledTimes(1);
        });
    });

    describe('removing a promotion from the campaign', () => {
        it('explains it is not deleted nor deactivated, detaches it and refreshes', async () => {
            await create();

            await component.detach(component.current().items[0]);

            expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({
                detail: expect.stringContaining('no se elimina ni se desactiva')
            }));
            expect(service['detachFromCampaign']).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }));
            expect(toast.show).toHaveBeenCalledWith(expect.objectContaining({ detail: 'Sigue existiendo como promoción independiente.' }));
            expect(changed).toBe(1);
            expect(service['list']).toHaveBeenCalledTimes(2);
        });

        it('does nothing when cancelled', async () => {
            modal.confirm.mockResolvedValue(false);
            await create();

            await component.detach(component.current().items[0]);

            expect(service['detachFromCampaign']).not.toHaveBeenCalled();
            expect(changed).toBe(0);
        });

        it('shows the backend error and keeps the list as it was', async () => {
            service['detachFromCampaign'].mockReturnValue(throwError(() => httpError(409, 'No se pudo.')));
            await create();

            await component.detach(component.current().items[0]);

            expect(modal.error).toHaveBeenCalledWith('No se pudo quitar la promoción', 'No se pudo.');
            expect(changed).toBe(0);
            expect(component.busyId()).toBeNull();
        });

        it('hides the button from someone who cannot update promotions', async () => {
            permissions = ['PROMOTION_LIST'];
            await create();

            expect(text()).not.toContain('Quitar de la campaña');
            expect(text()).not.toContain('Incorporar una promoción existente');
        });
    });

    describe('adding an existing promotion', () => {
        it('lists the independent promotions to choose from', async () => {
            await create();

            component.togglePicker();
            fixture.detectChanges();

            expect(service['list']).toHaveBeenCalledWith({ independent: true }, { page: 0, size: 10 });
            expect(text()).toContain('Suelta');
        });

        it('incorporates the promotion with the same definition and without changing its state', async () => {
            await create();
            component.togglePicker();

            await component.incorporate(component.candidates().items[0]);

            expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({
                title: 'Incorporar a la campaña',
                detail: expect.stringContaining('Su estado no cambia')
            }));
            expect(service['assignToCampaign']).toHaveBeenCalledWith(expect.objectContaining({ id: 'p9' }), 'c1');
            expect(changed).toBe(1);
        });

        it('warns that it will not apply while the campaign is not published', async () => {
            await create(campaignFixture({ status: 'INACTIVE', active: false }));
            component.togglePicker();

            await component.incorporate(component.candidates().items[0]);

            expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({
                detail: expect.stringContaining('no se aplica')
            }));
        });

        it('does not allow a promotion that falls outside the campaign period, or that already ended', async () => {
            service['list'].mockImplementation((filters: any) => of(filters.independent
                ? pageOf([
                    promotionFixture({ id: 'out', name: 'Larga', campaignId: null, startAt: '2026-11-01T00:00:00', endAt: '2027-01-15T00:00:00' }),
                    promotionFixture({ id: 'old', name: 'Vieja', campaignId: null, status: 'EXPIRED', startAt: '2026-12-02T00:00:00', endAt: '2026-12-03T00:00:00' }),
                    promotionFixture({ id: 'ok', name: 'Dentro', campaignId: null, startAt: '2026-12-01T00:00:00', endAt: '2026-12-31T23:59:00' })
                ])
                : pageOf([])));
            await create();
            component.togglePicker();
            fixture.detectChanges();
            const [out, old, ok] = component.candidates().items;

            expect(component.incorporateProblem(out)).toContain('se sale de la de la campaña');
            expect(component.incorporateProblem(old)).toContain('venció');
            expect(component.incorporateProblem(ok)).toBeNull();

            await component.incorporate(out);
            expect(service['assignToCampaign']).not.toHaveBeenCalled();
            expect(text()).toContain('se sale de la de la campaña');
        });

        it('shows the reason the backend gives when it refuses', async () => {
            service['assignToCampaign'].mockReturnValue(throwError(() => httpError(409, 'La vigencia de la promoción debe estar dentro de la de la campaña.')));
            await create();
            component.togglePicker();

            await component.incorporate(component.candidates().items[0]);

            expect(modal.error).toHaveBeenCalledWith('No se pudo incorporar la promoción', expect.stringContaining('dentro de la de la campaña'));
        });

        it('says so when there is nothing to incorporate', async () => {
            service['list'].mockImplementation((filters: any) => of(filters.independent ? pageOf([]) : pageOf([promotionFixture()])));
            await create();

            component.togglePicker();
            fixture.detectChanges();

            expect(text()).toContain('No hay promociones independientes');
        });
    });

    it('does not list anything for someone without PROMOTION_LIST, and says how many there are', async () => {
        permissions = [];
        await create(campaignFixture({ promotionCount: 3 }));

        expect(service['list']).not.toHaveBeenCalled();
        expect(text()).toContain('No tenés permiso para ver las promociones');
        expect(text()).toContain('3');
    });

    describe('creating a promotion inside the campaign', () => {
        const link = (): HTMLAnchorElement | null =>
            Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('a')).find(anchor => anchor.textContent?.trim() === 'Crear promoción') ?? null;

        it('offers «Crear promoción» with PROMOTION_CREATE', async () => {
            permissions = ['PROMOTION_LIST', 'PROMOTION_CREATE'];
            await create();

            expect(link()).not.toBeNull();
        });

        it('hides it without PROMOTION_CREATE', async () => {
            await create();

            expect(link()).toBeNull();
            expect(text()).not.toContain('Crear promoción');
        });

        it('goes to the new promotion form with the campaign and the way back to it', async () => {
            permissions = ['PROMOTION_LIST', 'PROMOTION_CREATE'];
            await create(campaignFixture({ id: '11111111-2222-4333-8444-555555555555' }));

            const url = new URL(link()!.href, 'http://localhost');

            expect(url.pathname).toBe('/management/promotions/new');
            expect(url.searchParams.get('campaignId')).toBe('11111111-2222-4333-8444-555555555555');
            expect(url.searchParams.get('returnUrl')).toBe('/management/campaigns/11111111-2222-4333-8444-555555555555');
        });

        it('is independent from the permission to incorporate existing promotions', async () => {
            permissions = ['PROMOTION_CREATE'];
            await create();

            expect(link()).not.toBeNull();
            expect(text()).not.toContain('Incorporar una promoción existente');
        });

        it('does not offer it for a finished campaign, and says why', async () => {
            permissions = ['PROMOTION_LIST', 'PROMOTION_CREATE'];
            await create(campaignFixture({ status: 'EXPIRED' }));

            expect(link()).toBeNull();
            expect(text()).toContain('La campaña ya terminó: no se le pueden crear promociones nuevas');
        });

        it('still offers it for campaigns that are not published or have not started', async () => {
            permissions = ['PROMOTION_LIST', 'PROMOTION_CREATE'];
            await create(campaignFixture({ active: false, status: 'INACTIVE' }));
            expect(link()).not.toBeNull();
        });

        it('lists the promotions again when the screen of the campaign is opened again (the way back after saving)', async () => {
            permissions = ['PROMOTION_LIST', 'PROMOTION_CREATE'];
            await create();
            expect(service['list']).toHaveBeenCalledTimes(1);

            TestBed.resetTestingModule();
            service['list'].mockReturnValue(of(pageOf([
                promotionFixture({ id: 'p1', name: '2x1 de fin de semana' }),
                promotionFixture({ id: 'p2', name: 'Recién creada' })
            ])));
            await create();

            expect(service['list']).toHaveBeenCalledTimes(2);
            expect(text()).toContain('Recién creada');
        });
    });
});
