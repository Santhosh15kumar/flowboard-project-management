import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthLayoutComponent } from '../../components/auth-layout/auth-layout.component';
import { AuthService } from '../../../../core/auth/auth.service';

@Component({
  selector: 'app-login-page',
  standalone: true,
  imports: [AuthLayoutComponent, ReactiveFormsModule, RouterLink],
  templateUrl: './login-page.component.html',
  styleUrl: './login-page.component.scss',
})
export class LoginPageComponent {
  private readonly formBuilder = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly submitting = signal(false);
  readonly showPassword = signal(false);
  readonly errorMessage = signal('');
  readonly recoveryReason = this.auth.recoveryReason;
  readonly verificationEmail = this.auth.verificationEmail;
  readonly resendingVerification = signal(false);
  readonly continuingAfterVerification = signal(false);
  readonly verificationSuccess = signal('');
  readonly verificationError = signal('');
  readonly form = this.formBuilder.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  togglePasswordVisibility(): void {
    this.showPassword.update((visible) => !visible);
  }

  submit(): void {
    this.errorMessage.set('');
    this.verificationSuccess.set('');
    this.verificationError.set('');
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.submitting.set(true);
    this.auth.login(this.form.getRawValue()).subscribe({
      next: () => {
        const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
        const destination = returnUrl?.startsWith('/') && !returnUrl.startsWith('//') ? returnUrl : '/';
        void this.router.navigateByUrl(destination);
      },
      error: (error: unknown) => {
        if (this.auth.recoveryReason() !== 'emailVerification') {
          this.errorMessage.set(this.getErrorMessage(error));
        }
        this.submitting.set(false);
      },
      complete: () => this.submitting.set(false),
    });
  }

  resendVerificationEmail(): void {
    if (this.resendingVerification() || this.continuingAfterVerification()) return;
    this.verificationSuccess.set('');
    this.verificationError.set('');
    this.resendingVerification.set(true);
    this.auth.resendVerificationEmail().subscribe({
      next: () => this.verificationSuccess.set('A new verification email has been sent. Check your inbox.'),
      error: (error: unknown) => {
        const message = this.getActionErrorMessage(error);
        if (this.auth.recoveryReason() === 'emailVerification') this.verificationError.set(message);
        else this.errorMessage.set(message);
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
      next: () => void this.navigateAfterLogin(),
      error: (error: unknown) => {
        if (this.auth.recoveryReason() === 'emailVerification') {
          this.verificationError.set('FlowBoard still sees this email as unverified. Open the latest verification email, then try again.');
        } else {
          this.errorMessage.set(this.getActionErrorMessage(error));
        }
        this.continuingAfterVerification.set(false);
      },
      complete: () => this.continuingAfterVerification.set(false),
    });
  }

  signOutFromVerification(): void {
    this.auth.logout();
  }

  private async navigateAfterLogin(): Promise<void> {
    const returnUrl = this.route.snapshot.queryParamMap.get('returnUrl');
    const destination = returnUrl?.startsWith('/') && !returnUrl.startsWith('//') ? returnUrl : '/';
    await this.router.navigateByUrl(destination);
  }

  private getActionErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : 'We could not complete that action. Please try again.';
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      const apiMessage = error.error && typeof error.error === 'object' && 'message' in error.error
        ? String(error.error.message)
        : '';
      if (error.status === 401) return 'Your sign-in succeeded, but FlowBoard could not verify your application profile. Please retry.';
      if (error.status === 0) return 'Unable to reach FlowBoard. Check your connection and try again.';
      return apiMessage || 'We could not sign you in. Please try again.';
    }
    return error instanceof Error ? error.message : 'We could not sign you in. Please try again.';
  }
}
