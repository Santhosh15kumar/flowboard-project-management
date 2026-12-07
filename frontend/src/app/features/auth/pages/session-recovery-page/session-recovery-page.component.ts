import { Component, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../../../core/auth/auth.service';
import { safeReturnUrl } from '../../../../core/auth/auth-routing.utils';

@Component({
  selector: 'app-session-recovery-page',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './session-recovery-page.component.html',
  styleUrl: './session-recovery-page.component.scss',
})
export class SessionRecoveryPageComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  readonly retrying = this.auth.restoringSession;
  readonly errorMessage = this.auth.recoveryError;
  private readonly returnUrl = safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'));

  constructor() {
    if (this.auth.status() === 'authenticated') {
      void this.router.navigateByUrl(this.returnUrl ?? '/', { replaceUrl: true });
    } else if (this.auth.status() === 'anonymous') {
      this.navigateToLogin();
    }
  }

  async retry(): Promise<void> {
    if (this.retrying()) return;
    await this.auth.restoreSession();

    if (this.auth.status() === 'authenticated') {
      void this.router.navigateByUrl(this.returnUrl ?? '/', { replaceUrl: true });
    } else if (this.auth.status() === 'anonymous') {
      this.navigateToLogin();
    }
  }

  signOut(): void {
    this.auth.logout();
  }

  private navigateToLogin(): void {
    void this.router.navigate(['/login'], {
      replaceUrl: true,
      queryParams: this.returnUrl ? { returnUrl: this.returnUrl } : undefined,
    });
  }
}
