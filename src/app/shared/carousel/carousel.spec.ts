import { TestBed } from '@angular/core/testing';

import { Carousel } from './carousel';

describe('Carousel', () => {
    const setup = () => {
        const fixture = TestBed.createComponent(Carousel);
        fixture.componentRef.setInput('label', 'Vinos');
        fixture.detectChanges();
        const root = fixture.nativeElement as HTMLElement;
        const track = root.querySelector<HTMLElement>('.track')!;
        Object.defineProperties(track, { clientWidth: { value: 400 }, scrollWidth: { value: 1000 } });
        track.scrollBy = vi.fn();
        return { fixture, root, track };
    };

    it('enables only the arrow that can move', () => {
        const { fixture, root, track } = setup();
        const [previous, next] = Array.from(root.querySelectorAll('button'));

        fixture.componentInstance.update();
        fixture.detectChanges();
        expect([previous.disabled, next.disabled]).toEqual([true, false]);

        track.scrollLeft = 600;
        track.dispatchEvent(new Event('scroll'));
        fixture.detectChanges();
        expect([previous.disabled, next.disabled]).toEqual([false, true]);
    });

    it('scrolls forwards and backwards', () => {
        const { fixture, track } = setup();

        fixture.componentInstance.move(1);
        expect(track.scrollBy).toHaveBeenLastCalledWith({ left: 360, behavior: 'smooth' });

        fixture.componentInstance.move(-1);
        expect(track.scrollBy).toHaveBeenLastCalledWith({ left: -360, behavior: 'smooth' });
    });
});
