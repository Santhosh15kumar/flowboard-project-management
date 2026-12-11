import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { User } from 'firebase/auth';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../api.config';
import { authInterceptor } from '../interceptors/auth.interceptor';
import { AuthService } from './auth.service';
import { FirebaseAuthClient } from './firebase-auth.client';

const API_URL = 'http://localhost:5000/api';

class FirebaseAuthClientStub {
  currentUser: User | null = null;
  readonly setSessionPersistence = vi.fn(async () => undefined);
  readonly login = vi.fn(async (_email: string, _password: string) => this.setCurrentUser(createFirebaseUser('login-user')));
  readonly register = vi.fn(async (_email: string, _password: string, _name: string) => {
    this.currentUser = createFirebaseUser('register-user');
    return this.currentUser;
  });
  readonly sendVerificationEmail = vi.fn(async (_user: User) => undefined);
  readonly logout = vi.fn(async () => { this.setCurrentUser(null); });
  readonly getIdToken = vi.fn(async () => this.currentUser ? 'firebase-id-token' : null);
  private readonly listeners = new Set<(user: User | null) => void>();

  observeAuthState(next: (user: User | null) => void): () => void {
    this.listeners.add(next);
    queueMicrotask(() => next(this.currentUser));
    return () => this.listeners.delete(next);
  }

  setCurrentUser(user: User | null): User | null {
    this.currentUser = user;
    for (const listener of this.listeners) listener(user);
    return user;
  }
}

function createFirebaseUser(uid: string): User {
  return {
    uid,
    email: `${uid}@example.test`,
    displayName: null,
    getIdToken: vi.fn(async () => 'firebase-id-token'),
  } as unknown as User;
}

