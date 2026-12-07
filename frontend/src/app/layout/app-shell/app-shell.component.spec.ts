import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { AppShellComponent } from './app-shell.component';

describe('AppShellComponent mobile navigation accessibility', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [AppShellComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: { user: signal({ id: 2, email: 'person@example.test' }), logout: vi.fn() } },
      ],
    });
  });

  it('removes closed mobile links from navigation and restores menu focus after dismissal', async () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.mobileViewport.set(true);
    fixture.detectChanges();

    const sidebar = fixture.nativeElement.querySelector('aside') as HTMLElement;
    const menu = fixture.nativeElement.querySelector('.menu-toggle') as HTMLButtonElement;
    menu.style.display = 'grid';
    expect(sidebar.hasAttribute('inert')).toBe(true);
    expect(sidebar.getAttribute('aria-hidden')).toBe('true');
    expect(menu.getAttribute('aria-expanded')).toBe('false');

    component.toggleMobileNav();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(sidebar.hasAttribute('inert')).toBe(false);
    expect(sidebar.getAttribute('aria-hidden')).toBeNull();
    expect(document.activeElement).toBe(sidebar.querySelector('a'));

    component.closeOnEscape();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(sidebar.hasAttribute('inert')).toBe(true);
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(menu);
    fixture.destroy();
  });

  it('moves focus to the page heading when a mobile navigation link closes the sidebar', async () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.mobileViewport.set(true);
    (fixture.nativeElement.querySelector('.menu-toggle') as HTMLButtonElement).style.display = 'grid';
    component.toggleMobileNav();
    fixture.detectChanges();
    await fixture.whenStable();

    component.onSidebarNavigation();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.mobileNavOpen()).toBe(false);
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.page-context h1'));
    fixture.destroy();
  });

  it('restores focus to the menu button when the mobile backdrop closes navigation', async () => {
    const fixture = TestBed.createComponent(AppShellComponent);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.mobileViewport.set(true);
    (fixture.nativeElement.querySelector('.menu-toggle') as HTMLButtonElement).style.display = 'grid';
    component.toggleMobileNav();
    fixture.detectChanges();
    await fixture.whenStable();

    (fixture.nativeElement.querySelector('.nav-backdrop') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.mobileNavOpen()).toBe(false);
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.menu-toggle'));
    fixture.destroy();
  });
});
