import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { AuthService } from '../../../services/auth.service';
import { CampaignService } from '../../../services/campaign.service';
import { nowInArgentina } from '../../../shared/datetime/local-datetime';
import { ModalService } from '../../../shared/modal/modal.service';
import { ToastService } from '../../../shared/toast/toast.service';
import { campaignFixture, httpError } from '../../../testing/campaign-fixtures';
import { CampaignForm } from './campaign-form';

/** Fecha y hora futuras (mañana a las 10:00 y pasado a las 18:30, hora de Argentina), siempre válidas para crear. */
const future = () => {
    const day = (offset: number) => {
        const date = new Date(nowInArgentina().slice(0, 10) + 'T12:00:00Z');
        date.setUTCDate(date.getUTCDate() + offset);
        return date.toISOString().slice(0, 10);
    };

    return { start: `${day(1)}T10:00`, end: `${day(2)}T18:30` };
};

const png = (name = 'portada.png', size = 1000): File => {
    const file = new File(['x'], name, { type: 'image/png' });
    Object.defineProperty(file, 'size', { value: size });
    return file;
};

describe('CampaignForm', () => {
    let fixture: ComponentFixture<CampaignForm>;
    let component: any;
    let service: Record<string, ReturnType<typeof vi.fn>>;
    let modal: { confirm: ReturnType<typeof vi.fn>; error: ReturnType<typeof vi.fn> };
    let toast: { show: ReturnType<typeof vi.fn> };
    let permissions: string[];
    let navigate: ReturnType<typeof vi.fn>;

    const text = (): string => ((fixture.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');

    const create = async (id: string | null = null) => {
        await TestBed.configureTestingModule({
            imports: [CampaignForm],
            providers: [
                provideRouter([]),
                { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap(id ? { id } : {}) } } },
                { provide: CampaignService, useValue: service },
                { provide: ModalService, useValue: modal },
                { provide: ToastService, useValue: toast },
                { provide: AuthService, useValue: { hasPermission: (permission: string) => permissions.includes(permission) } }
            ]
        }).compileComponents();

        navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true) as unknown as ReturnType<typeof vi.fn>;

        fixture = TestBed.createComponent(CampaignForm);
        component = fixture.componentInstance;
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    };

    const fill = (overrides: Record<string, string> = {}) => {
        const { start, end } = future();

        component.form.patchValue({ name: 'Hot Sale', description: '', slug: '', startAt: start, endAt: end, ...overrides });
    };

    beforeEach(() => {
        permissions = ['CAMPAIGN_READ', 'CAMPAIGN_UPDATE', 'CAMPAIGN_CREATE'];
        service = {
            getById: vi.fn().mockReturnValue(of(campaignFixture({ id: 'c1', coverImageUrl: 'http://x/uploads/campaigns/a.jpg' }))),
            create: vi.fn().mockReturnValue(of(campaignFixture({ id: 'new', name: 'Hot Sale' }))),
            update: vi.fn().mockReturnValue(of(campaignFixture({ id: 'c1' }))),
            uploadCover: vi.fn().mockReturnValue(of(campaignFixture({ id: 'c1', coverImageUrl: 'http://x/uploads/campaigns/b.jpg' }))),
            removeCover: vi.fn().mockReturnValue(of(campaignFixture({ id: 'c1', coverImageUrl: null })))
        };
        modal = { confirm: vi.fn().mockResolvedValue(true), error: vi.fn().mockResolvedValue(true) };
        toast = { show: vi.fn() };
    });

    describe('creating', () => {
        it('starts empty, explains that nothing is published, and suggests the slug from the name', async () => {
            await create();

            expect(text()).toContain('Nueva campaña');
            expect(text()).toContain('La campaña se crea sin publicar');

            component.form.controls.name.setValue('Fin de Semana Ñandú');
            fixture.detectChanges();

            expect(component.publicPath()).toBe('/campaigns/fin-de-semana-nandu');
        });

        it('does not save an invalid form and shows what is missing', async () => {
            await create();

            component.save();
            fixture.detectChanges();

            expect(service['create']).not.toHaveBeenCalled();
            expect(text()).toContain('El nombre es obligatorio');
            expect(text()).toContain('Elegí la fecha y hora de inicio');
        });

        it('rejects a name made only of spaces', async () => {
            await create();
            fill({ name: '    ' });

            component.save();

            expect(service['create']).not.toHaveBeenCalled();
            expect(component.form.controls.name.hasError('blank')).toBe(true);
        });

        it('rejects an end that is not after the start, and an end in the past', async () => {
            await create();

            fill({ startAt: '2026-12-10T10:00', endAt: '2026-12-10T10:00' });
            expect(component.periodError()).toContain('posterior al inicio');

            fill({ startAt: '2020-01-01T10:00', endAt: '2020-01-02T10:00' });
            expect(component.periodError()).toContain('futura');

            component.save();
            expect(service['create']).not.toHaveBeenCalled();
        });

        it('rejects a slug with a bad format', async () => {
            await create();
            fill({ slug: 'Hot Sale' });

            component.save();

            expect(service['create']).not.toHaveBeenCalled();
            expect(component.form.controls.slug.hasError('slugFormat')).toBe(true);
        });

        it('creates sending the local dates and NO slug when the person did not type one', async () => {
            await create();
            const { start, end } = future();
            fill();

            component.save();

            expect(service['create']).toHaveBeenCalledWith({ name: 'Hot Sale', description: '', slug: null, startAt: start, endAt: end });
            expect(toast.show).toHaveBeenCalledWith(expect.objectContaining({ variant: 'success' }));
            expect(navigate).toHaveBeenCalledWith(['/management/campaigns', 'new']);
        });

        it('sends the slug the person typed', async () => {
            await create();
            fill();
            component.form.controls.slug.setValue('hot-sale-2026');

            component.save();

            expect(service['create']).toHaveBeenCalledWith(expect.objectContaining({ slug: 'hot-sale-2026' }));
        });

        it('shows the backend error (for example a repeated slug) and stays on the form', async () => {
            service['create'].mockReturnValue(throwError(() => httpError(409, 'Ya existe una campaña con el slug «hot-sale».')));
            await create();
            fill();

            component.save();
            fixture.detectChanges();

            expect(text()).toContain('Ya existe una campaña con el slug');
            expect(navigate).not.toHaveBeenCalled();
            expect(component.saving()).toBe(false);
        });

        it('names the fields the backend rejected', async () => {
            service['create'].mockReturnValue(throwError(() => httpError(400, { name: 'must not be blank', endAt: 'must not be null' })));
            await create();
            fill();

            component.save();

            expect(component.error()).toContain('nombre');
            expect(component.error()).toContain('fin');
        });

        it('does not send twice while saving', async () => {
            await create();
            fill();

            component.save();
            component.saving.set(true);
            component.save();

            expect(service['create']).toHaveBeenCalledTimes(1);
        });

        describe('cover chosen before creating', () => {
            const choose = (file: File) => {
                const input = document.createElement('input');
                Object.defineProperty(input, 'files', { value: [file] });
                component.onCoverSelected({ target: input } as unknown as Event);
            };

            beforeEach(() => {
                (URL as any).createObjectURL = vi.fn().mockReturnValue('blob:preview');
                (URL as any).revokeObjectURL = vi.fn();
            });

            it('keeps the file and uploads it right after the campaign is created', async () => {
                await create();
                choose(png());
                fill();

                expect(component.pendingCover()).not.toBeNull();
                expect(service['uploadCover']).not.toHaveBeenCalled();

                component.save();

                expect(service['uploadCover']).toHaveBeenCalledWith('new', expect.any(File));
                expect(navigate).toHaveBeenCalledWith(['/management/campaigns', 'new']);
            });

            it('sends the person to the edition when only the cover failed (the campaign already exists)', async () => {
                service['uploadCover'].mockReturnValue(throwError(() => httpError(400, 'The file content is not a valid JPG, JPEG, PNG or WEBP image.')));
                await create();
                choose(png());
                fill();

                component.save();

                expect(modal.error).toHaveBeenCalledWith('La campaña se creó, pero no se pudo subir la portada', expect.stringContaining('not a valid'));
                expect(navigate).toHaveBeenCalledWith(['/management/campaigns', 'new', 'edit']);
            });

            it('refuses files that are not JPG, PNG or WEBP, or that are too big, before any upload', async () => {
                await create();

                choose(new File(['x'], 'doc.pdf', { type: 'application/pdf' }));
                expect(component.coverError()).toContain('JPG, PNG o WEBP');
                expect(component.pendingCover()).toBeNull();

                choose(png('grande.png', 6 * 1024 * 1024));
                expect(component.coverError()).toContain('5 MB');
                expect(component.pendingCover()).toBeNull();
            });

            it('lets the person discard the chosen file', async () => {
                await create();
                choose(png());

                component.clearPendingCover();

                expect(component.pendingCover()).toBeNull();
                expect(component.pendingCoverPreview()).toBeNull();
            });
        });
    });

    describe('email on publish', () => {
        const checkbox = (): HTMLInputElement | null => fixture.nativeElement.querySelector('#campaign-send-email');

        it('shows the option, unchecked by default, to an admin who can send emails', async () => {
            permissions = [...permissions, 'CAMPAIGN_SEND_EMAIL'];
            await create();

            expect(checkbox()).not.toBeNull();
            expect(checkbox()!.checked).toBe(false);
            expect(text()).toContain('Enviar email al publicar la campaña');
            expect(component.form.controls.sendEmailOnPublish.value).toBe(false);
        });

        it('hides the option from someone without the permission (an employee)', async () => {
            await create();

            expect(checkbox()).toBeNull();
            expect(text()).not.toContain('Enviar email al publicar');
        });

        it('sends the option as unchecked when the admin does not touch it', async () => {
            permissions = [...permissions, 'CAMPAIGN_SEND_EMAIL'];
            await create();
            fill();

            component.save();

            expect(service['create']).toHaveBeenCalledWith(expect.objectContaining({ sendEmailOnPublish: false }));
        });

        it('sends the option as checked when the admin marks it', async () => {
            permissions = [...permissions, 'CAMPAIGN_SEND_EMAIL'];
            await create();
            fill();
            checkbox()!.click();
            fixture.detectChanges();

            component.save();

            expect(service['create']).toHaveBeenCalledWith(expect.objectContaining({ sendEmailOnPublish: true }));
        });

        it('never sends the field when the person cannot send emails, so the backend keeps the saved value', async () => {
            await create();
            fill();

            component.save();

            expect(service['create'].mock.calls[0][0]).not.toHaveProperty('sendEmailOnPublish');
        });

        it('loads the saved value when editing', async () => {
            permissions = [...permissions, 'CAMPAIGN_SEND_EMAIL'];
            service['getById'].mockReturnValue(of(campaignFixture({ id: 'c1', sendEmailOnPublish: true })));
            await create('c1');

            expect(checkbox()!.checked).toBe(true);
        });

        it('no longer shows the old email features', async () => {
            permissions = [...permissions, 'CAMPAIGN_SEND_EMAIL'];
            await create();

            expect(text()).not.toContain('Destinatarios');
            expect(text()).not.toContain('Reenviar');
            expect(text()).not.toContain('Historial');
        });
    });

    describe('editing', () => {
        it('loads the campaign into the form (dates as the local picker value)', async () => {
            await create('c1');

            expect(service['getById']).toHaveBeenCalledWith('c1');
            expect(text()).toContain('Editar campaña');
            expect(component.form.getRawValue()).toEqual({
                name: 'Hot Sale', description: 'Descuentos de verano', slug: 'hot-sale',
                startAt: '2026-12-01T00:00', endAt: '2026-12-31T23:59', sendEmailOnPublish: false
            });
        });

        it('shows a retry when the campaign cannot be loaded', async () => {
            service['getById'].mockReturnValue(throwError(() => httpError(404, 'Campaign not found. ID: c1')));
            await create('c1');

            expect(text()).toContain('Campaign not found');
            expect(text()).toContain('Reintentar');
        });

        it('saves with update and goes back to the detail', async () => {
            await create('c1');
            component.form.controls.name.setValue('Hot Sale 2');

            component.save();

            expect(service['update']).toHaveBeenCalledWith('c1', expect.objectContaining({
                name: 'Hot Sale 2', slug: 'hot-sale', startAt: '2026-12-01T00:00', endAt: '2026-12-31T23:59'
            }));
            expect(navigate).toHaveBeenCalledWith(['/management/campaigns', 'c1']);
        });

        it('lets an already running or finished campaign keep its dates (no future end required if the dates are unchanged)', async () => {
            service['getById'].mockReturnValue(of(campaignFixture({ startAt: '2020-01-01T00:00:00', endAt: '2020-01-31T23:59:00', status: 'EXPIRED' })));
            await create('c1');

            expect(component.periodError()).toBeNull();

            component.form.controls.endAt.setValue('2020-02-15T23:59');
            expect(component.periodError()).toContain('futura');
        });

        it('shows what the backend says when the new dates leave a promotion out', async () => {
            service['update'].mockReturnValue(throwError(() => httpError(409, 'Las promociones ["2x1"] quedarían fuera de la vigencia de la campaña: ajustalas primero.')));
            await create('c1');
            const { start, end } = future();
            component.form.patchValue({ startAt: start, endAt: end });

            component.save();
            fixture.detectChanges();

            expect(text()).toContain('quedarían fuera de la vigencia');
        });

        it('keeps the current slug when the person empties it', async () => {
            await create('c1');
            component.form.controls.slug.setValue('');

            component.save();

            expect(service['update']).toHaveBeenCalledWith('c1', expect.objectContaining({ slug: '' }));
        });

        describe('cover', () => {
            const choose = (file: File) => {
                const input = document.createElement('input');
                Object.defineProperty(input, 'files', { value: [file] });
                component.onCoverSelected({ target: input } as unknown as Event);
            };

            it('uploads a new one right away and shows it', async () => {
                await create('c1');

                choose(png());

                expect(service['uploadCover']).toHaveBeenCalledWith('c1', expect.any(File));
                expect(component.campaign().coverImageUrl).toContain('b.jpg');
                expect(toast.show).toHaveBeenCalledWith(expect.objectContaining({ message: 'Portada actualizada.' }));
            });

            it('removes the cover after the confirmation', async () => {
                await create('c1');

                await component.removeCover();

                expect(modal.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Quitar portada' }));
                expect(service['removeCover']).toHaveBeenCalledWith('c1');
                expect(component.campaign().coverImageUrl).toBeNull();
            });

            it('keeps the cover when the confirmation is cancelled', async () => {
                modal.confirm.mockResolvedValue(false);
                await create('c1');

                await component.removeCover();

                expect(service['removeCover']).not.toHaveBeenCalled();
            });

            it('shows the backend error when the upload fails', async () => {
                service['uploadCover'].mockReturnValue(throwError(() => httpError(413, 'La imagen es demasiado grande.')));
                await create('c1');

                choose(png());

                expect(component.coverError()).toContain('demasiado grande');
                expect(component.coverBusy()).toBe(false);
            });

            it('hides the cover buttons from someone who cannot update campaigns', async () => {
                permissions = ['CAMPAIGN_READ'];
                await create('c1');
                fixture.detectChanges();

                expect(text()).not.toContain('Reemplazar imagen');
                expect(text()).not.toContain('Quitar portada');
            });
        });
    });
});