describe('AuthService Firebase session handling', () => {
  let auth: AuthService;
  let http: HttpTestingController;
  let firebase: FirebaseAuthClientStub;

  async function expectProfileRequest() {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    const provision = http.expectOne(`${API_URL}/auth/provision`);
    expect(provision.request.method).toBe('POST');
    provision.flush({ success: true, data: { user: { id: 7, email: 'person@example.test' } } });
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    return http.expectOne(`${API_URL}/auth/me`);
  }

  async function signInWithUnverifiedEmail(): Promise<void> {
    await auth.restoreSession();
    const login = firstValueFrom(auth.login({ email: 'person@example.test', password: 'password' }));
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    const provision = http.expectOne(`${API_URL}/auth/provision`);
    provision.flush({
      success: false,
      code: 'EMAIL_VERIFICATION_REQUIRED',
      message: 'Verify your email address to continue using FlowBoard.',
    }, { status: 403, statusText: 'Forbidden' });
    await expect(login).rejects.toMatchObject({ status: 403 });
  }

  beforeEach(() => {
    sessionStorage.clear();
    firebase = new FirebaseAuthClientStub();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API_URL },
        { provide: FirebaseAuthClient, useValue: firebase },
      ],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify({ ignoreCancelled: true });
    sessionStorage.clear();
  });

  it('restores anonymously when Firebase has no current user', async () => {
    await auth.restoreSession();

    expect(firebase.setSessionPersistence).toHaveBeenCalledOnce();
    expect(auth.status()).toBe('anonymous');
    http.expectNone(`${API_URL}/auth/me`);
  });

  it('provisions a restored Firebase identity, then validates its numeric D1 profile', async () => {
    firebase.currentUser = createFirebaseUser('restored-user');
    const restoration = auth.restoreSession();
    const request = await expectProfileRequest();

    expect(request.request.method).toBe('GET');
    expect(request.request.headers.get('Authorization')).toBe('Bearer firebase-id-token');
    request.flush({ success: true, data: { user: { id: 7, email: 'person@example.test' } } });
    await restoration;

    expect(auth.status()).toBe('authenticated');
    expect(auth.user()).toEqual({ id: 7, email: 'person@example.test' });
    expect(sessionStorage.getItem('flowboard_access_token')).toBeNull();
  });

  it('sends email verification after Firebase registration before allowing profile provisioning', async () => {
    await auth.restoreSession();
    const registration = firstValueFrom(auth.register({
      name: '  Ada Lovelace ', email: ' ADA@example.test ', password: 'long-enough-password',
    }));
    await expect(registration).resolves.toBeUndefined();
    expect(firebase.register).toHaveBeenCalledExactlyOnceWith('ADA@example.test', 'long-enough-password', 'Ada Lovelace');
    expect(firebase.sendVerificationEmail).toHaveBeenCalledOnce();
    expect(firebase.logout).toHaveBeenCalledOnce();
    expect(auth.status()).toBe('anonymous');
    http.expectNone(`${API_URL}/auth/provision`);
    http.expectNone(`${API_URL}/auth/me`);
  });

  it('does not complete registration when Firebase cannot send the verification email', async () => {
    await auth.restoreSession();
    firebase.sendVerificationEmail.mockRejectedValueOnce(Object.assign(new Error('network'), {
      code: 'auth/network-request-failed',
    }));

    await expect(firstValueFrom(auth.register({
      name: 'Ada Lovelace', email: 'ada@example.test', password: 'long-enough-password',
    }))).rejects.toThrow('Your account was created, but we could not send the verification email. Please sign in to request another email.');
    expect(firebase.register).toHaveBeenCalledOnce();
    expect(firebase.sendVerificationEmail).toHaveBeenCalledOnce();
    expect(firebase.logout).not.toHaveBeenCalled();
    http.expectNone(`${API_URL}/auth/provision`);
  });

  it('provisions after Firebase login and loads the numeric D1 application profile', async () => {
    await auth.restoreSession();
    const login = firstValueFrom(auth.login({ email: 'ada@example.test', password: 'password' }));
    const request = await expectProfileRequest();
    request.flush({ success: true, data: { user: { id: 21, email: 'ada@example.test' } } });

    await expect(login).resolves.toEqual({ id: 21, email: 'ada@example.test' });
    expect(firebase.login).toHaveBeenCalledExactlyOnceWith('ada@example.test', 'password');
    http.expectNone(`${API_URL}/auth/login`);
    expect(request.request.method).toBe('GET');
  });

  it('recognizes the stable unverified-email code on login without showing it as a generic sign-in error', async () => {
    await signInWithUnverifiedEmail();

    expect(auth.status()).toBe('recovery');
    expect(auth.recoveryReason()).toBe('emailVerification');
    expect(auth.verificationEmail()).toBe('login-user@example.test');
    expect(firebase.currentUser?.uid).toBe('login-user');
    http.expectNone(`${API_URL}/auth/me`);
  });

  it('resends a verification email for the existing Firebase user', async () => {
    await signInWithUnverifiedEmail();

    await expect(firstValueFrom(auth.resendVerificationEmail())).resolves.toBeUndefined();
    expect(firebase.sendVerificationEmail).toHaveBeenCalledOnce();
    expect(firebase.sendVerificationEmail).toHaveBeenCalledWith(firebase.currentUser);
    expect(auth.status()).toBe('recovery');
  });

  it('returns a friendly error when Firebase cannot resend the verification email', async () => {
    await signInWithUnverifiedEmail();
    firebase.sendVerificationEmail.mockRejectedValueOnce(Object.assign(new Error('rate limited'), {
      code: 'auth/too-many-requests',
    }));

    await expect(firstValueFrom(auth.resendVerificationEmail()))
      .rejects.toThrow('Too many attempts. Please wait a little and try again.');
    expect(auth.status()).toBe('recovery');
    expect(firebase.currentUser?.uid).toBe('login-user');
  });

  it('forces a fresh Firebase token and authenticates after email verification succeeds', async () => {
    await signInWithUnverifiedEmail();

    const retry = firstValueFrom(auth.retryEmailVerification());
    const profile = await expectProfileRequest();
    expect(firebase.getIdToken).toHaveBeenCalledWith(true);
    profile.flush({ success: true, data: { user: { id: 33, email: 'person@example.test' } } });

    await expect(retry).resolves.toEqual({ id: 33, email: 'person@example.test' });
    expect(auth.status()).toBe('authenticated');
    expect(auth.recoveryReason()).toBe('session');
    expect(auth.user()?.id).toBe(33);
  });

  it('stays in verification recovery when the Worker still reports an unverified email', async () => {
    await signInWithUnverifiedEmail();

    const retry = firstValueFrom(auth.retryEmailVerification());
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    const provision = http.expectOne(`${API_URL}/auth/provision`);
    provision.flush({ success: false, code: 'EMAIL_VERIFICATION_REQUIRED', message: 'Verify your email.' }, {
      status: 403,
      statusText: 'Forbidden',
    });

    await expect(retry).rejects.toMatchObject({ status: 403 });
    expect(auth.status()).toBe('recovery');
    expect(auth.recoveryReason()).toBe('emailVerification');
    expect(firebase.currentUser?.uid).toBe('login-user');
    http.expectNone(`${API_URL}/auth/me`);
  });

  it('signs out from email-verification recovery and clears the Firebase identity', async () => {
    await signInWithUnverifiedEmail();
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    auth.logout();
    await Promise.resolve();

    expect(firebase.currentUser).toBeNull();
    expect(auth.status()).toBe('anonymous');
    expect(auth.recoveryReason()).toBe('session');
    expect(auth.verificationEmail()).toBeNull();
  });

  it('keeps Firebase signed in and enters recovery when the Worker rejects profile verification', async () => {
    firebase.currentUser = createFirebaseUser('valid-firebase-user');
    const restoration = auth.restoreSession();
    const request = await expectProfileRequest();
    request.flush({ success: false, message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    await restoration;

    expect(auth.status()).toBe('recovery');
    expect(firebase.currentUser?.uid).toBe('valid-firebase-user');
    expect(auth.recoveryError()).toBeTruthy();
  });

  it('preserves Firebase session state and exposes recovery after a network failure', async () => {
    firebase.currentUser = createFirebaseUser('saved-user');
    const restoration = auth.restoreSession();
    (await expectProfileRequest()).error(new ProgressEvent('error'));
    await restoration;

    expect(auth.status()).toBe('recovery');
    expect(auth.recoveryError()).toContain('could not reach the API');
    expect(firebase.currentUser?.uid).toBe('saved-user');
  });

  it('allows profile verification to be retried after a temporary server error', async () => {
    firebase.currentUser = createFirebaseUser('retry-user');
    const firstAttempt = auth.restoreSession();
    (await expectProfileRequest()).flush({}, { status: 503, statusText: 'Unavailable' });
    await firstAttempt;
    expect(auth.status()).toBe('recovery');

    const retry = auth.restoreSession();
    (await expectProfileRequest()).flush({ success: true, data: { user: { id: 12, email: 'retry@example.test' } } });
    await retry;

    expect(auth.status()).toBe('authenticated');
    expect(auth.user()?.id).toBe(12);
    expect(auth.recoveryError()).toBeNull();
  });

  it('keeps an unverified Firebase user out of the app until provisioning succeeds', async () => {
    firebase.currentUser = createFirebaseUser('unverified-user');
    const restoration = auth.restoreSession();
    const provision = await (async () => {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      return http.expectOne(`${API_URL}/auth/provision`);
    })();
    provision.flush({
      success: false,
      code: 'EMAIL_VERIFICATION_REQUIRED',
      message: 'Verify your email address to continue using FlowBoard.',
    }, { status: 403, statusText: 'Forbidden' });
    await restoration;
    expect(auth.status()).toBe('recovery');
    expect(auth.recoveryReason()).toBe('emailVerification');
    http.expectNone(`${API_URL}/auth/me`);
  });

  it('clears an expired Firebase session when a verification action cannot refresh it', async () => {
    await signInWithUnverifiedEmail();
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    firebase.sendVerificationEmail.mockRejectedValueOnce(Object.assign(new Error('expired'), {
      code: 'auth/user-token-expired',
    }));

    await expect(firstValueFrom(auth.resendVerificationEmail()))
      .rejects.toThrow('Your sign-in session expired. Sign in again to continue.');
    expect(firebase.currentUser).toBeNull();
    expect(auth.status()).toBe('anonymous');
    expect(auth.recoveryReason()).toBe('session');
  });

  it('does not let a stale profile response replace a newer Firebase identity', async () => {
    firebase.currentUser = createFirebaseUser('old-user');
    const restoration = auth.restoreSession();
    const oldRequest = await expectProfileRequest();
    firebase.setCurrentUser(createFirebaseUser('new-user'));
    const newRequest = await expectProfileRequest();
    newRequest.flush({ success: true, data: { user: { id: 41, email: 'new@example.test' } } });
    oldRequest.flush({ success: true, data: { user: { id: 40, email: 'old@example.test' } } });
    await restoration;
    await vi.waitFor(() => expect(auth.status()).toBe('authenticated'));

    expect(auth.user()).toEqual({ id: 41, email: 'new@example.test' });
  });

  it('clears the Firebase session on explicit logout without storing tokens in Web Storage', async () => {
    firebase.currentUser = createFirebaseUser('logout-user');
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    auth.logout();
    await Promise.resolve();

    expect(firebase.logout).toHaveBeenCalledOnce();
    expect(firebase.currentUser).toBeNull();
    expect(auth.status()).toBe('anonymous');
    expect(sessionStorage.getItem('flowboard_access_token')).toBeNull();
  });
});
