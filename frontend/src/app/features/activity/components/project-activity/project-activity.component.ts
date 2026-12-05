import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, Input, OnChanges, SimpleChanges, inject, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { AuthService } from '../../../../core/auth/auth.service';
import { ActivityService } from '../../data-access/activity.service';
import { ActivityLog } from '../../../../shared/models/activity.model';

@Component({
  selector: 'app-project-activity',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './project-activity.component.html',
  styleUrl: './project-activity.component.scss',
})
export class ProjectActivityComponent implements OnChanges {
  private readonly activityService = inject(ActivityService);
  private readonly auth = inject(AuthService);

  @Input({ required: true }) projectId!: number;
  @Input() refreshKey = 0;

  readonly events = signal<ActivityLog[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['projectId'] || changes['refreshKey']) this.loadActivity();
  }

  loadActivity(): void {
    if (!Number.isSafeInteger(this.projectId)) return;
    this.loading.set(true);
    this.error.set('');
    this.activityService.getForProject(this.projectId)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (events) => this.events.set(events),
        error: (error: unknown) => this.error.set(this.getErrorMessage(error)),
      });
  }

  description(event: ActivityLog): string {
    const title = this.detailString(event, 'title');
    const taskRef = event.task_id === null ? 'a task' : `task #${event.task_id}`;
    switch (event.action_type) {
      case 'task_created': return title ? `created task "${title}"` : 'created a task';
      case 'task_updated': {
        const fields = event.details?.['updated_fields'];
        if (!Array.isArray(fields)) return `updated ${taskRef}`;
        const labels = fields.filter((field): field is string => typeof field === 'string').map((field) => this.fieldLabel(field));
        return labels.length ? `updated ${taskRef}: ${labels.join(', ')}` : `updated ${taskRef}`;
      }
      case 'task_status_changed': {
        const next = this.detailString(event, 'new_status');
        const previous = this.detailString(event, 'old_status');
        return next ? `changed ${taskRef} status${previous ? ` from ${this.statusLabel(previous)}` : ''} to ${this.statusLabel(next)}` : `changed ${taskRef} status`;
      }
      case 'task_assigned': {
        const next = this.detailValue(event, 'new_assigned_to');
        const previous = this.detailValue(event, 'old_assigned_to');
        if (next === null) return `unassigned ${taskRef}`;
        if (typeof next === 'number') return `assigned ${taskRef} to user #${next}`;
        if (typeof previous === 'number') return `changed the assignee on ${taskRef}`;
        return `updated the assignee on ${taskRef}`;
      }
      case 'task_deleted': return title ? `deleted task "${title}"` : `deleted ${taskRef}`;
      case 'comment_added': return `added a comment on ${taskRef}`;
      case 'comment_updated': return `edited a comment on ${taskRef}`;
      case 'comment_deleted': return `deleted a comment on ${taskRef}`;
      case 'member_added': return `added project member ${this.memberReference(event)}`;
      case 'member_removed': return `removed project member ${this.memberReference(event)}`;
      default: return `recorded an unfamiliar action (${event.action_type || 'unknown'})`;
    }
  }

  private detailValue(event: ActivityLog, key: string): unknown {
    return event.details?.[key];
  }

  private detailString(event: ActivityLog, key: string): string | null {
    const value = this.detailValue(event, key);
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  }

  private statusLabel(status: string): string {
    if (status === 'todo') return 'To Do';
    if (status === 'in_progress') return 'In Progress';
    if (status === 'done') return 'Done';
    return status;
  }

  private fieldLabel(field: string): string {
    const labels: Record<string, string> = {
      title: 'title', description: 'description', status: 'status', priority: 'priority',
      assigned_to: 'assignee', due_date: 'due date', position: 'position',
    };
    return labels[field] ?? 'other details';
  }

  private memberReference(event: ActivityLog): string {
    const memberId = this.detailValue(event, 'member_user_id');
    return typeof memberId === 'number' ? `user #${memberId}` : 'a project member';
  }

  private getErrorMessage(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) {
        this.auth.logout();
        return 'Your session has expired. Please sign in again.';
      }
      if (error.status === 0) return 'FlowBoard could not be reached. Check your connection and try again.';
      if (error.status >= 500) return 'FlowBoard is having trouble right now. Please try again in a moment.';
      const message = error.error && typeof error.error === 'object' && 'message' in error.error ? error.error['message'] : null;
      return typeof message === 'string' ? message : 'We could not load project activity.';
    }
    return error instanceof Error ? error.message : 'We could not load project activity.';
  }
}
