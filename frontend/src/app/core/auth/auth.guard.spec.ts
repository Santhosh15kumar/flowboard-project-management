import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, convertToParamMap, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { AuthService } from './auth.service';
import { authGuard } from './auth.guard';
import { guestGuard } from './guest.guard';
import { routes } from '../../app.routes';
import { AuthStatus } from './auth.models';

describe('authentication guards during session recovery', () => {
  let router: Router;
  const authStatus = signal<AuthStatus>('recovery');
  const authStub = { status: authStatus, isAuthenticated: () => authStatus() === 'authenticated' };

  beforeEach(() => {
    authStatus.set('recovery');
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

  it('allows authenticated users through the protected-route guard', () => {
    authStatus.set('authenticated');
    const result = TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, { url: '/projects/42' } as RouterStateSnapshot),
    );

    expect(result).toBe(true);
  });

  it('sends anonymous protected-route visits to login with a return URL', () => {
    authStatus.set('anonymous');
    const result = TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, { url: '/projects/42' } as RouterStateSnapshot),
    ) as UrlTree;

    expect(result.root.children['primary'].segments.map((segment) => segment.path)).toEqual(['login']);
    expect(result.queryParams['returnUrl']).toBe('/projects/42');
  });

  it('keeps protected routes blocked while authentication is checking', () => {
    authStatus.set('checking');
    const result = TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, { url: '/projects/42' } as RouterStateSnapshot),
    ) as UrlTree;

    expect(result.root.children['primary'].segments.map((segment) => segment.path)).toEqual(['session-recovery']);
  });

  it('routes a guest-guarded login page to recovery without losing a safe return URL', () => {
    const route = { queryParamMap: convertToParamMap({ returnUrl: '/projects/42' }) } as ActivatedRouteSnapshot;
    const result = TestBed.runInInjectionContext(() => guestGuard(route, {} as RouterStateSnapshot)) as UrlTree;

    expect(result.root.children['primary'].segments.map((segment) => segment.path)).toEqual(['session-recovery']);
    expect(result.queryParams['returnUrl']).toBe('/projects/42');
  });

  it('allows anonymous users through guest routes', () => {
    authStatus.set('anonymous');
    const route = { queryParamMap: convertToParamMap({}) } as ActivatedRouteSnapshot;

    expect(TestBed.runInInjectionContext(() => guestGuard(route, {} as RouterStateSnapshot))).toBe(true);
  });

  it('redirects authenticated users away from guest routes', () => {
    authStatus.set('authenticated');
    const route = { queryParamMap: convertToParamMap({}) } as ActivatedRouteSnapshot;
    const result = TestBed.runInInjectionContext(() => guestGuard(route, {} as RouterStateSnapshot)) as UrlTree;

    expect(router.serializeUrl(result)).toBe('/');
  });

  it('routes checking sessions to recovery rather than guest pages', () => {
    authStatus.set('checking');
    const route = { queryParamMap: convertToParamMap({}) } as ActivatedRouteSnapshot;
    const result = TestBed.runInInjectionContext(() => guestGuard(route, {} as RouterStateSnapshot)) as UrlTree;

    expect(result.root.children['primary'].segments.map((segment) => segment.path)).toEqual(['session-recovery']);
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
