import { Component, HostListener, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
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

  readonly user = this.auth.user;
  readonly mobileNavOpen = signal(false);
  readonly pageTitle = signal('Workspace');
  readonly accountName = computed(() => this.user()?.name?.trim() || 'Your account');
  readonly accountInitial = computed(() => (this.user()?.name?.trim() || this.user()?.email || 'U').charAt(0).toUpperCase());

  constructor() {
    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(() => {
        this.updatePageTitle();
        this.closeMobileNav();
      });
  }

  @HostListener('document:keydown.escape')
  closeOnEscape(): void {
    this.closeMobileNav();
  }

  closeMobileNav(): void {
    this.mobileNavOpen.set(false);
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
