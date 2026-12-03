import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { PublicCampaign } from '../../models/offers';
import { OffersService } from '../../services/offers.service';
import { FeaturedCampaign } from './featured-campaign';

const campaign = (overrides: Partial<PublicCampaign> = {}): PublicCampaign => ({
    id: 'c1',
    name: 'Hot Sale',
    description: 'Los mejores vinos con descuento',
    slug: 'hot-sale',
    coverImageUrl: 'http://localhost:8080/uploads/campaigns/hot.jpg',
    startAt: '2026-01-01T00:00:00',
    endAt: '2026-12-31T00:00:00',
    promotionCount: 2,
    promotions: [],
    ...overrides
});

describe('FeaturedCampaign (banner del Home)', () => {
    let fixture: ComponentFixture<FeaturedCampaign>;
    const campaigns = signal<PublicCampaign[]>([]);

    const root = () => fixture.nativeElement as HTMLElement;

    const create = async (list: PublicCampaign[]) => {
        campaigns.set(list);
        await TestBed.configureTestingModule({
            imports: [FeaturedCampaign],
            providers: [
                provideRouter([]),
                { provide: OffersService, useValue: { featuredCampaign: computed(() => campaigns()[0] ?? null) } }
            ]
        }).compileComponents();

        fixture = TestBed.createComponent(FeaturedCampaign);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
    };

    it('shows the most recent campaign with name, description and cover', async () => {
        await create([campaign(), campaign({ id: 'c2', name: 'Otra', slug: 'otra' })]);

        expect(root().querySelector('h2')?.textContent).toBe('Hot Sale');
        expect(root().querySelector('.tagline')?.textContent).toContain('Los mejores vinos con descuento');
        expect(root().querySelector('img.banner-cover')?.getAttribute('src')).toBe('http://localhost:8080/uploads/campaigns/hot.jpg');
        expect(root().textContent).not.toContain('Otra');
    });

    it('links «Ver campaña» to /campaigns/:slug', async () => {
        await create([campaign()]);

        const link = root().querySelector('a.banner-link')!;

        expect(link.textContent).toContain('Ver campaña');
        expect(link.getAttribute('href')).toBe('/campaigns/hot-sale');
    });

    it('omits the description when there is none', async () => {
        await create([campaign({ description: null })]);

        expect(root().querySelector('.tagline')).toBeNull();
    });

    it('uses the visual fallback without a cover', async () => {
        await create([campaign({ coverImageUrl: null })]);

        expect(root().querySelector('img')).toBeNull();
        expect(root().querySelector('[data-testid="cover-fallback"]')?.textContent?.trim()).toBe('H');
    });

    it('falls back when the cover image cannot be loaded', async () => {
        await create([campaign()]);

        root().querySelector('img')!.dispatchEvent(new Event('error'));
        fixture.detectChanges();

        expect(root().querySelector('img')).toBeNull();
        expect(root().querySelector('[data-testid="cover-fallback"]')).not.toBeNull();
    });

    it('renders nothing at all when there are no campaigns', async () => {
        await create([]);

        expect(root().querySelector('section, article, a, img')).toBeNull();
    });

    it('is accessible: labelled section, heading, native link with a descriptive name, decorative fallback hidden', async () => {
        await create([campaign({ coverImageUrl: null })]);

        const section = root().querySelector('section')!;

        expect(root().querySelector(`#${section.getAttribute('aria-labelledby')}`)?.textContent).toBe('Hot Sale');
        expect(root().querySelector('a.banner-link')?.getAttribute('aria-label')).toBe('Ver campaña Hot Sale');
        expect(root().querySelector('[data-testid="cover-fallback"]')?.getAttribute('aria-hidden')).toBe('true');
        expect(root().querySelector('button')).toBeNull();
    });
});
