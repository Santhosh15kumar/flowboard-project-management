import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { debounceTime, distinctUntilChanged, finalize, map } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { AddProjectMemberRequest, ProjectMember } from '../../../shared/models/project-member.model';
import { Project } from '../../../shared/models/project.model';
import {
  PaginatedTasks,
  Task,
  TaskListQuery,
  TaskPriority,
  TaskSortBy,
  TaskSortOrder,
  TaskStatus,
  UpdateTaskRequest,
} from '../../../shared/models/task.model';
import { ProjectMemberService } from '../data-access/project-member.service';
import { ProjectService } from '../data-access/project.service';
import { TaskService } from '../../tasks/data-access/task.service';
import { TaskAssigneeOption, TaskDialogComponent, TaskDialogMode, TaskFormSubmission } from '../../tasks/components/task-dialog/task-dialog.component';
import { TaskCommentsComponent } from '../../comments/components/task-comments/task-comments.component';
import { ProjectActivityComponent } from '../../activity/components/project-activity/project-activity.component';
import { ProjectMembersComponent } from '../components/project-members/project-members.component';
import { ModalAccessibilityDirective } from '../../../shared/directives/modal-accessibility.directive';

@Component({
  selector: 'app-project-details-page',
  standalone: true,
  imports: [DatePipe, ReactiveFormsModule, RouterLink, TaskDialogComponent, TaskCommentsComponent, ProjectActivityComponent, ProjectMembersComponent, ModalAccessibilityDirective],
  templateUrl: './project-details-page.component.html',
  styleUrl: './project-details-page.component.scss',
})
export class ProjectDetailsPageComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly projectService = inject(ProjectService);
  private readonly projectMemberService = inject(ProjectMemberService);
  private readonly taskService = inject(TaskService);
  private readonly auth = inject(AuthService);
  private readonly destroyRef = inject(DestroyRef);
  private taskRequestId = 0;
  private projectRequestId = 0;
  private membersRequestId = 0;
  private projectIdValue: number | null = null;

  readonly project = signal<Project | null>(null);
  readonly projectLoading = signal(true);
  readonly projectNotFound = signal(false);
  readonly projectError = signal('');
  readonly currentUserId = computed(() => this.auth.user()?.id ?? null);
  readonly isProjectOwner = computed(() => this.project()?.owner_id === this.currentUserId());
  readonly ownerName = computed(() => {
    const user = this.auth.user();
    const project = this.project();
    return user && project && user.id === project.owner_id ? user.name?.trim() || 'You' : 'Project owner';
  });
  readonly ownerEmail = computed(() => {
    const user = this.auth.user();
    const project = this.project();
    return user && project && user.id === project.owner_id ? user.email : '';
  });

  readonly tasks = signal<Task[]>([]);
  readonly pagination = signal<PaginatedTasks['pagination'] | null>(null);
  readonly tasksLoading = signal(false);
  readonly tasksError = signal('');
  readonly searchControl = new FormControl('', { nonNullable: true });
  readonly statusFilter = signal<TaskStatus | ''>('');
  readonly priorityFilter = signal<TaskPriority | ''>('');
  readonly assigneeFilter = signal<number | ''>('');
  readonly sortBy = signal<TaskSortBy | 'position'>('position');
  readonly sortOrder = signal<TaskSortOrder>('ASC');
  readonly page = signal(1);
  readonly pageSize = signal(10);
  readonly activeCommentsTaskId = signal<number | null>(null);
  readonly activityRefreshKey = signal(0);

  readonly members = signal<ProjectMember[]>([]);
  readonly membersLoading = signal(false);
  readonly membersError = signal('');
  readonly addMemberForm = new FormGroup({
    userId: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^[1-9]\d*$/)] }),
  });
  readonly addingMember = signal(false);
  readonly addMemberError = signal('');
  readonly memberSuccess = signal('');
  readonly removingMemberId = signal<number | null>(null);
  readonly removeMemberError = signal('');
  readonly assigneeOptions = computed<TaskAssigneeOption[]>(() => {
    const project = this.project();
    if (!project) return [];
    const user = this.auth.user();
    const owner: TaskAssigneeOption = {
      id: project.owner_id,
      name: user?.id === project.owner_id ? user.name?.trim() || 'You' : 'Project owner',
      email: user?.id === project.owner_id ? user.email : '',
    };
    const memberOptions = this.members()
      .filter((member) => member.user_id !== project.owner_id)
      .map((member) => ({ id: member.user_id, name: member.name, email: member.email }));
    return [owner, ...memberOptions];
  });

  readonly taskDialogOpen = signal(false);
  readonly taskDialogMode = signal<TaskDialogMode>('create');
  readonly editingTask = signal<Task | null>(null);
  readonly editingTaskId = signal<number | null>(null);
  readonly taskDialogLoading = signal(false);
  readonly taskDialogLoadError = signal('');
  readonly taskDialogError = signal('');
  readonly taskSaving = signal(false);

  readonly deleteTarget = signal<Task | null>(null);
  readonly deleteError = signal('');
  readonly deleting = signal(false);

  ngOnInit(): void {
    this.searchControl.valueChanges
      .pipe(debounceTime(250), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.reloadFromFirstPage());
    this.route.paramMap
      .pipe(
        map((params) => {
          const rawId = params.get('projectId');
          const id = rawId === null ? NaN : Number(rawId);
          return Number.isSafeInteger(id) && id > 0 ? id : null;
        }),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((id) => this.openProject(id));
  }

  private openProject(id: number | null): void {
    this.projectIdValue = id;
    this.projectRequestId++;
    this.taskRequestId++;
    this.membersRequestId++;
    this.project.set(null);
    this.tasks.set([]);
    this.pagination.set(null);
    this.members.set([]);
    this.tasksLoading.set(false);
    this.membersLoading.set(false);
    this.tasksError.set('');
    this.membersError.set('');
    this.projectError.set('');
    this.projectNotFound.set(false);
    this.activeCommentsTaskId.set(null);
    this.searchControl.setValue('', { emitEvent: false });
    this.statusFilter.set('');
    this.priorityFilter.set('');
    this.assigneeFilter.set('');
    this.sortBy.set('position');
    this.sortOrder.set('ASC');
    this.page.set(1);
    this.pageSize.set(10);
    this.taskDialogOpen.set(false);
    this.taskDialogLoading.set(false);
    this.editingTask.set(null);
    this.editingTaskId.set(null);
    this.deleteTarget.set(null);
    this.deleteError.set('');
    this.addMemberError.set('');
    this.removeMemberError.set('');
    this.memberSuccess.set('');
    this.projectLoading.set(id !== null);

    if (id === null) {
      this.projectLoading.set(false);
      this.projectNotFound.set(true);
      return;
    }
    this.loadProject();
  }

  loadProject(): void {
    const id = this.projectIdValue;
    if (id === null) return;
    const requestId = ++this.projectRequestId;
    this.projectLoading.set(true);
    this.projectError.set('');
    this.projectNotFound.set(false);
    this.projectService.getById(id).pipe(finalize(() => {
      if (requestId === this.projectRequestId) this.projectLoading.set(false);
    })).subscribe({
      next: (project) => {
        if (requestId !== this.projectRequestId || id !== this.projectIdValue) return;
        this.project.set(project);
        this.loadTasks();
        if (this.isProjectOwner()) this.loadMembers();
      },
      error: (error: unknown) => {
        if (requestId !== this.projectRequestId || id !== this.projectIdValue) return;
        if (this.handleUnauthorized(error)) return;
        if (error instanceof HttpErrorResponse && error.status === 404) {
          this.projectNotFound.set(true);
          return;
        }
        this.projectError.set(this.getErrorMessage(error, 'We could not load this project.'));
      },
    });
  }

  loadTasks(): void {
    const projectId = this.projectIdValue;
    if (projectId === null || !this.project()) return;

    const requestId = ++this.taskRequestId;
    this.tasksLoading.set(true);
    this.tasksError.set('');
    const query: TaskListQuery = {
      page: this.page(),
      limit: this.pageSize(),
      ...(this.searchControl.value.trim() ? { search: this.searchControl.value.trim() } : {}),
      ...(this.statusFilter() ? { status: this.statusFilter() as TaskStatus } : {}),
      ...(this.priorityFilter() ? { priority: this.priorityFilter() as TaskPriority } : {}),
      ...(this.assigneeFilter() !== '' ? { assigned_to: this.assigneeFilter() as number } : {}),
      ...(this.sortBy() !== 'position' ? { sortBy: this.sortBy() as TaskSortBy } : {}),
      sortOrder: this.sortOrder(),
    };

    this.taskService.getForProject(projectId, query)
      .pipe(finalize(() => {
        if (requestId === this.taskRequestId) this.tasksLoading.set(false);
      }))
      .subscribe({
        next: (result) => {
          if (requestId !== this.taskRequestId) return;
          if (result.pagination.totalPages > 0 && this.page() > result.pagination.totalPages) {
            this.page.set(result.pagination.totalPages);
            this.loadTasks();
            return;
          }
          if (result.pagination.totalPages === 0 && this.page() !== 1) {
            this.page.set(1);
            this.loadTasks();
            return;
          }
          this.tasks.set(result.tasks);
          this.pagination.set(result.pagination);
        },
        error: (error: unknown) => {
          if (requestId !== this.taskRequestId) return;
          if (this.handleUnauthorized(error)) return;
          this.tasksError.set(this.getErrorMessage(error, 'We could not load tasks for this project.'));
        },
      });
  }

  loadMembers(): void {
    const projectId = this.projectIdValue;
    if (projectId === null || !this.isProjectOwner()) return;
    const requestId = ++this.membersRequestId;
    this.membersLoading.set(true);
    this.membersError.set('');
    this.projectMemberService.getForProject(projectId).pipe(finalize(() => {
      if (requestId === this.membersRequestId) this.membersLoading.set(false);
    })).subscribe({
      next: (members) => {
        if (requestId === this.membersRequestId && projectId === this.projectIdValue) this.members.set(members);
      },
      error: (error: unknown) => {
        if (requestId !== this.membersRequestId || projectId !== this.projectIdValue) return;
        if (this.handleUnauthorized(error)) return;
        this.membersError.set(this.getErrorMessage(error, 'Project assignee names are unavailable.'));
      },
    });
  }

  setStatusFilter(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.statusFilter.set(value as TaskStatus | '');
    this.reloadFromFirstPage();
  }

  addProjectMember(): void {
    const projectId = this.projectIdValue;
    if (projectId === null || !this.isProjectOwner() || this.addingMember() || this.removingMemberId() !== null) return;
    this.addMemberForm.markAllAsTouched();
    if (this.addMemberForm.invalid) return;

    const userId = Number(this.addMemberForm.controls.userId.value);
    if (!Number.isSafeInteger(userId) || userId <= 0) return;
    const request: AddProjectMemberRequest = { user_id: userId };
    this.addMemberError.set('');
    this.removeMemberError.set('');
    this.memberSuccess.set('');
    this.addingMember.set(true);
    this.projectMemberService.add(projectId, request).pipe(finalize(() => this.addingMember.set(false))).subscribe({
      next: (member) => {
        this.members.update((members) => [...members.filter((item) => item.user_id !== member.user_id), member]);
        this.addMemberForm.reset();
        this.memberSuccess.set('Project member added.');
        this.loadMembers();
        this.loadTasks();
        this.refreshActivity();
      },
      error: (error: unknown) => {
        if (this.handleUnauthorized(error)) return;
        this.addMemberError.set(this.getErrorMessage(error, 'We could not add this project member.'));
      },
    });
  }

  removeProjectMember(userId: number): void {
    const projectId = this.projectIdValue;
    if (projectId === null || !this.isProjectOwner() || this.addingMember() || this.removingMemberId() !== null) return;
    this.addMemberError.set('');
    this.removeMemberError.set('');
    this.memberSuccess.set('');
    this.removingMemberId.set(userId);
    this.projectMemberService.remove(projectId, userId).pipe(finalize(() => this.removingMemberId.set(null))).subscribe({
      next: () => {
        this.members.update((members) => members.filter((member) => member.user_id !== userId));
        if (this.assigneeFilter() === userId) {
          this.assigneeFilter.set('');
          this.page.set(1);
        }
        this.memberSuccess.set('Project member removed. Their assigned tasks are now unassigned.');
        this.loadMembers();
        this.loadTasks();
        this.refreshActivity();
      },
      error: (error: unknown) => {
        if (this.handleUnauthorized(error)) return;
        this.removeMemberError.set(this.getErrorMessage(error, 'We could not remove this project member.'));
      },
    });
  }

  setPriorityFilter(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.priorityFilter.set(value as TaskPriority | '');
    this.reloadFromFirstPage();
  }

  setAssigneeFilter(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.assigneeFilter.set(value ? Number(value) : '');
    this.reloadFromFirstPage();
  }

  setSortBy(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.sortBy.set(value as TaskSortBy | 'position');
    this.reloadFromFirstPage();
  }

  setSortOrder(event: Event): void {
    this.sortOrder.set((event.target as HTMLSelectElement).value as TaskSortOrder);
    this.reloadFromFirstPage();
  }

  setPageSize(event: Event): void {
    this.pageSize.set(Number((event.target as HTMLSelectElement).value));
    this.reloadFromFirstPage();
  }

  resetFilters(): void {
    this.searchControl.setValue('', { emitEvent: false });
    this.statusFilter.set('');
    this.priorityFilter.set('');
    this.assigneeFilter.set('');
    this.sortBy.set('position');
    this.sortOrder.set('ASC');
    this.reloadFromFirstPage();
  }

  previousPage(): void {
    if (this.page() <= 1 || this.tasksLoading()) return;
    this.page.update((current) => current - 1);
    this.loadTasks();
  }

  nextPage(): void {
    const totalPages = this.pagination()?.totalPages ?? 0;
    if (this.page() >= totalPages || this.tasksLoading()) return;
    this.page.update((current) => current + 1);
    this.loadTasks();
  }

  openCreateTask(): void {
    this.taskDialogMode.set('create');
    this.editingTask.set(null);
    this.editingTaskId.set(null);
    this.taskDialogLoadError.set('');
    this.taskDialogError.set('');
    this.taskDialogLoading.set(false);
    this.taskDialogOpen.set(true);
  }

  openEditTask(task: Task): void {
    this.taskDialogMode.set('edit');
    this.editingTask.set(null);
    this.editingTaskId.set(task.id);
    this.taskDialogLoadError.set('');
    this.taskDialogError.set('');
    this.taskDialogLoading.set(true);
    this.taskDialogOpen.set(true);
    this.loadTaskForEdit(task.id);
  }

  retryEditTask(): void {
    const id = this.editingTaskId();
    if (id !== null && !this.taskDialogLoading()) this.loadTaskForEdit(id);
  }

  submitTask(submission: TaskFormSubmission): void {
    if (this.taskSaving()) return;
    const projectId = this.projectIdValue;
    if (projectId === null) return;

    const updateRequest: UpdateTaskRequest = {
      title: submission.title,
      description: submission.description,
      status: submission.status,
      priority: submission.priority,
      assigned_to: submission.assigned_to,
      due_date: submission.due_date,
    };
    const createRequest = {
      title: submission.title,
      description: submission.description,
      priority: submission.priority,
      assigned_to: submission.assigned_to,
      due_date: submission.due_date,
    };
    const taskId = this.editingTaskId();
    if (this.taskDialogMode() === 'edit' && taskId === null) return;

    this.taskDialogError.set('');
    this.taskSaving.set(true);
    const request = this.taskDialogMode() === 'create'
      ? this.taskService.create(projectId, createRequest)
      : this.taskService.update(taskId!, updateRequest);
    request.pipe(finalize(() => this.taskSaving.set(false))).subscribe({
      next: () => {
        const wasCreate = this.taskDialogMode() === 'create';
        this.taskDialogOpen.set(false);
        if (wasCreate) this.page.set(1);
        this.refreshActivity();
        this.loadTasks();
      },
      error: (error: unknown) => {
        if (this.handleUnauthorized(error)) return;
        this.taskDialogError.set(this.getErrorMessage(error, 'We could not save this task.'));
      },
    });
  }

  requestDelete(task: Task): void {
    this.deleteError.set('');
    this.deleteTarget.set(task);
  }

  cancelDelete(): void {
    if (this.deleting()) return;
    this.deleteTarget.set(null);
    this.deleteError.set('');
  }

  confirmDelete(): void {
    const task = this.deleteTarget();
    if (!task || this.deleting()) return;
    this.deleteError.set('');
    this.deleting.set(true);
    this.taskService.delete(task.id).pipe(finalize(() => this.deleting.set(false))).subscribe({
      next: () => {
        this.deleteTarget.set(null);
        this.refreshActivity();
        this.loadTasks();
      },
      error: (error: unknown) => {
        if (this.handleUnauthorized(error)) return;
        this.deleteError.set(this.getErrorMessage(error, 'We could not delete this task.'));
      },
    });
  }

  closeDialogs(): void {
    if (this.taskSaving() || this.deleting()) return;
    if (this.deleteTarget()) this.cancelDelete();
    else if (this.taskDialogOpen()) this.taskDialogOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeDialogs();
  }

  assigneeLabel(userId: number | null): string {
    if (userId === null) return 'Unassigned';
    return this.assigneeOptions().find((assignee) => assignee.id === userId)?.name || `User ID ${userId}`;
  }

  statusLabel(status: TaskStatus): string {
    return status === 'todo' ? 'To Do' : status === 'in_progress' ? 'In Progress' : 'Done';
  }

  toggleComments(taskId: number): void {
    this.activeCommentsTaskId.update((current) => current === taskId ? null : taskId);
  }

  refreshActivity(): void {
    this.activityRefreshKey.update((current) => current + 1);
  }

  private loadTaskForEdit(id: number): void {
    this.taskDialogLoading.set(true);
    this.taskDialogLoadError.set('');
    this.taskService.getById(id).pipe(finalize(() => this.taskDialogLoading.set(false))).subscribe({
      next: (task) => {
        if (!this.taskDialogOpen() || this.taskDialogMode() !== 'edit' || this.editingTaskId() !== id) return;
        if (task.project_id !== this.projectIdValue) {
          this.taskDialogLoadError.set('This task does not belong to the current project.');
          return;
        }
        this.editingTask.set(task);
      },
      error: (error: unknown) => {
        if (this.handleUnauthorized(error)) return;
        this.taskDialogLoadError.set(this.getErrorMessage(error, 'We could not load this task.'));
      },
    });
  }

  private reloadFromFirstPage(): void {
    this.page.set(1);
    this.loadTasks();
  }

  private handleUnauthorized(error: unknown): boolean {
    if (error instanceof HttpErrorResponse && error.status === 401) {
      this.auth.logout();
      return true;
    }
    return false;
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
