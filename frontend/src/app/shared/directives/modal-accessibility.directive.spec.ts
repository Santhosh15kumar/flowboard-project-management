import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ModalAccessibilityDirective } from './modal-accessibility.directive';

@Component({
  standalone: true,
  imports: [ModalAccessibilityDirective],
  template: `
    <button type="button" (click)="open = true">Open modal</button>
    @if (open) {
      <section role="dialog" aria-modal="true" aria-labelledby="modal-title" appModalAccessibility (modalEscape)="open = false">
        <h2 id="modal-title">Example dialog</h2>
        <button type="button" data-modal-initial-focus>Cancel</button>
        <button type="button">Continue</button>
      </section>
    }
  `,
})
class ModalHostComponent {
  open = false;
}

describe('ModalAccessibilityDirective', () => {
  beforeEach(() => TestBed.configureTestingModule({ imports: [ModalHostComponent] }));

  it('sets initial focus, makes background siblings inert, traps Tab, handles Escape, and restores focus', () => {
    const fixture = TestBed.createComponent(ModalHostComponent);
    fixture.detectChanges();
    const trigger = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    trigger.focus();
    trigger.click();
    fixture.detectChanges();

    const dialog = fixture.nativeElement.querySelector('[role="dialog"]') as HTMLElement;
    const cancel = dialog.querySelector('[data-modal-initial-focus]') as HTMLButtonElement;
    const continueButton = dialog.querySelectorAll('button')[1];
    expect(document.activeElement).toBe(cancel);
    expect(trigger.hasAttribute('inert')).toBe(true);

    const backwardsTab = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
    cancel.dispatchEvent(backwardsTab);
    expect(backwardsTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(continueButton);

    const forwardsTab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    continueButton.dispatchEvent(forwardsTab);
    expect(forwardsTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(cancel);

    cancel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="dialog"]')).toBeNull();
    expect(trigger.hasAttribute('inert')).toBe(false);
    expect(document.activeElement).toBe(trigger);
    fixture.destroy();
  });
});
