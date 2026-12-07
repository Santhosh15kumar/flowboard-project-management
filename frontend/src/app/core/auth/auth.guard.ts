import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.status() === 'authenticated') return true;
  if (auth.status() === 'recovery' || auth.status() === 'checking') {
    return router.createUrlTree(['/session-recovery'], { queryParams: { returnUrl: state.url } });
  }
  return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};
