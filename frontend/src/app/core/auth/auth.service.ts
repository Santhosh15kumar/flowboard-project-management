import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, finalize, map, Observable, of, tap, throwError } from 'rxjs';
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

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly apiBaseUrl = inject(API_BASE_URL);
  private readonly userState = signal<AuthUser | null>(null);
  private readonly statusState = signal<AuthStatus>('checking');

  readonly user = this.userState.asReadonly();
  readonly status = this.statusState.asReadonly();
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
    return this.http
      .get<ApiEnvelope<AuthSessionResponse>>(`${this.apiBaseUrl}/auth/me`)
      .pipe(
        map((response) => {
          const user = response.data?.user;
          if (!response.success || !user) throw new Error('The server returned an invalid session response.');
          return user;
        }),
        tap((user) => {
          this.userState.set(user);
          this.statusState.set('authenticated');
        }),
      );
  }

  restoreSession(): Promise<void> {
    const token = this.readToken();
    if (!token) {
      this.statusState.set('anonymous');
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      this.getCurrentUser()
        .pipe(catchError(() => {
          this.clearSession();
          return of(null);
        }), finalize(resolve))
        .subscribe();
    });
  }

  logout(): void {
    this.clearSession();
    void this.router.navigateByUrl('/login');
  }

  clearInvalidSession(): void {
    this.clearSession();
  }

  private acceptAuthResponse(response: ApiEnvelope<AuthResponse>): AuthUser {
    const authData = response.data;
    if (!response.success || !authData?.token || !authData.user) {
      throw new Error('The server returned an invalid authentication response.');
    }

    sessionStorage.setItem(TOKEN_KEY, authData.token);
    this.userState.set(authData.user);
    this.statusState.set('authenticated');
    return authData.user;
  }

  private readToken(): string | null {
    return sessionStorage.getItem(TOKEN_KEY);
  }

  private clearSession(): void {
    sessionStorage.removeItem(TOKEN_KEY);
    this.userState.set(null);
    this.statusState.set('anonymous');
  }

  private handleAuthError(error: unknown): Observable<never> {
    if (error instanceof HttpErrorResponse && error.status === 0) {
      return throwError(() => new Error('Unable to reach FlowBoard. Check your connection and try again.'));
    }
    return throwError(() => error);
  }
}
