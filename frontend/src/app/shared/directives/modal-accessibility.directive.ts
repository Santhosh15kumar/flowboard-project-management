import { DOCUMENT } from '@angular/common';
import { AfterViewInit, Directive, ElementRef, EventEmitter, HostListener, OnDestroy, Output, inject } from '@angular/core';

@Directive({
  selector: '[appModalAccessibility]',
  standalone: true,
})
export class ModalAccessibilityDirective implements AfterViewInit, OnDestroy {
  private readonly element: HTMLElement = inject(ElementRef).nativeElement as HTMLElement;
  private readonly document = inject(DOCUMENT);
  private readonly returnFocus = this.asFocusable(this.document.activeElement);
  private readonly inertSiblings = new Map<Element, boolean>();

  @Output() readonly modalEscape = new EventEmitter<void>();

  ngAfterViewInit(): void {
    this.setBackgroundInert();
    const target = this.element.querySelector<HTMLElement>('[data-modal-initial-focus], [autofocus]')
      ?? this.getFocusableElements()[0]
      ?? this.element;
    if (target === this.element && !this.element.hasAttribute('tabindex')) this.element.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }

  ngOnDestroy(): void {
    for (const [element, wasInert] of this.inertSiblings) {
      if (!wasInert && element.isConnected) element.removeAttribute('inert');
    }
    this.inertSiblings.clear();

    if (this.isUsable(this.returnFocus)) this.returnFocus.focus({ preventScroll: true });
  }

  @HostListener('keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.modalEscape.emit();
      return;
    }

    if (event.key !== 'Tab') return;
    const focusable = this.getFocusableElements();
    if (focusable.length === 0) {
      event.preventDefault();
      this.element.focus();
      return;
    }

    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = this.document.activeElement;
    if (event.shiftKey && (active === first || !this.element.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !this.element.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  }

  private getFocusableElements(): HTMLElement[] {
    return Array.from(this.element.querySelectorAll<HTMLElement>(
      'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]',
    )).filter((candidate) =>
      candidate.tabIndex >= 0
      && !candidate.matches(':disabled')
      && !candidate.closest('[hidden], [inert], [aria-hidden="true"]'),
    );
  }

  private setBackgroundInert(): void {
    let branch: Element = this.element;
    let parent = branch.parentElement;
    while (parent) {
      for (const sibling of Array.from(parent.children)) {
        if (sibling === branch) continue;
        const wasInert = sibling.hasAttribute('inert');
        this.inertSiblings.set(sibling, wasInert);
        if (!wasInert) sibling.setAttribute('inert', '');
      }
      if (parent === this.document.body) break;
      branch = parent;
      parent = parent.parentElement;
    }
  }

  private asFocusable(element: Element | null): HTMLElement | null {
    return element && 'focus' in element ? element as HTMLElement : null;
  }

  private isUsable(element: HTMLElement | null): element is HTMLElement {
    return !!element
      && element.isConnected
      && !element.matches(':disabled')
      && !element.closest('[hidden], [inert], [aria-hidden="true"]');
  }
}
