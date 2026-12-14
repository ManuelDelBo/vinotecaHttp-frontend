import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { CampaignService } from '../../../services/campaign.service';
import { PromotionService } from '../../../services/promotion.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { ToastService } from '../../../shared/toast/toast.service';
import { campaignFixture, httpError, pageOf } from '../../../testing/campaign-fixtures';
import { CampaignList } from './campaign-list';

describe('CampaignList', () => {
    let fixture: ComponentFixture<CampaignList>;
    let component: any;
    let service: Record<string, ReturnType<typeof vi.fn>>;
    let promotions: { list: ReturnType<typeof vi.fn> };
    let modal: { confirm: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn>; warning: ReturnType<typeof vi.fn> };
    let toast: { show: ReturnType<typeof vi.fn> };
    let permissions: string[];

    const root = (): HTMLElement => fixture.nativeElement;
    const text = (): string => (root().textContent ?? '').replace(/\s+/g, ' ');

    const create = async () => {
        await TestBed.configureTestingModule({
            imports: [CampaignList],
            providers: [
                provideRouter([]),
                { provide: CampaignService, useValue: service },
                { provide: PromotionService, useValue: promotions },
                { provide: ModalService, useValue: modal },
                { provide: ToastService, useValue: toast },
                { provide: AuthService, useValue: { hasPermission: (permission: string) => permissions.includes(permission) } }
            ]
        }).compileComponents();

        fixture = TestBed.createComponent(CampaignList);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    };

    beforeEach(() => {
        permissions = ['CAMPAIGN_CREATE', 'CAMPAIGN_READ', 'CAMPAIGN_UPDATE', 'CAMPAIGN_ACTIVATE', 'CAMPAIGN_DEACTIVATE'];
        service = {
            list: vi.fn().mockReturnValue(of(pageOf([
                campaignFixture({ id: 'c1', name: 'Hot Sale' }),
                campaignFixture({ id: 'c2', name: 'Navidad', active: false, status: 'INACTIVE', promotionCount: 0 })
            ]))),
            activate: vi.fn().mockReturnValue(of(campaignFixture({ id: 'c2', name: 'Navidad', active: true, status: 'ACTIVE' }))),
            deactivate: vi.fn().mockReturnValue(of(campaignFixture({ id: 'c1', active: false, status: 'INACTIVE' })))
        };
        modal = { confirm: vi.fn().mockResolvedValue(true), error: vi.fn().mockResolvedValue(true), warning: vi.fn().mockResolvedValue(true) };
        toast = { show: vi.fn() };
        promotions = { list: vi.fn().mockReturnValue(of(pageOf([], { totalElements: 1 }))) };
    });

    it('loads the first page, newest first, and shows each campaign with its status', async () => {
        await create();

        expect(service['list']).toHaveBeenCalledWith({ active: null }, { page: 0, size: 20 });
        expect(root().querySelectorAll('article')).toHaveLength(2);
        expect(text()).toContain('Hot Sale');
        expect(text()).toContain('Navidad');
        expect(text()).toContain('Publicada y vigente');
        expect(text()).toContain('No publicada');
        expect(text()).toContain('01/12/2026 00:00 → 31/12/2026 23:59');
        expect(text()).toContain('/campaigns/hot-sale');
    });

    it('no longer shows any email history or tracking on the cards', async () => {
        await create();

        expect(text()).not.toContain('Último correo');
        expect(text()).not.toContain('destinatarios');
        expect(text()).not.toContain('Reenviar');
    });

    it('filters by publication and goes back to the first page', async () => {
        await create();
        service['list'].mockClear();

        component.setFilter('published');
        expect(service['list']).toHaveBeenCalledWith({ active: true }, { page: 0, size: 20 });

        component.setFilter('unpublished');
        expect(service['list']).toHaveBeenLastCalledWith({ active: false }, { page: 0, size: 20 });

        component.setFilter('all');
        expect(service['list']).toHaveBeenLastCalledWith({ active: null }, { page: 0, size: 20 });
    });

    it('asks the backend for another page or size', async () => {
        service['list'].mockReturnValue(of(pageOf([campaignFixture()], { totalElements: 45, totalPages: 3 })));
        await create();
        service['list'].mockClear();

        component.goToPage(2);
        expect(service['list']).toHaveBeenLastCalledWith({ active: null }, { page: 2, size: 20 });

        component.changeSize(50);
        expect(service['list']).toHaveBeenLastCalledWith({ active: null }, { page: 0, size: 50 });
    });

    it('goes back to the last page when the one asked for no longer exists', async () => {
        service['list'].mockReturnValue(of(pageOf([campaignFixture()], { totalElements: 21, totalPages: 2 })));
        await create();
        service['list'].mockClear();
        service['list'].mockReturnValueOnce(of(pageOf([], { page: 5, totalElements: 21, totalPages: 2 })));

        component.goToPage(5);

        expect(service['list']).toHaveBeenLastCalledWith({ active: null }, { page: 1, size: 20 });
    });

    it('shows an empty state and a retry on error', async () => {
        service['list'].mockReturnValue(of(pageOf([])));
        await create();
        expect(text()).toContain('Todavía no hay campañas');

        service['list'].mockReturnValue(throwError(() => httpError(500, 'Falla')));
        component.load();
        fixture.detectChanges();

        expect(text()).toContain('Falla');
        expect(text()).toContain('Reintentar');
    });

    it('publishes after the confirmation and updates the card', async () => {
        await create();

        await component.toggle(component.result().items[1]);
        fixture.detectChanges();

        expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Publicar campaña', confirmLabel: 'Publicar' }));
        expect(service['activate']).toHaveBeenCalledWith('c2');
        expect(toast.show).toHaveBeenCalledWith(expect.objectContaining({ variant: 'success' }));
        expect(component.result().items[1].active).toBe(true);
    });

    it('reminds that there is no active promotion before publishing from the list', async () => {
        service['list'].mockReturnValue(of(pageOf([
            campaignFixture({ id: 'c2', name: 'Navidad', active: false, status: 'INACTIVE' })
        ])));
        promotions.list.mockReturnValue(of(pageOf([], { totalElements: 0 })));
        await create();

        await component.toggle(component.result().items[0]);

        expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'No hay ninguna promoción activa' }));
    });

    it('warns about the email before publishing only when the admin can send it and marked it', async () => {
        permissions = [...permissions, 'CAMPAIGN_SEND_EMAIL'];
        service['list'].mockReturnValue(of(pageOf([
            campaignFixture({ id: 'c2', name: 'Navidad', active: false, status: 'INACTIVE', sendEmailOnPublish: true })
        ])));
        await create();

        await component.toggle(component.result().items[0]);

        expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({ detail: expect.stringContaining('se enviará un correo') }));
    });

    it('tells the admin when the email was not sent although the campaign was published', async () => {
        permissions = [...permissions, 'CAMPAIGN_SEND_EMAIL'];
        service['activate'].mockReturnValue(of(campaignFixture({
            id: 'c2', name: 'Navidad', status: 'SCHEDULED',
            emailOutcome: { code: 'NOT_STARTED', message: 'Todavía no empezó.', recipients: null }
        })));
        await create();

        await component.toggle(component.result().items[1]);

        expect(modal.warning).toHaveBeenCalledWith('La campaña se publicó, pero el correo no se envió', 'Todavía no empezó.');
        expect(component.result().items[1].active).toBe(true);
    });

    it('unpublishes after the confirmation', async () => {
        await create();

        await component.toggle(component.result().items[0]);

        expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Despublicar campaña' }));
        expect(service['deactivate']).toHaveBeenCalledWith('c1');
    });

    it('does nothing when the confirmation is cancelled', async () => {
        modal.confirm.mockResolvedValue(false);
        await create();

        await component.toggle(component.result().items[1]);

        expect(service['activate']).not.toHaveBeenCalled();
    });

    it('explains why a campaign cannot be published (backend rule)', async () => {
        service['activate'].mockReturnValue(throwError(() => httpError(409, 'No se puede publicar una campaña sin promociones: asociale al menos una.')));
        await create();

        await component.toggle(component.result().items[1]);

        expect(modal.error).toHaveBeenCalledWith('No se pudo publicar la campaña', expect.stringContaining('sin promociones'));
        expect(component.result().items[1].active).toBe(false);
    });

    it('hides the actions the person has no permission for', async () => {
        permissions = ['CAMPAIGN_READ'];
        await create();

        expect(text()).toContain('Ver detalle');
        expect(text()).not.toContain('Nueva campaña');
        expect(text()).not.toContain('Editar');
        expect(text()).not.toContain('Publicar');
        expect(text()).not.toContain('Despublicar');
    });

    it('offers only the toggle the person is allowed (publish or unpublish)', async () => {
        permissions = ['CAMPAIGN_ACTIVATE'];
        await create();

        const buttons = Array.from(root().querySelectorAll('article button')).map(button => button.textContent?.trim());

        expect(buttons).toEqual(['Publicar']);
    });
});
