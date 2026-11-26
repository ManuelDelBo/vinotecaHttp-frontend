import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';

import { PasswordToggle } from './password-toggle';

@Component({
  imports: [PasswordToggle, ReactiveFormsModule],
  template: `
    <form [formGroup]="form">
      <app-password-toggle label="contraseña nueva">
        <input id="first" type="password" formControlName="first" />
      </app-password-toggle>
      <app-password-toggle label="repetición de la contraseña">
        <input id="second" type="password" formControlName="second" />
      </app-password-toggle>
    </form>
  `
})
class Host {
  form = new FormGroup({
    first: new FormControl('', Validators.required),
    second: new FormControl('')
  });
}

describe('PasswordToggle', () => {
  let element: HTMLElement;
  let host: Host;
  let fixtureRef: ReturnType<typeof TestBed.createComponent<Host>>;

  const input = (id: string) => element.querySelector(`#${id}`) as HTMLInputElement;
  const button = (index: number) => element.querySelectorAll('button')[index] as HTMLButtonElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();

    fixtureRef = TestBed.createComponent(Host);
    host = fixtureRef.componentInstance;
    element = fixtureRef.nativeElement;
    fixtureRef.detectChanges();
  });

  it('starts hidden and shows the password when the eye is pressed, hiding it again on the second press', () => {
    expect(input('first').type).toBe('password');

    button(0).click();
    fixtureRef.detectChanges();
    expect(input('first').type).toBe('text');

    button(0).click();
    fixtureRef.detectChanges();
    expect(input('first').type).toBe('password');
  });

  it('keeps the typed value and the validation when switching between password and text', () => {
    input('first').value = 'clave1234';
    input('first').dispatchEvent(new Event('input'));
    expect(host.form.controls.first.value).toBe('clave1234');

    button(0).click();
    fixtureRef.detectChanges();

    expect(input('first').value).toBe('clave1234');
    expect(host.form.controls.first.value).toBe('clave1234');
    expect(host.form.controls.first.valid).toBe(true);

    input('first').value = '';
    input('first').dispatchEvent(new Event('input'));
    expect(host.form.controls.first.invalid).toBe(true);
  });

  it('works independently on each field of the same form', () => {
    button(0).click();
    fixtureRef.detectChanges();

    expect(input('first').type).toBe('text');
    expect(input('second').type).toBe('password');

    button(1).click();
    fixtureRef.detectChanges();
    expect(input('first').type).toBe('text');
    expect(input('second').type).toBe('text');

    button(0).click();
    fixtureRef.detectChanges();
    expect(input('first').type).toBe('password');
    expect(input('second').type).toBe('text');
  });

  it('is accessible: a real button with a name that says what it does and its state', () => {
    expect(button(0).type).toBe('button');
    expect(button(0).getAttribute('aria-label')).toBe('Mostrar contraseña nueva');
    expect(button(0).getAttribute('aria-pressed')).toBe('false');
    expect(button(1).getAttribute('aria-label')).toBe('Mostrar repetición de la contraseña');

    button(0).click();
    fixtureRef.detectChanges();

    expect(button(0).getAttribute('aria-label')).toBe('Ocultar contraseña nueva');
    expect(button(0).getAttribute('aria-pressed')).toBe('true');
    // El otro campo conserva su propio texto.
    expect(button(1).getAttribute('aria-label')).toBe('Mostrar repetición de la contraseña');
    // El ícono es decorativo: el nombre lo da el botón.
    expect(element.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('does not submit the form when the eye is pressed', () => {
    const submit = vi.fn();
    element.querySelector('form')!.addEventListener('submit', submit);

    button(0).click();

    expect(submit).not.toHaveBeenCalled();
  });

  it('leaves room for the icon inside the field', () => {
    expect(input('first').style.paddingRight).toBe('48px');
  });
});
