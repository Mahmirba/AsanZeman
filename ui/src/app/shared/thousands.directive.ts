import { Directive, ElementRef, inject } from '@angular/core';
import { formatAmountInput } from './amount';

/**
 * Groups the digits of an sbui text input by thousands while the user types (an amount in rials).
 *
 * The inner `<input>` has already reported the typed text to the form when its `input` event reaches the host, so
 * after rewriting the text this sends one more `input` event: the form then holds the grouped text too, and the
 * second event finds nothing left to change.
 */
@Directive({
  selector: 'sbui-input[appThousands]',
  standalone: true,
  host: { '(input)': 'regroup($event)' },
})
export class ThousandsDirective {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  regroup(event: Event): void {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !this.host.nativeElement.contains(input)) return;
    const caret = input.selectionStart ?? input.value.length;
    const grouped = formatAmountInput(input.value, caret);
    if (grouped.text === input.value) return;
    input.value = grouped.text;
    input.setSelectionRange(grouped.caret, grouped.caret);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
}
