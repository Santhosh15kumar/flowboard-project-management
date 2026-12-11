import { Component, inject, signal } from '@angular/core';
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
  readonly recoveryReason = this.auth.recoveryReason;
  readonly verificationEmail = this.auth.verificationEmail;
  readonly resendingVerification = signal(false);
  readonly continuingAfterVerification = signal(false);
  readonly verificationSuccess = signal('');
  readonly verificationError = signal('');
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

  resendVerificationEmail(): void {
    if (this.resendingVerification() || this.continuingAfterVerification()) return;
    this.verificationSuccess.set('');
    this.verificationError.set('');
    this.resendingVerification.set(true);
    this.auth.resendVerificationEmail().subscribe({
      next: () => this.verificationSuccess.set('A new verification email has been sent. Check your inbox.'),
      error: (error: unknown) => {
        this.verificationError.set(this.actionError(error));
        this.resendingVerification.set(false);
      },
      complete: () => this.resendingVerification.set(false),
    });
  }

  continueAfterVerification(): void {
    if (this.continuingAfterVerification() || this.resendingVerification()) return;
    this.verificationSuccess.set('');
    this.verificationError.set('');
    this.continuingAfterVerification.set(true);
    this.auth.retryEmailVerification().subscribe({
      next: () => void this.router.navigateByUrl(this.returnUrl ?? '/', { replaceUrl: true }),
      error: (error: unknown) => {
        this.verificationError.set(this.auth.recoveryReason() === 'emailVerification'
          ? 'FlowBoard still sees this email as unverified. Open the latest verification email, then try again.'
          : this.actionError(error));
        this.continuingAfterVerification.set(false);
      },
      complete: () => this.continuingAfterVerification.set(false),
    });
  }

  private actionError(error: unknown): string {
    return error instanceof Error ? error.message : 'We could not complete that action. Please try again.';
  }

  private navigateToLogin(): void {
    void this.router.navigate(['/login'], {
      replaceUrl: true,
      queryParams: this.returnUrl ? { returnUrl: this.returnUrl } : undefined,
    });
  }
}
