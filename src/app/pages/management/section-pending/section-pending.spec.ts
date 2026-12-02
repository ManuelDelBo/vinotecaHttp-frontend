import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';

import { SectionPending } from './section-pending';

describe('SectionPending', () => {
    const render = async (data: Record<string, unknown>) => {
        await TestBed.configureTestingModule({
            imports: [SectionPending],
            providers: [provideRouter([]), { provide: ActivatedRoute, useValue: { snapshot: { data } } }]
        }).compileComponents();

        const fixture = TestBed.createComponent(SectionPending);
        fixture.detectChanges();

        return fixture.nativeElement as HTMLElement;
    };

    it('shows the title of the route and a way back to the management home', async () => {
        const element = await render({ title: 'Campañas' });

        expect(element.querySelector('h1')?.textContent).toContain('Campañas');
        expect(element.querySelector('a')?.getAttribute('href')).toBe('/management');
    });

    it('has a neutral title when the route gives none', async () => {
        expect((await render({})).querySelector('h1')?.textContent).toContain('Próximamente');
    });
});
