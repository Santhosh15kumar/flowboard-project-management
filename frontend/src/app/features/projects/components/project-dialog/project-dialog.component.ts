import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Project } from '../../../../shared/models/project.model';
import { ModalAccessibilityDirective } from '../../../../shared/directives/modal-accessibility.directive';

type ProjectFormMode = 'create' | 'edit';
type ProjectForm = FormGroup<{ name: FormControl<string>; description: FormControl<string> }>;

@Component({
  selector: 'app-project-dialog',
  standalone: true,
  imports: [ReactiveFormsModule, ModalAccessibilityDirective],
  templateUrl: './project-dialog.component.html',
  styleUrl: './project-dialog.component.scss',
})
export class ProjectDialogComponent {
  @Input() formOpen = false;
  @Input() formMode: ProjectFormMode = 'create';
  @Input() formLoading = false;
  @Input() formLoadError = '';
  @Input() formError = '';
  @Input() saving = false;
  @Input({ required: true }) form!: ProjectForm;
  @Input() deleteTarget: Project | null = null;
  @Input() deleteError = '';
  @Input() deleting = false;

  @Output() readonly closeForm = new EventEmitter<void>();
  @Output() readonly retryProjectLoad = new EventEmitter<void>();
  @Output() readonly submitProject = new EventEmitter<void>();
  @Output() readonly cancelDelete = new EventEmitter<void>();
  @Output() readonly confirmDelete = new EventEmitter<void>();

  dismissFormOnEscape(): void {
    if (!this.saving) this.closeForm.emit();
  }

  cancelDeleteOnEscape(): void {
    if (!this.deleting) this.cancelDelete.emit();
  }
}
