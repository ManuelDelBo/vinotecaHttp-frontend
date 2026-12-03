import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';

import { DatetimePicker } from './datetime-picker';

@Component({
    imports: [DatetimePicker, ReactiveFormsModule],
    template: `<app-datetime-picker inputId="start" label="inicio" defaultTime="08:30" [min]="min" [max]="max"
                                   [formControl]="control" />`
})
class Host {
    control = new FormControl<string>('', { nonNullable: true });
    min = '';
    max = '';
}

describe('DatetimePicker', () => {
    const setup = async () => {
        await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();

        const fixture = TestBed.createComponent(Host);
        fixture.detectChanges();
        await fixture.whenStable();

        const picker = fixture.debugElement.children[0].componentInstance as DatetimePicker;
        const timeInput = (): HTMLInputElement => fixture.nativeElement.querySelector('input[type="time"]');

        return { fixture, picker, host: fixture.componentInstance, timeInput };
    };

    it('shows the value the form gives it, split into day and time, without any zone conversion', async () => {
        const { fixture, picker, host, timeInput } = await setup();

        host.control.setValue('2026-12-01T10:30');
        fixture.detectChanges();
        await fixture.whenStable();

        expect(picker.date()).toBe('2026-12-01');
        expect(picker.time()).toBe('10:30');
        expect(timeInput().value).toBe('10:30');
    });

    it('accepts the backend format with seconds and fractions', async () => {
        const { picker, host, fixture } = await setup();

        host.control.setValue('2026-12-31T23:59:00.500');
        fixture.detectChanges();

        expect(picker.date()).toBe('2026-12-31');
        expect(picker.time()).toBe('23:59');
    });

    it('emits the complete local value when the time changes', async () => {
        const { fixture, host, timeInput } = await setup();

        host.control.setValue('2026-12-01T10:30');
        fixture.detectChanges();

        timeInput().value = '18:45';
        timeInput().dispatchEvent(new Event('input'));

        expect(host.control.value).toBe('2026-12-01T18:45');
    });

    it('fills in the default time when a day is chosen without a time', async () => {
        const { picker, host } = await setup();

        picker.onDateChange('2026-12-24');

        expect(host.control.value).toBe('2026-12-24T08:30');
    });

    it('keeps the time already chosen when the day changes', async () => {
        const { fixture, picker, host } = await setup();

        host.control.setValue('2026-12-01T10:30');
        fixture.detectChanges();
        picker.onDateChange('2026-12-24');

        expect(host.control.value).toBe('2026-12-24T10:30');
    });

    it('emits an empty value, never half a date, when the time is cleared or the day is cleared', async () => {
        const { fixture, picker, host, timeInput } = await setup();

        host.control.setValue('2026-12-01T10:30');
        fixture.detectChanges();

        timeInput().value = '';
        timeInput().dispatchEvent(new Event('input'));
        expect(host.control.value).toBe('');

        picker.onTimeChange('10:30');
        expect(host.control.value).toBe('2026-12-01T10:30');

        picker.onDateChange('');
        expect(host.control.value).toBe('');
    });

    it('uses the day part of min and max, and sensible fallbacks', async () => {
        const { fixture, picker, host } = await setup();

        expect(picker.minDate()).toBe('2020-01-01');
        expect(picker.maxDate()).toBe('2100-12-31');

        host.min = '2026-12-01T10:00';
        host.max = '2026-12-31T23:59';
        fixture.detectChanges();

        expect(picker.minDate()).toBe('2026-12-01');
        expect(picker.maxDate()).toBe('2026-12-31');
    });

    it('can be disabled from the form', async () => {
        const { fixture, host, timeInput } = await setup();

        host.control.disable();
        fixture.detectChanges();

        expect(timeInput().disabled).toBe(true);
    });

    it('says the time is Argentina time', async () => {
        const { fixture } = await setup();

        expect(fixture.nativeElement.textContent).toContain('Hora de Argentina');
    });
});
