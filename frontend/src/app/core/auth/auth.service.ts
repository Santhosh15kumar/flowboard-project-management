import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, OnDestroy, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Unsubscribe, User } from 'firebase/auth';
import { catchError, defer, firstValueFrom, from, map, Observable, throwError, timeout } from 'rxjs';
import { API_BASE_URL } from '../api.config';
import { FirebaseAuthClient } from './firebase-auth.client';
import {
  ApiEnvelope,
  AuthCredentials,
  AuthRecoveryReason,
  AuthSessionResponse,
  AuthStatus,
  AuthUser,
  RegisterRequest,
} from './auth.models';

const SESSION_VALIDATION_TIMEOUT_MS = 10_000;
const SESSION_RECOVERY_MESSAGE =
  'We could not verify your session right now. FlowBoard may be temporarily unavailable. Retry or sign out.';
const EMAIL_VERIFICATION_REQUIRED_CODE = 'EMAIL_VERIFICATION_REQUIRED';

@Injectable({ providedIn: 'root' })
export class AuthService implements OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly apiBaseUrl = inject(API_BASE_URL);
  private readonly firebase = inject(FirebaseAuthClient);
  private readonly userState = signal<AuthUser | null>(null);
  private readonly statusState = signal<AuthStatus>('checking');
  private readonly recoveryErrorState = signal<string | null>(null);
  private readonly recoveryReasonState = signal<AuthRecoveryReason>('session');
  private readonly verificationEmailState = signal<string | null>(null);
  private readonly restoringState = signal(false);
  private currentFirebaseUser: User | null = null;
  private authStateResolved = false;
  private authStateUnsubscribe: Unsubscribe | null = null;
  private restorationPromise: Promise<void> | null = null;
  private initialAuthStatePromise: Promise<User | null> | null = null;
  private profileRequest: { uid: string; promise: Promise<AuthUser> } | null = null;
  private sessionRevision = 0;

  readonly user = this.userState.asReadonly();
  readonly status = this.statusState.asReadonly();
  readonly recoveryError = this.recoveryErrorState.asReadonly();
  readonly recoveryReason = this.recoveryReasonState.asReadonly();
  readonly verificationEmail = this.verificationEmailState.asReadonly();
  readonly restoringSession = this.restoringState.asReadonly();
  readonly isAuthenticated = computed(() => this.statusState() === 'authenticated');

  ngOnDestroy(): void {
    this.authStateUnsubscribe?.();
  }

  login(credentials: AuthCredentials): Observable<AuthUser> {
    return defer(() => from(this.loginWithFirebase(credentials))).pipe(
      catchError((error: unknown) => throwError(() => this.toFriendlyError(error, 'login'))),
    );
  }

  register(request: RegisterRequest): Observable<void> {
    return defer(() => from(this.registerWithFirebase(request))).pipe(
      catchError((error: unknown) => throwError(() => this.toFriendlyError(error, 'registration'))),
    );
  }

  getCurrentUser(): Observable<AuthUser> {
    const firebaseUser = this.firebase.currentUser ?? this.currentFirebaseUser;
    if (!firebaseUser) return throwError(() => new Error('Sign in to load your FlowBoard profile.'));
    return from(this.loadWorkerProfile(firebaseUser));
  }

  resendVerificationEmail(): Observable<void> {
    return defer(() => {
      const firebaseUser = this.firebase.currentUser ?? this.currentFirebaseUser;
      if (!firebaseUser) {
        this.logout();
        return throwError(() => new Error('Your sign-in session expired. Sign in again to request a verification email.'));
      }
      return from(this.firebase.sendVerificationEmail(firebaseUser));
    }).pipe(
      catchError((error: unknown) => throwError(() => this.toFriendlyError(error, 'verification'))),
    );
  }

  retryEmailVerification(): Observable<AuthUser> {
    return defer(() => {
      const firebaseUser = this.firebase.currentUser ?? this.currentFirebaseUser;
      if (!firebaseUser) {
        this.logout();
        return throwError(() => new Error('Your sign-in session expired. Sign in again to continue.'));
      }
      this.statusState.set('checking');
      return from(this.loadWorkerProfile(firebaseUser));
    }).pipe(
      catchError((error: unknown) => throwError(() => this.toFriendlyError(error, 'login'))),
    );
  }

  getIdToken(forceRefresh = false): Promise<string | null> {
    return this.firebase.getIdToken(forceRefresh);
  }

  restoreSession(): Promise<void> {
    if (this.restorationPromise) return this.restorationPromise;

    this.restoringState.set(true);
    this.recoveryErrorState.set(null);
    this.verificationEmailState.set(null);
    const requestRevision = this.sessionRevision;

    const restoration = this.restoreFirebaseSession()
      .catch((error: unknown) => {
        if (requestRevision === this.sessionRevision) this.setRecoveryState(error);
      })
      .finally(() => {
        this.restoringState.set(false);
        this.restorationPromise = null;
      });

    this.restorationPromise = restoration;
    return restoration;
  }

  logout(): void {
    this.sessionRevision += 1;
    this.profileRequest = null;
    this.currentFirebaseUser = null;
    this.userState.set(null);
    this.statusState.set('anonymous');
    this.recoveryErrorState.set(null);
    this.recoveryReasonState.set('session');
    this.verificationEmailState.set(null);
    void this.firebase.logout().catch(() => undefined);
    void this.router.navigateByUrl('/login');
  }

  private async restoreFirebaseSession(): Promise<void> {
    await this.firebase.setSessionPersistence();
    const firebaseUser = await this.waitForInitialAuthState();

    if (!firebaseUser) {
      this.currentFirebaseUser = null;
      this.userState.set(null);
      this.statusState.set('anonymous');
      this.recoveryErrorState.set(null);
      this.recoveryReasonState.set('session');
      this.verificationEmailState.set(null);
      return;
    }

    this.currentFirebaseUser = firebaseUser;
    this.statusState.set('checking');
    await this.loadWorkerProfile(firebaseUser);
  }

  private waitForInitialAuthState(): Promise<User | null> {
    if (this.authStateResolved) return Promise.resolve(this.currentFirebaseUser);
    if (this.initialAuthStatePromise) return this.initialAuthStatePromise;

    this.initialAuthStatePromise = new Promise<User | null>((resolve, reject) => {
      let firstNotification = true;
      let unsubscribe: Unsubscribe | null = null;
      const timeoutId = setTimeout(() => {
        unsubscribe?.();
        this.initialAuthStatePromise = null;
        reject(new Error('Firebase session restoration timed out.'));
      }, SESSION_VALIDATION_TIMEOUT_MS);

      unsubscribe = this.firebase.observeAuthState(
        (firebaseUser) => {
          if (firstNotification) {
            firstNotification = false;
            clearTimeout(timeoutId);
            this.authStateResolved = true;
            this.currentFirebaseUser = firebaseUser;
            this.authStateUnsubscribe = unsubscribe;
            this.initialAuthStatePromise = null;
            resolve(firebaseUser);
            return;
          }

          this.handleFirebaseUserChange(firebaseUser);
        },
        (error) => {
          clearTimeout(timeoutId);
          unsubscribe?.();
          this.initialAuthStatePromise = null;
          reject(error);
        },
      );
    });

    return this.initialAuthStatePromise;
  }

  private async loginWithFirebase(credentials: AuthCredentials): Promise<AuthUser> {
    this.statusState.set('checking');
    this.recoveryErrorState.set(null);
    const firebaseUser = await this.firebase.login(credentials.email.trim(), credentials.password);
    this.acceptFirebaseUser(firebaseUser);
    return this.loadWorkerProfile(firebaseUser);
  }

  private async registerWithFirebase(request: RegisterRequest): Promise<void> {
    this.statusState.set('checking');
    this.recoveryErrorState.set(null);
    const firebaseUser = await this.firebase.register(
      request.email.trim(),
      request.password,
      request.name.trim(),
    );
    this.acceptFirebaseUser(firebaseUser);
    try {
      await this.firebase.sendVerificationEmail(firebaseUser);
    } catch {
      throw new Error(
        'Your account was created, but we could not send the verification email. Please sign in to request another email.',
      );
    }
    await this.firebase.logout();
    this.sessionRevision += 1;
    this.currentFirebaseUser = null;
    this.userState.set(null);
    this.statusState.set('anonymous');
    this.recoveryReasonState.set('session');
    this.verificationEmailState.set(null);
  }

  private acceptFirebaseUser(firebaseUser: User): void {
    if (this.currentFirebaseUser?.uid !== firebaseUser.uid) {
      this.sessionRevision += 1;
      this.profileRequest = null;
    }
    this.currentFirebaseUser = firebaseUser;
    this.statusState.set('checking');
  }

  private handleFirebaseUserChange(firebaseUser: User | null): void {
    if (this.currentFirebaseUser?.uid === firebaseUser?.uid) return;

    this.sessionRevision += 1;
    this.profileRequest = null;
    this.currentFirebaseUser = firebaseUser;
    this.userState.set(null);
    this.recoveryErrorState.set(null);
    this.recoveryReasonState.set('session');
    this.verificationEmailState.set(null);

    if (!firebaseUser) {
      this.statusState.set('anonymous');
      return;
    }

    this.statusState.set('checking');
    void this.loadWorkerProfile(firebaseUser).catch(() => undefined);
  }

  private loadWorkerProfile(firebaseUser: User): Promise<AuthUser> {
    if (this.profileRequest?.uid === firebaseUser.uid) return this.profileRequest.promise;

    const requestRevision = this.sessionRevision;
    const promise = (async () => {
      const token = await firstValueFrom(from(this.firebase.getIdToken(true)).pipe(
        timeout({ first: SESSION_VALIDATION_TIMEOUT_MS }),
      ));
      if (!token) throw new Error('Firebase did not provide an ID token.');

      const provision = await firstValueFrom(this.http.post<ApiEnvelope<unknown>>(
        `${this.apiBaseUrl}/auth/provision`, {},
      ).pipe(timeout({ first: SESSION_VALIDATION_TIMEOUT_MS })));
      if (!provision.success) throw new Error('FlowBoard could not provision your profile.');

      const response = await firstValueFrom(this.http.get<ApiEnvelope<AuthSessionResponse>>(
        `${this.apiBaseUrl}/auth/me`,
      ).pipe(timeout({ first: SESSION_VALIDATION_TIMEOUT_MS })));
      const user = response.data?.user;
      if (!response.success || !user || !Number.isSafeInteger(user.id) || !user.email) {
        throw new Error('The server returned an invalid session response.');
      }
      return user;
    })().then((user) => {
      if (requestRevision !== this.sessionRevision || this.firebase.currentUser?.uid !== firebaseUser.uid) {
        throw new Error('The authentication session changed while loading your profile.');
      }
      this.userState.set(user);
      this.statusState.set('authenticated');
      this.recoveryErrorState.set(null);
      this.recoveryReasonState.set('session');
      this.verificationEmailState.set(null);
      return user;
    }).catch((error: unknown) => {
      if (requestRevision === this.sessionRevision && this.firebase.currentUser?.uid === firebaseUser.uid) {
        this.setRecoveryState(error);
      }
      throw error;
    }).finally(() => {
      if (this.profileRequest?.promise === promise) this.profileRequest = null;
    });

    this.profileRequest = { uid: firebaseUser.uid, promise };
    return promise;
  }

  private setRecoveryState(error: unknown): void {
    this.userState.set(null);
    this.statusState.set('recovery');
    const emailVerificationRequired = this.isEmailVerificationError(error);
    this.recoveryReasonState.set(emailVerificationRequired ? 'emailVerification' : 'session');
    this.verificationEmailState.set(emailVerificationRequired
      ? (this.firebase.currentUser ?? this.currentFirebaseUser)?.email ?? null
      : null);
    this.recoveryErrorState.set(emailVerificationRequired
      ? 'Verify your email address using the link we sent. Then continue below.'
      : error instanceof HttpErrorResponse && error.status === 0
        ? 'FlowBoard could not reach the API. Check your connection and retry.'
        : SESSION_RECOVERY_MESSAGE);
  }

  private isEmailVerificationError(error: unknown): boolean {
    return error instanceof HttpErrorResponse && error.status === 403 &&
      typeof error.error === 'object' && error.error !== null &&
      'code' in error.error && error.error.code === EMAIL_VERIFICATION_REQUIRED_CODE;
  }

  private toFriendlyError(error: unknown, operation: 'login' | 'registration' | 'verification'): unknown {
    if (error instanceof HttpErrorResponse) return error;
    if (error instanceof Error && !('code' in error)) return error;

    const code = typeof error === 'object' && error !== null && 'code' in error
      ? String(error.code)
      : '';
    const messageByCode: Record<string, string> = {
      'auth/email-already-in-use': 'An account already exists for this email. Try signing in instead.',
      'auth/invalid-email': 'Enter a valid email address.',
      'auth/invalid-credential': 'That email and password combination did not match.',
      'auth/user-not-found': 'That email and password combination did not match.',
      'auth/wrong-password': 'That email and password combination did not match.',
      'auth/weak-password': 'Choose a stronger password and try again.',
      'auth/too-many-requests': 'Too many attempts. Please wait a little and try again.',
      'auth/network-request-failed': 'Unable to reach Firebase Authentication. Check your connection and retry.',
      'auth/operation-not-allowed': 'Email and password sign-in is not enabled for this Firebase project.',
      'auth/user-token-expired': 'Your sign-in session expired. Sign in again to continue.',
      'auth/id-token-expired': 'Your sign-in session expired. Sign in again to continue.',
      'auth/invalid-user-token': 'Your sign-in session expired. Sign in again to continue.',
    };

    if (['auth/user-token-expired', 'auth/id-token-expired', 'auth/invalid-user-token'].includes(code)) {
      this.logout();
    }

    return new Error(
      messageByCode[code]
        ?? (operation === 'verification'
          ? 'We could not send a verification email. Please try again.'
          : operation === 'login'
          ? 'We could not sign you in. Please try again.'
          : 'We could not create your account. Please try again.'),
    );
  }
}
