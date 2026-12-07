import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_BASE_URL } from '../api.config';
import { AuthService } from '../auth/auth.service';
import { authInterceptor } from './auth.interceptor';

const API_URL = 'http://localhost:5000/api';
const TOKEN_KEY = 'flowboard_access_token';

describe('authInterceptor', () => {
  let httpClient: HttpClient;
  let http: HttpTestingController;
  let clearInvalidSession: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    sessionStorage.clear();
    clearInvalidSession = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API_URL },
        { provide: AuthService, useValue: { clearInvalidSession } },
      ],
    });
    httpClient = TestBed.inject(HttpClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
  });

  it('attaches the stored bearer token to requests under the configured API base URL', () => {
    sessionStorage.setItem(TOKEN_KEY, 'api-token');

    httpClient.get(`${API_URL}/dashboard/stats`).subscribe();
    const request = http.expectOne(`${API_URL}/dashboard/stats`);

    expect(request.request.headers.get('Authorization')).toBe('Bearer api-token');
    request.flush({ success: true });
  });

  it('does not attach the token to unrelated URLs', () => {
    sessionStorage.setItem(TOKEN_KEY, 'api-token');

    httpClient.get('https://external.example/status').subscribe();
    const request = http.expectOne('https://external.example/status');

    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({ ok: true });
  });

  it('passes the request token when a current /auth/me request returns 401', () => {
    sessionStorage.setItem(TOKEN_KEY, 'request-token');

    httpClient.get(`${API_URL}/auth/me`).subscribe({ error: () => undefined });
    const request = http.expectOne(`${API_URL}/auth/me`);
    request.flush(
      { success: false, message: 'Invalid token' },
      { status: 401, statusText: 'Unauthorized' },
    );

    expect(clearInvalidSession).toHaveBeenCalledExactlyOnceWith('request-token');
  });

  it('does not invoke session clearing for a 401 from another API endpoint', () => {
    sessionStorage.setItem(TOKEN_KEY, 'request-token');

    httpClient.get(`${API_URL}/projects`).subscribe({ error: () => undefined });
    http.expectOne(`${API_URL}/projects`).flush(
      { success: false },
      { status: 401, statusText: 'Unauthorized' },
    );

    expect(clearInvalidSession).not.toHaveBeenCalled();
  });
});
