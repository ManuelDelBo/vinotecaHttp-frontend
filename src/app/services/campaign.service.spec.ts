import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { API_URL } from '../config/api';
import { CampaignService } from './campaign.service';

const backendCampaign = (overrides: Record<string, unknown> = {}) => ({
    id: 'c1',
    name: 'Hot Sale',
    description: null,
    slug: 'hot-sale',
    coverImageUrl: '/uploads/campaigns/x.jpg',
    startAt: '2026-12-01T00:00:00',
    endAt: '2026-12-31T23:59:00.123456',
    active: true,
    status: 'ACTIVE',
    promotionCount: 2,
    sendEmailOnPublish: false,
    createdAt: '2026-11-20T09:15:30.5',
    updatedAt: '2026-11-21T10:00:00',
    ...overrides
});

describe('CampaignService', () => {
    let service: CampaignService;
    let http: HttpTestingController;
    const url = `${API_URL}/api/campaigns`;

    beforeEach(() => {
        TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
        service = TestBed.inject(CampaignService);
        http = TestBed.inject(HttpTestingController);
    });

    afterEach(() => http.verify());

    it('lists a backend page, newest first, mapping every campaign', () => {
        let result: any;

        service.list({}, { page: 1, size: 10 }).subscribe(page => (result = page));

        const request = http.expectOne(req => req.url === url);
        expect(request.request.method).toBe('GET');
        expect(request.request.params.get('page')).toBe('1');
        expect(request.request.params.get('size')).toBe('10');
        expect(request.request.params.get('sort')).toBe('id,desc');
        expect(request.request.params.has('active')).toBe(false);

        request.flush({ content: [backendCampaign()], page: { size: 10, number: 1, totalElements: 11, totalPages: 2 } });

        expect(result).toMatchObject({ page: 1, size: 10, totalElements: 11, totalPages: 2 });
        expect(result.items[0]).toMatchObject({
            id: 'c1', slug: 'hot-sale', status: 'ACTIVE', promotionCount: 2,
            coverImageUrl: `${API_URL}/uploads/campaigns/x.jpg`
        });
    });

    it('keeps the dates as the backend sent them (local Argentina time), only dropping fractions', () => {
        let campaign: any;

        service.getById('c1').subscribe(value => (campaign = value));
        http.expectOne(`${url}/c1`).flush(backendCampaign());

        expect(campaign.startAt).toBe('2026-12-01T00:00:00');
        expect(campaign.endAt).toBe('2026-12-31T23:59:00');
        expect(campaign.createdAt).toBe('2026-11-20T09:15:30');
        expect(campaign.createdAt).not.toMatch(/Z$/);
    });

    it('filters by active', () => {
        service.list({ active: false }).subscribe();

        const request = http.expectOne(req => req.url === url);
        expect(request.request.params.get('active')).toBe('false');
        expect(request.request.params.get('page')).toBe('0');
        expect(request.request.params.get('size')).toBe('20');
        request.flush({ content: [], page: { size: 20, number: 0, totalElements: 0, totalPages: 0 } });
    });

    it('creates sending the wall clock chosen, with seconds and no zone, and no empty slug', () => {
        service.create({ name: '  Hot Sale ', description: '  ', slug: ' ', startAt: '2026-12-01T00:00', endAt: '2026-12-31T23:59' })
            .subscribe();

        const request = http.expectOne(url);
        expect(request.request.method).toBe('POST');
        expect(request.request.body).toEqual({
            name: 'Hot Sale',
            description: null,
            startAt: '2026-12-01T00:00:00',
            endAt: '2026-12-31T23:59:00'
        });
        request.flush(backendCampaign());
    });

    it('sends the slug when the person chose one', () => {
        service.update('c1', { name: 'Hot Sale', slug: ' hot-sale-2 ', description: 'Algo', startAt: '2026-12-01T10:30', endAt: '2026-12-02T10:30' })
            .subscribe();

        const request = http.expectOne(`${url}/c1`);
        expect(request.request.method).toBe('PUT');
        expect(request.request.body).toMatchObject({ slug: 'hot-sale-2', description: 'Algo', startAt: '2026-12-01T10:30:00' });
        request.flush(backendCampaign());
    });

    it('activates and deactivates with POST', () => {
        service.activate('c1').subscribe();
        const activate = http.expectOne(`${url}/c1/activate`);
        expect(activate.request.method).toBe('POST');
        activate.flush(backendCampaign());

        service.deactivate('c1').subscribe();
        const deactivate = http.expectOne(`${url}/c1/deactivate`);
        expect(deactivate.request.method).toBe('POST');
        deactivate.flush(backendCampaign({ active: false, status: 'INACTIVE' }));
    });

    it('uploads the cover as multipart with the field "file" and removes it with DELETE', () => {
        const file = new File(['x'], 'portada.png', { type: 'image/png' });

        service.uploadCover('c1', file).subscribe();
        const upload = http.expectOne(`${url}/c1/cover`);
        expect(upload.request.method).toBe('POST');
        expect((upload.request.body as FormData).get('file')).toBeInstanceOf(File);
        upload.flush(backendCampaign());

        let removed: any;
        service.removeCover('c1').subscribe(value => (removed = value));
        const remove = http.expectOne(`${url}/c1/cover`);
        expect(remove.request.method).toBe('DELETE');
        remove.flush(backendCampaign({ coverImageUrl: null }));

        expect(removed.coverImageUrl).toBeNull();
    });

    it('maps the "send email on publish" option, unchecked when the backend does not say', () => {
        let marked: any;
        let plain: any;

        service.getById('c1').subscribe(value => (marked = value));
        http.expectOne(`${url}/c1`).flush(backendCampaign({ sendEmailOnPublish: true }));
        service.getById('c2').subscribe(value => (plain = value));
        http.expectOne(`${url}/c2`).flush(backendCampaign({ sendEmailOnPublish: undefined }));

        expect(marked.sendEmailOnPublish).toBe(true);
        expect(plain.sendEmailOnPublish).toBe(false);
        expect(plain.emailOutcome).toBeNull();
    });

    it('sends the option only when it was given, so whoever cannot send emails never sends the field', () => {
        const base = { name: 'Hot Sale', startAt: '2026-12-01T10:30', endAt: '2026-12-02T10:30' };

        service.create(base).subscribe();
        const withoutField = http.expectOne(url);
        expect(withoutField.request.body).not.toHaveProperty('sendEmailOnPublish');
        withoutField.flush(backendCampaign());

        service.create({ ...base, sendEmailOnPublish: true }).subscribe();
        const marked = http.expectOne(url);
        expect(marked.request.body.sendEmailOnPublish).toBe(true);
        marked.flush(backendCampaign({ sendEmailOnPublish: true }));

        service.update('c1', { ...base, sendEmailOnPublish: false }).subscribe();
        const unmarked = http.expectOne(`${url}/c1`);
        expect(unmarked.request.body.sendEmailOnPublish).toBe(false);
        unmarked.flush(backendCampaign());
    });

    it('maps what happened with the email when publishing', () => {
        let published: any;

        service.activate('c1').subscribe(value => (published = value));
        http.expectOne(`${url}/c1/activate`).flush(backendCampaign({
            emailOutcome: { code: 'NOT_STARTED', message: 'No se envió', recipients: null }
        }));

        expect(published.emailOutcome).toEqual({ code: 'NOT_STARTED', message: 'No se envió', recipients: null });
    });

    it('no longer has the independent email operations (audience, manual send, status)', () => {
        const methods = Object.getOwnPropertyNames(CampaignService.prototype);

        expect(methods).not.toContain('getEmailAudience');
        expect(methods).not.toContain('sendEmail');
        expect(methods).not.toContain('getEmailStatus');
    });
});
