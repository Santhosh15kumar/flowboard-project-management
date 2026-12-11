export interface AuthUser {
  id: number;
  email: string;
  name?: string;
}

export interface AuthCredentials {
  email: string;
  password: string;
}

export interface RegisterRequest extends AuthCredentials {
  name: string;
}

export interface ApiEnvelope<T> {
  success: boolean;
  message?: string;
  code?: string;
  data?: T;
}

export interface AuthSessionResponse {
  user: AuthUser;
}

export type AuthStatus = 'checking' | 'authenticated' | 'anonymous' | 'recovery';

export type AuthRecoveryReason = 'session' | 'emailVerification';
