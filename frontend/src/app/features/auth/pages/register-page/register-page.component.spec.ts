import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Observable, Subject, of, throwError } from 'rxjs';
import { AuthService } from '../../../../core/auth/auth.service';
import { RegisterPageComponent } from './register-page.component';

describe('RegisterPageComponent', () => {
  let register: ReturnType<typeof vi.fn>;

  function createFixture() {
    const fixture = TestBed.createComponent(RegisterPageComponent);
    fixture.detectChanges();
    fixture.componentInstance.form.setValue({
      name: 'Alex Morgan',
      email: 'alex@example.test',
      password: 'a-secure-password',
    });
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => {
    register = vi.fn((): Observable<void> => of(undefined));
    TestBed.configureTestingModule({
      imports: [RegisterPageComponent],
      providers: [
        provideRouter([{ path: 'login', component: RegisterPageComponent }]),
        { provide: AuthService, useValue: { register } },
      ],
    });
  });

  it('shows the email verification success state and clears only the password', () => {
    const fixture = createFixture();
    fixture.componentInstance.submit();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('#success-title')?.textContent).toContain('Check your email');
    expect(fixture.nativeElement.querySelector('.registration-success')?.textContent).toContain('Verify your email address before signing in');
    expect(fixture.componentInstance.form.controls.password.value).toBe('');
    expect(fixture.componentInstance.form.controls.name.value).toBe('Alex Morgan');
    expect(fixture.componentInstance.form.controls.email.value).toBe('alex@example.test');
    fixture.destroy();
  });

  it('navigates to Login from the success state', async () => {
    const fixture = createFixture();
    fixture.componentInstance.submit();
    fixture.detectChanges();

    (fixture.nativeElement.querySelector('.login-button') as HTMLAnchorElement).click();
    await fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/login');
    fixture.destroy();
  });

  it('keeps existing form validation and password requirements', () => {
    const fixture = TestBed.createComponent(RegisterPageComponent);
    fixture.detectChanges();
    fixture.componentInstance.form.setValue({ name: '', email: 'not-an-email', password: 'short' });

    fixture.componentInstance.submit();
    fixture.detectChanges();

    expect(register).not.toHaveBeenCalled();
    expect(fixture.componentInstance.form.controls.name.touched).toBe(true);
    expect(fixture.componentInstance.form.controls.email.invalid).toBe(true);
    expect(fixture.componentInstance.form.controls.password.hasError('minlength')).toBe(true);
    fixture.destroy();
  });

  it('prevents duplicate submissions while the registration request is pending', () => {
    const pending = new Subject<void>();
    register.mockReturnValue(pending.asObservable());
    const fixture = createFixture();

    fixture.componentInstance.submit();
    fixture.componentInstance.submit();
    fixture.detectChanges();

    expect(register).toHaveBeenCalledOnce();
    expect(fixture.componentInstance.submitting()).toBe(true);
    expect((fixture.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement | null)?.disabled).toBe(true);

    pending.next();
    pending.complete();
    fixture.detectChanges();
    expect(fixture.componentInstance.registrationComplete()).toBe(true);
    expect(fixture.componentInstance.submitting()).toBe(false);
    fixture.destroy();
  });

  it('shows registration failures without displaying success', () => {
    register.mockReturnValue(throwError(() => new Error('That email is already registered.')));
    const fixture = createFixture();

    fixture.componentInstance.submit();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('That email is already registered.');
    expect(fixture.nativeElement.querySelector('#success-title')).toBeNull();
    expect(fixture.componentInstance.form.controls.password.value).toBe('a-secure-password');
    fixture.destroy();
  });

  it('shows a recoverable error and no success state when account creation succeeds but verification email sending fails', () => {
    const errorMessage = 'Your account was created, but we could not send the verification email. Please sign in to request another email.';
    register.mockReturnValue(throwError(() => new Error(errorMessage)));
    const fixture = createFixture();

    fixture.componentInstance.submit();
    fixture.detectChanges();

    return fixture.whenStable().then(() => {
      fixture.detectChanges();
      expect(register).toHaveBeenCalledOnce();
      expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain(errorMessage);
      expect(fixture.nativeElement.querySelector('#success-title')).toBeNull();
      expect(fixture.componentInstance.registrationComplete()).toBe(false);
      expect(fixture.componentInstance.form.controls.name.value).toBe('Alex Morgan');
      expect(fixture.componentInstance.form.controls.email.value).toBe('alex@example.test');
      fixture.destroy();
    });
  });
});
