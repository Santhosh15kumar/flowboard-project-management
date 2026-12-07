import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, finalize, firstValueFrom, map, Observable, of, tap, throwError, timeout } from 'rxjs';
import { API_BASE_URL } from '../api.config';
import {
  ApiEnvelope,
  AuthCredentials,
  AuthResponse,
  AuthSessionResponse,
  AuthStatus,
  AuthUser,
  RegisterRequest,
} from './auth.models';

const TOKEN_KEY = 'flowboard_access_token';
const SESSION_VALIDATION_TIMEOUT_MS = 10_000;
const SESSION_RECOVERY_MESSAGE =
  'We could not verify your session right now. FlowBoard may be temporarily unavailable. Retry or sign out.';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly apiBaseUrl = inject(API_BASE_URL);
  private readonly userState = signal<AuthUser | null>(null);
  private readonly statusState = signal<AuthStatus>('checking');
  private readonly recoveryErrorState = signal<string | null>(null);
  private readonly restoringState = signal(false);
  private restorationPromise: Promise<void> | null = null;
  private sessionRevision = 0;

  readonly user = this.userState.asReadonly();
  readonly status = this.statusState.asReadonly();
  readonly recoveryError = this.recoveryErrorState.asReadonly();
  readonly restoringSession = this.restoringState.asReadonly();
  readonly isAuthenticated = computed(() => this.statusState() === 'authenticated');

  login(credentials: AuthCredentials): Observable<AuthUser> {
    return this.http
      .post<ApiEnvelope<AuthResponse>>(`${this.apiBaseUrl}/auth/login`, credentials)
      .pipe(map((response) => this.acceptAuthResponse(response)), catchError((error: unknown) => this.handleAuthError(error)));
  }

  register(request: RegisterRequest): Observable<AuthUser> {
    return this.http
      .post<ApiEnvelope<AuthResponse>>(`${this.apiBaseUrl}/auth/register`, request)
      .pipe(map((response) => this.acceptAuthResponse(response)), catchError((error: unknown) => this.handleAuthError(error)));
  }

  getCurrentUser(): Observable<AuthUser> {
    return this.fetchCurrentUser().pipe(
      tap((user) => {
        this.userState.set(user);
        this.statusState.set('authenticated');
        this.recoveryErrorState.set(null);
      }),
    );
  }

  private fetchCurrentUser(): Observable<AuthUser> {
    return this.http
      .get<ApiEnvelope<AuthSessionResponse>>(`${this.apiBaseUrl}/auth/me`)
      .pipe(
        map((response) => {
          const user = response.data?.user;
          if (!response.success || !user) throw new Error('The server returned an invalid session response.');
          return user;
        }),
      );
  }

  restoreSession(): Promise<void> {
    if (this.restorationPromise) return this.restorationPromise;

    const token = this.readToken();
    if (!token) {
      this.userState.set(null);
      this.statusState.set('anonymous');
      this.recoveryErrorState.set(null);
      return Promise.resolve();
    }

    const requestRevision = this.sessionRevision;
    this.restoringState.set(true);

    const restoration = firstValueFrom(
      this.fetchCurrentUser().pipe(
        timeout({ first: SESSION_VALIDATION_TIMEOUT_MS }),
        tap((user) => {
          if (requestRevision !== this.sessionRevision) return;
          this.userState.set(user);
          this.statusState.set('authenticated');
          this.recoveryErrorState.set(null);
        }),
        map(() => undefined),
        catchError((error: unknown) => {
          if (requestRevision !== this.sessionRevision) return of(undefined);

          if (error instanceof HttpErrorResponse && error.status === 401) {
            this.clearInvalidSession(token);
          } else {
            this.userState.set(null);
            this.statusState.set('recovery');
            this.recoveryErrorState.set(SESSION_RECOVERY_MESSAGE);
          }
          return of(undefined);
        }),
        finalize(() => this.restoringState.set(false)),
      ),
    ).finally(() => {
      this.restorationPromise = null;
    });

    this.restorationPromise = restoration;
    return restoration;
  }

  logout(): void {
    this.clearSession();
    void this.router.navigateByUrl('/login');
  }

  clearInvalidSession(tokenUsedByRequest: string): void {
    if (this.readToken() !== tokenUsedByRequest) return;
    this.clearSession();
  }

  private acceptAuthResponse(response: ApiEnvelope<AuthResponse>): AuthUser {
    const authData = response.data;
    if (!response.success || !authData?.token || !authData.user) {
      throw new Error('The server returned an invalid authentication response.');
    }

    sessionStorage.setItem(TOKEN_KEY, authData.token);
    this.sessionRevision += 1;
    this.userState.set(authData.user);
    this.statusState.set('authenticated');
    this.recoveryErrorState.set(null);
    return authData.user;
  }

  private readToken(): string | null {
    return sessionStorage.getItem(TOKEN_KEY);
  }

  private clearSession(): void {
    this.sessionRevision += 1;
    sessionStorage.removeItem(TOKEN_KEY);
    this.userState.set(null);
    this.statusState.set('anonymous');
    this.recoveryErrorState.set(null);
  }

  private handleAuthError(error: unknown): Observable<never> {
    if (error instanceof HttpErrorResponse && error.status === 0) {
      return throwError(() => new Error('Unable to reach FlowBoard. Check your connection and try again.'));
    }
    return throwError(() => error);
  }
}
