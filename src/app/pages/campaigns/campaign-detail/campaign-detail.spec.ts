import { Component, input, output } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { Campaign } from '../../../models/campaign';
import { AuthService } from '../../../services/auth.service';
import { CampaignService } from '../../../services/campaign.service';
import { PromotionService } from '../../../services/promotion.service';
import { ModalService } from '../../../shared/modal/modal.service';
import { ToastService } from '../../../shared/toast/toast.service';
import { campaignFixture, httpError, pageOf } from '../../../testing/campaign-fixtures';
import { CampaignPromotions } from '../campaign-promotions/campaign-promotions';
import { CampaignDetail } from './campaign-detail';

@Component({ selector: 'app-campaign-promotions', template: '<p data-testid="promotions-stub">{{ campaign().name }}</p>' })
class PromotionsStub {
    readonly campaign = input.required<Campaign>();
    readonly changed = output<void>();
}

describe('CampaignDetail', () => {
    let fixture: ComponentFixture<CampaignDetail>;
    let component: any;
    let service: Record<string, ReturnType<typeof vi.fn>>;
    let promotions: { list: ReturnType<typeof vi.fn> };
    let modal: { confirm: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn>; warning: ReturnType<typeof vi.fn> };
    let toast: { show: ReturnType<typeof vi.fn> };
    let permissions: string[];

    const root = (): HTMLElement => fixture.nativeElement;
    const text = (): string => (root().textContent ?? '').replace(/\s+/g, ' ');

    const create = async () => {
        TestBed.configureTestingModule({
            imports: [CampaignDetail],
            providers: [
                provideRouter([]),
                { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'c1' }) } } },
                { provide: CampaignService, useValue: service },
                { provide: PromotionService, useValue: promotions },
                { provide: ModalService, useValue: modal },
                { provide: ToastService, useValue: toast },
                { provide: AuthService, useValue: { hasPermission: (permission: string) => permissions.includes(permission) } }
            ]
        });
        TestBed.overrideComponent(CampaignDetail, {
            remove: { imports: [CampaignPromotions] },
            add: { imports: [PromotionsStub] }
        });
        await TestBed.compileComponents();

        fixture = TestBed.createComponent(CampaignDetail);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    };

    beforeEach(() => {
        permissions = ['CAMPAIGN_READ', 'CAMPAIGN_UPDATE', 'CAMPAIGN_ACTIVATE', 'CAMPAIGN_DEACTIVATE'];
        service = {
            getById: vi.fn().mockReturnValue(of(campaignFixture({ coverImageUrl: 'http://x/uploads/campaigns/a.jpg' }))),
            activate: vi.fn().mockReturnValue(of(campaignFixture({ active: true, status: 'ACTIVE' }))),
            deactivate: vi.fn().mockReturnValue(of(campaignFixture({ active: false, status: 'INACTIVE' })))
        };
        modal = { confirm: vi.fn().mockResolvedValue(true), error: vi.fn().mockResolvedValue(true), warning: vi.fn().mockResolvedValue(true) };
        toast = { show: vi.fn() };
        promotions = { list: vi.fn().mockReturnValue(of(pageOf([], { totalElements: 1 }))) };
    });

    it('shows the data, the status, the public path, the cover and the dates in Argentina local time', async () => {
        await create();

        expect(service['getById']).toHaveBeenCalledWith('c1');
        expect(text()).toContain('Hot Sale');
        expect(text()).toContain('Publicada y vigente');
        expect(text()).toContain('/campaigns/hot-sale');
        expect(text()).toContain('01/12/2026 00:00 → 31/12/2026 23:59');
        expect(text()).toContain('Descuentos de verano');
        expect(root().querySelector('img.cover')?.getAttribute('src')).toBe('http://x/uploads/campaigns/a.jpg');
    });

    it('says when there is no cover or description', async () => {
        service['getById'].mockReturnValue(of(campaignFixture({ description: null, coverImageUrl: null })));
        await create();

        expect(text()).toContain('Sin portada');
        expect(text()).toContain('Sin descripción');
    });

    it('hosts the promotions section and none of the old email section', async () => {
        await create();

        expect(root().querySelector('[data-testid="promotions-stub"]')?.textContent).toContain('Hot Sale');
        expect(root().querySelector('app-campaign-email')).toBeNull();
        expect(text()).not.toContain('Correo de la campaña');
        expect(text()).not.toContain('Destinatarios');
        expect(text()).not.toContain('Reenviar');
        expect(text()).not.toContain('Último correo');
        expect(text()).not.toContain('Historial');
    });

    it('shows an error with a retry when the campaign cannot be loaded', async () => {
        service['getById'].mockReturnValue(throwError(() => httpError(404, 'Campaign not found. ID: c1')));
        await create();

        expect(text()).toContain('Campaign not found');
        expect(text()).toContain('Reintentar');
        expect(root().querySelector('[data-testid="promotions-stub"]')).toBeNull();
    });

    describe('publishing', () => {
        it('unpublishes after the confirmation and shows the new state', async () => {
            await create();

            await component.toggle();
            fixture.detectChanges();

            expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Despublicar campaña' }));
            expect(service['deactivate']).toHaveBeenCalledWith('c1');
            expect(text()).toContain('No publicada');
        });

        it('publishes after the confirmation, saying that no email is sent', async () => {
            service['getById'].mockReturnValue(of(campaignFixture({ active: false, status: 'INACTIVE' })));
            await create();

            await component.toggle();

            expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({
                title: 'Publicar campaña',
                detail: expect.stringContaining('No se envía ningún correo')
            }));
            expect(service['activate']).toHaveBeenCalledWith('c1');
        });

        describe('email on publish', () => {
            const unpublished = (overrides: Partial<Campaign> = {}) =>
                service['getById'].mockReturnValue(of(campaignFixture({ active: false, status: 'INACTIVE', ...overrides })));

            it('warns before publishing when the admin marked the email', async () => {
                permissions = [...permissions, 'CAMPAIGN_SEND_EMAIL'];
                unpublished({ sendEmailOnPublish: true });
                await create();

                await component.toggle();

                expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({
                    title: 'Publicar campaña',
                    variant: 'warning',
                    detail: expect.stringContaining('se enviará un correo')
                }));
                expect(modal.confirm.mock.calls[0][0].detail).not.toContain('No se envía ningún correo');
            });

            it('does not warn when the option is unchecked', async () => {
                permissions = [...permissions, 'CAMPAIGN_SEND_EMAIL'];
                unpublished({ sendEmailOnPublish: false });
                await create();

                await component.toggle();

                expect(modal.confirm.mock.calls[0][0].detail).toContain('No se envía ningún correo');
            });

            it('does not announce an email to someone who cannot send it (the backend would not send it)', async () => {
                unpublished({ sendEmailOnPublish: true });
                await create();

                await component.toggle();

                expect(modal.confirm.mock.calls[0][0].detail).toContain('No se envía ningún correo');
            });

            it('says the email was sent when it started', async () => {
                permissions = [...permissions, 'CAMPAIGN_SEND_EMAIL'];
                unpublished({ sendEmailOnPublish: true });
                service['activate'].mockReturnValue(of(campaignFixture({
                    emailOutcome: { code: 'STARTED', message: 'Se está enviando el correo a 3 clientes.', recipients: 3 }
                })));
                await create();

                await component.toggle();

                expect(toast.show).toHaveBeenCalledWith(expect.objectContaining({ message: 'Se está enviando el correo a 3 clientes.' }));
                expect(modal.warning).not.toHaveBeenCalled();
            });

            it('tells the admin clearly that the email was not sent because the campaign has not started, and still shows it published', async () => {
                permissions = [...permissions, 'CAMPAIGN_SEND_EMAIL'];
                unpublished({ sendEmailOnPublish: true });
                service['activate'].mockReturnValue(of(campaignFixture({
                    status: 'SCHEDULED',
                    emailOutcome: { code: 'NOT_STARTED', message: 'La campaña aún no está vigente.', recipients: null }
                })));
                await create();

                await component.toggle();
                fixture.detectChanges();

                expect(modal.warning).toHaveBeenCalledWith('La campaña se publicó, pero el correo no se envió', 'La campaña aún no está vigente.');
                expect(component.campaign().active).toBe(true);
            });

            it('shows no email message when none was requested', async () => {
                unpublished();
                await create();

                await component.toggle();

                expect(modal.warning).not.toHaveBeenCalled();
            });

            it('shows the option only to someone who can send emails, and only while unpublished', async () => {
                permissions = [...permissions, 'CAMPAIGN_SEND_EMAIL'];
                unpublished({ sendEmailOnPublish: true });
                await create();

                expect(text()).toContain('Email al publicar');
            });

            it('hides the option from someone who cannot send emails', async () => {
                unpublished({ sendEmailOnPublish: true });
                await create();

                expect(text()).not.toContain('Email al publicar');
            });
        });

        describe('reminder when no promotion is active', () => {
            const unpublished = (overrides: Partial<Campaign> = {}) =>
                service['getById'].mockReturnValue(of(campaignFixture({ active: false, status: 'INACTIVE', ...overrides })));

            beforeEach(() => {
                promotions.list.mockReturnValue(of(pageOf([], { totalElements: 0 })));
                unpublished();
            });

            it('asks in a popup that says there is no active promotion, and publishes if accepted', async () => {
                await create();

                await component.toggle();

                expect(promotions.list).toHaveBeenCalledWith({ campaignId: 'c1', active: true }, { size: 1 });
                expect(modal.confirm).toHaveBeenCalledTimes(1);
                expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({
                    title: 'No hay ninguna promoción activa',
                    confirmLabel: 'Publicar igual',
                    variant: 'warning'
                }));
                expect(modal.confirm.mock.calls[0][0].detail).toContain('No se envía ningún correo');
                expect(service['activate']).toHaveBeenCalledWith('c1');
            });

            it('does not publish when the reminder is cancelled', async () => {
                modal.confirm.mockResolvedValue(false);
                await create();

                await component.toggle();

                expect(service['activate']).not.toHaveBeenCalled();
            });

            it('also says that the email would be sent anyway', async () => {
                permissions.push('CAMPAIGN_SEND_EMAIL');
                unpublished({ sendEmailOnPublish: true });
                await create();

                await component.toggle();

                expect(modal.confirm.mock.calls[0][0].detail).toContain('el correo se enviará igual');
            });

            it('keeps the usual confirmation when the promotions cannot be checked', async () => {
                promotions.list.mockReturnValue(throwError(() => httpError(500, 'Falla')));
                await create();

                await component.toggle();

                expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Publicar campaña' }));
                expect(service['activate']).toHaveBeenCalledWith('c1');
            });

            it('leaves a campaign without any promotion to the usual rejection', async () => {
                unpublished({ promotionCount: 0 });
                await create();

                await component.toggle();

                expect(promotions.list).not.toHaveBeenCalled();
                expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Publicar campaña' }));
            });
        });

        it('does not change anything when the confirmation is cancelled', async () => {
            modal.confirm.mockResolvedValue(false);
            await create();

            await component.toggle();

            expect(service['deactivate']).not.toHaveBeenCalled();
        });

        it('explains why a campaign cannot be published', async () => {
            service['getById'].mockReturnValue(of(campaignFixture({ active: false, status: 'INACTIVE', promotionCount: 0 })));
            service['activate'].mockReturnValue(throwError(() => httpError(409, 'No se puede publicar una campaña sin promociones: asociale al menos una.')));
            await create();

            expect(text()).toContain('tiene que tener al menos una promoción');

            await component.toggle();

            expect(modal.error).toHaveBeenCalledWith('No se pudo publicar la campaña', expect.stringContaining('sin promociones'));
            expect(component.campaign().active).toBe(false);
        });
    });

    it('refreshes the campaign when the promotions or the email change something', async () => {
        await create();
        service['getById'].mockClear();
        service['getById'].mockReturnValue(of(campaignFixture({ promotionCount: 5 })));

        component.refresh();
        fixture.detectChanges();

        expect(service['getById']).toHaveBeenCalledTimes(1);
        expect(component.campaign().promotionCount).toBe(5);
    });

    it('shows notices for a scheduled or an expired campaign', async () => {
        service['getById'].mockReturnValue(of(campaignFixture({ status: 'SCHEDULED' })));
        await create();
        expect(text()).toContain('empieza el 01/12/2026 00:00');
    });

    it('hides edit and publish actions from someone without those permissions', async () => {
        permissions = ['CAMPAIGN_READ'];
        await create();

        expect(text()).not.toContain('Editar');
        expect(text()).not.toContain('Despublicar');
    });
});
