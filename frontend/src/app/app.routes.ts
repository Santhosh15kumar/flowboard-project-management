import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { guestGuard } from './core/auth/guest.guard';

export const routes: Routes = [
  {
    path: 'session-recovery',
    loadComponent: () => import('./features/auth/pages/session-recovery-page/session-recovery-page.component').then((m) => m.SessionRecoveryPageComponent),
  },
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/pages/login-page/login-page.component').then((m) => m.LoginPageComponent),
  },
  {
    path: 'register',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/pages/register-page/register-page.component').then((m) => m.RegisterPageComponent),
  },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/app-shell/app-shell.component').then((m) => m.AppShellComponent),
    children: [
      {
        path: '',
        title: 'Dashboard',
        loadComponent: () => import('./features/dashboard/pages/dashboard-page.component').then((m) => m.DashboardPageComponent),
      },
      {
        path: 'projects/:projectId',
        title: 'Project details',
        loadComponent: () => import('./features/projects/pages/project-details-page.component').then((m) => m.ProjectDetailsPageComponent),
      },
      {
        path: 'projects',
        title: 'Projects',
        loadComponent: () => import('./features/projects/pages/projects-page.component').then((m) => m.ProjectsPageComponent),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
