import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { safeReturnUrl } from './auth-routing.utils';

export const guestGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.status() === 'authenticated') return router.createUrlTree(['/']);
  if (auth.status() === 'recovery' || auth.status() === 'checking') {
    const returnUrl = safeReturnUrl(route.queryParamMap.get('returnUrl'));
    return router.createUrlTree(['/session-recovery'], returnUrl ? { queryParams: { returnUrl } } : undefined);
  }
  return true;
};
