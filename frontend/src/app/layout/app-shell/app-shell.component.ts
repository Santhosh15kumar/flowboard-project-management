import { Component, ElementRef, HostListener, Injector, ViewChild, afterNextRender, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { DOCUMENT } from '@angular/common';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './app-shell.component.html',
  styleUrl: './app-shell.component.scss',
})
export class AppShellComponent {
  private readonly router = inject(Router);
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly auth = inject(AuthService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);

  @ViewChild('menuButton') private menuButton?: ElementRef<HTMLButtonElement>;
  @ViewChild('sidebar') private sidebar?: ElementRef<HTMLElement>;
  @ViewChild('pageTitleElement') private pageTitleElement?: ElementRef<HTMLHeadingElement>;

  readonly user = this.auth.user;
  readonly mobileNavOpen = signal(false);
  readonly mobileViewport = signal(false);
  readonly pageTitle = signal('Workspace');
  readonly accountName = computed(() => this.user()?.name?.trim() || 'Your account');
  readonly accountInitial = computed(() => (this.user()?.name?.trim() || this.user()?.email || 'U').charAt(0).toUpperCase());

  constructor() {
    this.updateMobileViewport();
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => {
        this.updatePageTitle();
        this.closeMobileNav();
      });
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    if (this.mobileNavOpen() && this.mobileViewport()) this.closeMobileNav();
  }

  @HostListener('window:resize')
  updateMobileViewport(): void {
    this.mobileViewport.set(this.document.defaultView?.matchMedia?.('(max-width: 720px)').matches ?? false);
    if (!this.mobileViewport()) this.mobileNavOpen.set(false);
  }

  toggleMobileNav(): void {
    if (this.mobileNavOpen()) {
      this.closeMobileNav();
      return;
    }
    this.mobileNavOpen.set(true);
    afterNextRender(() => this.sidebar?.nativeElement.querySelector<HTMLElement>('a[href]')?.focus(), { injector: this.injector });
  }

  closeMobileNav(restoreMenuFocus = true): void {
    const wasOpen = this.mobileNavOpen();
    this.mobileNavOpen.set(false);
    if (wasOpen && restoreMenuFocus && this.mobileViewport()) {
      afterNextRender(() => this.menuButton?.nativeElement.focus(), { injector: this.injector });
    }
  }

  onSidebarNavigation(): void {
    if (!this.mobileNavOpen() || !this.mobileViewport()) return;
    this.closeMobileNav(false);
    afterNextRender(() => this.pageTitleElement?.nativeElement.focus(), { injector: this.injector });
  }

  signOut(): void {
    this.auth.logout();
  }

  private updatePageTitle(): void {
    let activeRoute = this.activatedRoute;
    while (activeRoute.firstChild) activeRoute = activeRoute.firstChild;
    const title = activeRoute.snapshot?.data?.['title'];
    this.pageTitle.set(typeof title === 'string' ? title : 'Workspace');
  }
}
