import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { InputComponent } from '@sbui/forms';
import { ThousandsDirective } from './thousands.directive';

@Component({
  standalone: true,
  imports: [InputComponent, ReactiveFormsModule, ThousandsDirective],
  template: '<sbui-input id="amount" appThousands [formControl]="control" />',
})
class Host {
  readonly control = new FormControl('', { nonNullable: true });
}

const grouped = (n: number) => new Intl.NumberFormat('fa-IR').format(n);

async function setup() {
  const fixture = TestBed.createComponent(Host);
  fixture.detectChanges();
  await fixture.whenStable();
  const input = (fixture.nativeElement as HTMLElement).querySelector('input') as HTMLInputElement;
  const type = (value: string) => {
    input.value = value;
    input.setSelectionRange(value.length, value.length);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  return { fixture, input, type, control: fixture.componentInstance.control };
}

describe('ThousandsDirective', () => {
  it('groups the digits as they are typed and gives the form the grouped text', async () => {
    const { input, type, control } = await setup();
    type('1234567');
    expect(input.value).toBe(grouped(1234567));
    expect(control.value).toBe(grouped(1234567));
  });

  it('keeps the caret at the end while typing at the end', async () => {
    const { input, type } = await setup();
    type('12345');
    expect(input.selectionStart).toBe(input.value.length);
  });

  it('leaves text alone that is already grouped (no second event)', async () => {
    const { input, type, control } = await setup();
    type('1234');
    const changes = vi.fn();
    control.valueChanges.subscribe(changes);
    type(grouped(1234));
    expect(input.value).toBe(grouped(1234));
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it('empties the field when no digit is left', async () => {
    const { input, type, control } = await setup();
    type('abc');
    expect(input.value).toBe('');
    expect(control.value).toBe('');
  });
});
