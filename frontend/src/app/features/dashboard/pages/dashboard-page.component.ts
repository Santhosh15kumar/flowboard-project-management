import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { Project } from '../../../shared/models/project.model';
import { DashboardService } from '../data-access/dashboard.service';
import { DashboardStats } from '../models/dashboard.model';

@Component({
  selector: 'app-dashboard-page',
  standalone: true,
  imports: [DatePipe, DecimalPipe],
  templateUrl: './dashboard-page.component.html',
  styleUrl: './dashboard-page.component.scss',
})
export class DashboardPageComponent implements OnInit {
  private readonly dashboard = inject(DashboardService);
  private readonly auth = inject(AuthService);

  readonly user = this.auth.user;
  readonly stats = signal<DashboardStats | null>(null);
  readonly projects = signal<Project[]>([]);
  readonly statsLoading = signal(true);
  readonly projectsLoading = signal(true);
  readonly statsError = signal('');
  readonly projectsError = signal('');
  readonly greetingName = computed(() => this.user()?.name?.trim() || 'there');
  readonly recentProjects = computed(() => this.projects().slice(0, 4));
  readonly statCards = computed(() => {
    const current = this.stats();
    if (!current) return [];
    return [
      { label: 'Total Projects', value: current.totalProjects, tone: 'indigo', icon: 'projects' },
      { label: 'Total Tasks', value: current.totalTasks, tone: 'slate', icon: 'tasks' },
      { label: 'To Do', value: current.todoTasks, tone: 'amber', icon: 'todo' },
      { label: 'In Progress', value: current.inProgressTasks, tone: 'blue', icon: 'progress' },
      { label: 'Completed', value: current.completedTasks, tone: 'green', icon: 'completed' },
      { label: 'Overdue', value: current.overdueTasks, tone: 'rose', icon: 'overdue' },
    ] as const;
  });

  ngOnInit(): void {
    this.loadStats();
    this.loadProjects();
  }

  loadStats(): void {
    this.statsLoading.set(true);
    this.statsError.set('');
    this.dashboard.getStats().pipe(finalize(() => this.statsLoading.set(false))).subscribe({
      next: (stats) => this.stats.set(stats),
      error: (error: unknown) => {
        if (this.isUnauthorized(error)) {
          this.auth.logout();
          return;
        }
        this.statsError.set(this.getErrorMessage(error, 'We could not load your dashboard statistics.'));
      },
    });
  }

  loadProjects(): void {
    this.projectsLoading.set(true);
    this.projectsError.set('');
    this.dashboard.getProjects().pipe(finalize(() => this.projectsLoading.set(false))).subscribe({
      next: (projects) => this.projects.set(projects),
      error: (error: unknown) => {
        if (this.isUnauthorized(error)) {
          this.auth.logout();
          return;
        }
        this.projectsError.set(this.getErrorMessage(error, 'We could not load your projects.'));
      },
    });
  }

  private isUnauthorized(error: unknown): boolean {
    return error instanceof HttpErrorResponse && error.status === 401;
  }

  private getErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) return 'FlowBoard could not be reached. Check your connection and try again.';
      if (error.status >= 500) return 'FlowBoard is having trouble right now. Please try again in a moment.';
      const message = error.error && typeof error.error === 'object' && 'message' in error.error
        ? error.error['message']
        : null;
      return typeof message === 'string' ? message : fallback;
    }
    return error instanceof Error ? error.message : fallback;
  }
}
