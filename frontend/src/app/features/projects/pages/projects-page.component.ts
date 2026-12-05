import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../../core/auth/auth.service';
import { CreateProjectRequest, Project, UpdateProjectRequest } from '../../../shared/models/project.model';
import { ProjectDialogComponent } from '../components/project-dialog/project-dialog.component';
import { ProjectService } from '../data-access/project.service';

type ProjectFormMode = 'create' | 'edit';

@Component({
  selector: 'app-projects-page',
  standalone: true,
  imports: [DatePipe, ProjectDialogComponent, RouterLink],
  templateUrl: './projects-page.component.html',
  styleUrl: './projects-page.component.scss',
})
export class ProjectsPageComponent implements OnInit {
  private readonly formBuilder = inject(FormBuilder);
  private readonly projectService = inject(ProjectService);
  private readonly auth = inject(AuthService);

  readonly projects = signal<Project[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly projectCount = computed(() => this.projects().length);

  readonly formOpen = signal(false);
  readonly formMode = signal<ProjectFormMode>('create');
  readonly editProjectId = signal<number | null>(null);
  readonly formLoading = signal(false);
  readonly formLoadError = signal('');
  readonly formError = signal('');
  readonly saving = signal(false);
  readonly form = this.formBuilder.nonNullable.group({
    name: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(150)]],
    description: [''],
  });

  readonly deleteTarget = signal<Project | null>(null);
  readonly deleteError = signal('');
  readonly deleting = signal(false);

  ngOnInit(): void {
    this.loadProjects();
  }

  loadProjects(): void {
    this.loading.set(true);
    this.loadError.set('');
    this.projectService.getAll().pipe(finalize(() => this.loading.set(false))).subscribe({
      next: (projects) => this.projects.set(projects),
      error: (error: unknown) => {
        if (this.handleUnauthorized(error)) return;
        this.loadError.set(this.getErrorMessage(error, 'We could not load your projects.'));
      },
    });
  }

  openCreateDialog(): void {
    this.formMode.set('create');
    this.editProjectId.set(null);
    this.form.reset({ name: '', description: '' });
    this.formError.set('');
    this.formLoadError.set('');
    this.formLoading.set(false);
    this.formOpen.set(true);
  }

  openEditDialog(project: Project): void {
    this.formMode.set('edit');
    this.editProjectId.set(project.id);
    this.form.reset({ name: '', description: '' });
    this.formError.set('');
    this.formLoadError.set('');
    this.formLoading.set(true);
    this.formOpen.set(true);
    this.loadProjectForEdit(project.id);
  }

  retryProjectLoad(): void {
    const id = this.editProjectId();
    if (id !== null && !this.formLoading()) this.loadProjectForEdit(id);
  }

  submitProject(): void {
    if (this.saving()) return;
    this.formError.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const id = this.editProjectId();
    if (this.formMode() === 'edit' && id === null) return;

    const { name, description } = this.form.getRawValue();
    const cleanName = name.trim();
    const cleanDescription = description.trim();
    const request = this.formMode() === 'create'
      ? this.projectService.create({
          name: cleanName,
          ...(cleanDescription ? { description: cleanDescription } : {}),
        } satisfies CreateProjectRequest)
      : this.projectService.update(id!, {
          name: cleanName,
          description: cleanDescription,
        } satisfies UpdateProjectRequest);

    this.saving.set(true);
    request.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.formOpen.set(false);
        this.loadProjects();
      },
      error: (error: unknown) => {
        if (this.handleUnauthorized(error)) return;
        this.formError.set(this.getErrorMessage(error, `We could not ${this.formMode() === 'create' ? 'create' : 'update'} the project.`));
      },
    });
  }

  requestDelete(project: Project): void {
    this.deleteError.set('');
    this.deleteTarget.set(project);
  }

  cancelDelete(): void {
    if (this.deleting()) return;
    this.deleteTarget.set(null);
    this.deleteError.set('');
  }

  confirmDelete(): void {
    const project = this.deleteTarget();
    if (!project || this.deleting()) return;

    this.deleteError.set('');
    this.deleting.set(true);
    this.projectService.delete(project.id).pipe(finalize(() => this.deleting.set(false))).subscribe({
      next: () => {
        this.deleteTarget.set(null);
        this.loadProjects();
      },
      error: (error: unknown) => {
        if (this.handleUnauthorized(error)) return;
        this.deleteError.set(this.getErrorMessage(error, 'We could not delete this project.'));
      },
    });
  }

  closeDialogsOnEscape(): void {
    if (this.deleting() || this.saving()) return;
    if (this.deleteTarget()) this.cancelDelete();
    else if (this.formOpen()) this.formOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeDialogsOnEscape();
  }

  private loadProjectForEdit(id: number): void {
    this.formLoading.set(true);
    this.formLoadError.set('');
    this.projectService.getById(id).pipe(finalize(() => this.formLoading.set(false))).subscribe({
      next: (project) => {
        if (!this.formOpen() || this.formMode() !== 'edit' || this.editProjectId() !== id) return;
        this.form.reset({ name: project.name, description: project.description ?? '' });
      },
      error: (error: unknown) => {
        if (this.handleUnauthorized(error)) return;
        this.formLoadError.set(this.getErrorMessage(error, 'We could not load this project.'));
      },
    });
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
