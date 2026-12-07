import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { API_BASE_URL } from '../api.config';

const TOKEN_KEY = 'flowboard_access_token';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const apiBaseUrl = inject(API_BASE_URL);
  const isApiRequest = request.url.startsWith(`${apiBaseUrl}/`);
  const token = isApiRequest ? sessionStorage.getItem(TOKEN_KEY) : null;
  const authService = inject(AuthService);
  const authorizedRequest = token
    ? request.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : request;

  return next(authorizedRequest).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401 && isApiRequest && request.url.endsWith('/auth/me') && token) {
        authService.clearInvalidSession(token);
      }
      return throwError(() => error);
    }),
  );
};
