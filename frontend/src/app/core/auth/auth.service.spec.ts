import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { API_BASE_URL } from '../api.config';
import { authInterceptor } from '../interceptors/auth.interceptor';
import { AuthService } from './auth.service';

const TOKEN_KEY = 'flowboard_access_token';
const API_URL = 'http://localhost:5000/api';

describe('AuthService session restoration', () => {
  let auth: AuthService;
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API_URL },
      ],
    });
    auth = TestBed.inject(AuthService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify({ ignoreCancelled: true });
    sessionStorage.clear();
  });

  it('becomes anonymous without making a request when no token is stored', async () => {
    await auth.restoreSession();

    expect(auth.status()).toBe('anonymous');
    http.expectNone(`${API_URL}/auth/me`);
  });

  it('establishes the authenticated user after successful restoration', async () => {
    sessionStorage.setItem(TOKEN_KEY, 'test-token');
    const restoration = auth.restoreSession();
    http.expectOne(`${API_URL}/auth/me`).flush({
      success: true,
      data: { user: { id: 7, email: 'person@example.test' } },
    });
    await restoration;

    expect(auth.status()).toBe('authenticated');
    expect(auth.user()).toEqual({ id: 7, email: 'person@example.test' });
    expect(sessionStorage.getItem(TOKEN_KEY)).toBe('test-token');
  });

  it('clears the token once when the backend confirms the session is invalid', async () => {
    sessionStorage.setItem(TOKEN_KEY, 'expired-token');
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem');
    const restoration = auth.restoreSession();
    http.expectOne(`${API_URL}/auth/me`).flush(
      { success: false, message: 'Invalid or expired authentication token' },
      { status: 401, statusText: 'Unauthorized' },
    );
    await restoration;

    expect(auth.status()).toBe('anonymous');
    expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(removeItem).toHaveBeenCalledTimes(1);
    removeItem.mockRestore();
  });

  it('does not let an old validation response clear a newer successful login', async () => {
    sessionStorage.setItem(TOKEN_KEY, 'old-token');
    const restoration = auth.restoreSession();
    const oldValidation = http.expectOne(`${API_URL}/auth/me`);

    const login = auth.login({ email: 'new@example.test', password: 'password' }).subscribe();
    http.expectOne(`${API_URL}/auth/login`).flush({
      success: true,
      data: {
        user: { id: 21, email: 'new@example.test', name: 'New User' },
        token: 'new-token',
      },
    });
    login.unsubscribe();

    oldValidation.flush(
      { success: false, message: 'Invalid or expired authentication token' },
      { status: 401, statusText: 'Unauthorized' },
    );
    await restoration;

    expect(sessionStorage.getItem(TOKEN_KEY)).toBe('new-token');
    expect(auth.status()).toBe('authenticated');
    expect(auth.user()).toEqual({ id: 21, email: 'new@example.test', name: 'New User' });
  });

  it('preserves the token and exposes recovery after a network failure', async () => {
    sessionStorage.setItem(TOKEN_KEY, 'saved-token');
    const restoration = auth.restoreSession();
    http.expectOne(`${API_URL}/auth/me`).error(new ProgressEvent('error'));
    await restoration;

    expect(auth.status()).toBe('recovery');
    expect(auth.recoveryError()).toBeTruthy();
    expect(sessionStorage.getItem(TOKEN_KEY)).toBe('saved-token');
  });

  it('preserves the token after a server error', async () => {
    sessionStorage.setItem(TOKEN_KEY, 'saved-token');
    const restoration = auth.restoreSession();
    http.expectOne(`${API_URL}/auth/me`).flush(
      { success: false, message: 'Server error' },
      { status: 500, statusText: 'Server Error' },
    );
    await restoration;

    expect(auth.status()).toBe('recovery');
    expect(sessionStorage.getItem(TOKEN_KEY)).toBe('saved-token');
  });

  it('preserves the token when session validation times out', async () => {
    vi.useFakeTimers();
    sessionStorage.setItem(TOKEN_KEY, 'saved-token');
    const restoration = auth.restoreSession();
    http.expectOne(`${API_URL}/auth/me`);

    await vi.advanceTimersByTimeAsync(10_001);
    await restoration;
    vi.useRealTimers();

    expect(auth.status()).toBe('recovery');
    expect(auth.restoringSession()).toBe(false);
    expect(sessionStorage.getItem(TOKEN_KEY)).toBe('saved-token');
  });

  it('allows a retry after a recoverable failure to authenticate successfully', async () => {
    sessionStorage.setItem(TOKEN_KEY, 'saved-token');
    const firstAttempt = auth.restoreSession();
    http.expectOne(`${API_URL}/auth/me`).flush({}, { status: 503, statusText: 'Unavailable' });
    await firstAttempt;
    expect(auth.status()).toBe('recovery');

    const retry = auth.restoreSession();
    http.expectOne(`${API_URL}/auth/me`).flush({
      success: true,
      data: { user: { id: 12, email: 'retry@example.test' } },
    });
    await retry;

    expect(auth.status()).toBe('authenticated');
    expect(auth.user()?.id).toBe(12);
    expect(auth.recoveryError()).toBeNull();
  });

  it('treats a malformed successful response as recoverable, not invalid authentication', async () => {
    sessionStorage.setItem(TOKEN_KEY, 'saved-token');
    const restoration = auth.restoreSession();
    http.expectOne(`${API_URL}/auth/me`).flush({ success: true, data: {} });
    await restoration;

    expect(auth.status()).toBe('recovery');
    expect(sessionStorage.getItem(TOKEN_KEY)).toBe('saved-token');
  });

  it('clears the token on explicit logout', () => {
    sessionStorage.setItem(TOKEN_KEY, 'saved-token');
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);

    auth.logout();

    expect(sessionStorage.getItem(TOKEN_KEY)).toBeNull();
    expect(auth.status()).toBe('anonymous');
  });
});
