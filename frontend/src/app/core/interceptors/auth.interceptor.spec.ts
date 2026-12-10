import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL } from '../api.config';
import { AuthService } from '../auth/auth.service';
import { authInterceptor } from './auth.interceptor';

const API_URL = 'http://localhost:5000/api';

describe('authInterceptor', () => {
  let httpClient: HttpClient;
  let http: HttpTestingController;
  let getIdToken: ReturnType<typeof vi.fn>;

  async function expectRequest(url: string) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    return http.expectOne(url);
  }

  beforeEach(() => {
    getIdToken = vi.fn(async () => 'firebase-id-token');
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: API_URL },
        { provide: AuthService, useValue: { getIdToken } },
      ],
    });
    httpClient = TestBed.inject(HttpClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('attaches the current Firebase ID token to requests under the configured API base URL', async () => {
    const response = firstValueFrom(httpClient.get(`${API_URL}/dashboard/stats`));
    const request = await expectRequest(`${API_URL}/dashboard/stats`);

    expect(getIdToken).toHaveBeenCalledOnce();
    expect(request.request.headers.get('Authorization')).toBe('Bearer firebase-id-token');
    request.flush({ success: true });
    await response;
  });

  it('does not request or attach a Firebase ID token for unrelated URLs', async () => {
    const response = firstValueFrom(httpClient.get('https://external.example/status'));
    const request = http.expectOne('https://external.example/status');

    expect(getIdToken).not.toHaveBeenCalled();
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({ ok: true });
    await response;
  });

  it('does not store or clear tokens in response to API 401s', async () => {
    const response = firstValueFrom(httpClient.get(`${API_URL}/auth/me`)).catch(() => undefined);
    const request = await expectRequest(`${API_URL}/auth/me`);
    request.flush({ success: false, message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });
    await response;

    expect(sessionStorage.getItem('flowboard_access_token')).toBeNull();
  });
});
