import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Task, TaskPriority, TaskStatus } from '../../../../shared/models/task.model';
import { ModalAccessibilityDirective } from '../../../../shared/directives/modal-accessibility.directive';

export type TaskDialogMode = 'create' | 'edit';

export interface TaskAssigneeOption {
  id: number;
  name: string;
  email: string;
}

export interface TaskFormSubmission {
  title: string;
  description: string | null;
  status?: TaskStatus;
  priority: TaskPriority;
  assigned_to: number | null;
  due_date: string | null;
}

@Component({
  selector: 'app-task-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, ModalAccessibilityDirective],
  templateUrl: './task-dialog.component.html',
  styleUrl: './task-dialog.component.scss',
})
export class TaskDialogComponent implements OnChanges {
  private readonly formBuilder = inject(FormBuilder);

  @Input() open = false;
  @Input() mode: TaskDialogMode = 'create';
  @Input() task: Task | null = null;
  @Input() loading = false;
  @Input() loadError = '';
  @Input() errorMessage = '';
  @Input() saving = false;
  @Input() assignees: TaskAssigneeOption[] = [];

  @Output() readonly dismissed = new EventEmitter<void>();
  @Output() readonly retryLoad = new EventEmitter<void>();
  @Output() readonly submitted = new EventEmitter<TaskFormSubmission>();

  readonly form = this.formBuilder.nonNullable.group({
    title: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(200)]],
    description: [''],
    status: ['todo' as TaskStatus, Validators.required],
    priority: ['medium' as TaskPriority, Validators.required],
    assignedTo: [''],
    dueDate: [''],
  });

  readonly formInvalid = signal(false);

  get currentAssigneeUnavailable(): boolean {
    const assignedTo = this.task?.assigned_to;
    return assignedTo !== null && assignedTo !== undefined && !this.assignees.some((assignee) => assignee.id === assignedTo);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (this.mode === 'create' && (changes['open'] || changes['mode']) && this.open) {
      this.resetForm();
    } else if (this.mode === 'edit' && changes['task'] && this.task) {
      this.form.reset({
        title: this.task.title,
        description: this.task.description ?? '',
        status: this.task.status,
        priority: this.task.priority,
        assignedTo: this.task.assigned_to === null ? '' : String(this.task.assigned_to),
        dueDate: this.task.due_date ?? '',
      });
      this.formInvalid.set(false);
    }
  }

  submit(): void {
    if (this.saving || this.loading) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.formInvalid.set(true);
      return;
    }

    const value = this.form.getRawValue();
    const submission: TaskFormSubmission = {
      title: value.title.trim(),
      description: value.description.trim() || null,
      priority: value.priority,
      assigned_to: value.assignedTo ? Number(value.assignedTo) : null,
      due_date: value.dueDate || null,
    };
    if (this.mode === 'edit') submission.status = value.status;
    this.submitted.emit(submission);
  }

  private resetForm(): void {
    this.form.reset({ title: '', description: '', status: 'todo', priority: 'medium', assignedTo: '', dueDate: '' });
    this.formInvalid.set(false);
  }
}
