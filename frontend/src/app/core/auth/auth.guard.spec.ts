import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { AuthService } from './auth.service';
import { authGuard } from './auth.guard';
import { guestGuard } from './guest.guard';
import { routes } from '../../app.routes';

describe('authentication guards during session recovery', () => {
  let router: Router;
  const authStub = { status: () => 'recovery', isAuthenticated: () => false };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: authStub }],
    });
    router = TestBed.inject(Router);
  });

  it('blocks protected routes and preserves their internal return URL', () => {
    const result = TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, { url: '/projects/42?view=tasks' } as RouterStateSnapshot),
    ) as UrlTree;

    expect(result.root.children['primary'].segments.map((segment) => segment.path)).toEqual(['session-recovery']);
    expect(result.queryParams['returnUrl']).toBe('/projects/42?view=tasks');
  });

  it('routes a guest-guarded login page to recovery without losing a safe return URL', () => {
    const route = { queryParamMap: convertToParamMap({ returnUrl: '/projects/42' }) } as ActivatedRouteSnapshot;
    const result = TestBed.runInInjectionContext(() => guestGuard(route, {} as RouterStateSnapshot)) as UrlTree;

    expect(result.root.children['primary'].segments.map((segment) => segment.path)).toEqual(['session-recovery']);
    expect(result.queryParams['returnUrl']).toBe('/projects/42');
  });

  it('does not guard the recovery route, preventing a recovery redirect loop', () => {
    const recoveryRoute = routes.find((route) => route.path === 'session-recovery');

    expect(recoveryRoute).toBeDefined();
    expect(recoveryRoute?.canActivate).toBeUndefined();
    expect(recoveryRoute?.loadComponent).toBeDefined();
  });

  it('rejects unsafe or self-referential return URLs', () => {
    const route = { queryParamMap: convertToParamMap({ returnUrl: '//outside.example/path' }) } as ActivatedRouteSnapshot;
    const result = TestBed.runInInjectionContext(() => guestGuard(route, {} as RouterStateSnapshot)) as UrlTree;

    expect(result.queryParams['returnUrl']).toBeUndefined();
  });
});
