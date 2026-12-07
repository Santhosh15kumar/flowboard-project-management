import { DatePipe } from '@angular/common';
import { Component, EventEmitter, Input, Output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ProjectMember } from '../../../../shared/models/project-member.model';
import { ModalAccessibilityDirective } from '../../../../shared/directives/modal-accessibility.directive';

@Component({
  selector: 'app-project-members',
  standalone: true,
  imports: [DatePipe, ReactiveFormsModule, ModalAccessibilityDirective],
  templateUrl: './project-members.component.html',
  styleUrl: './project-members.component.scss',
})
export class ProjectMembersComponent {
  @Input() members: ProjectMember[] = [];
  @Input() ownerName = 'Project owner';
  @Input() ownerEmail = '';
  @Input() loading = false;
  @Input() loadError = '';
  @Input() canManage = false;
  @Input({ required: true }) addMemberForm!: FormGroup<{ userId: FormControl<string> }>;
  @Input() adding = false;
  @Input() addError = '';
  @Input() successMessage = '';
  @Input() removingUserId: number | null = null;
  @Input() removeError = '';

  @Output() readonly addSubmitted = new EventEmitter<void>();
  @Output() readonly retry = new EventEmitter<void>();
  @Output() readonly removeConfirmed = new EventEmitter<number>();

  readonly pendingRemoval = signal<ProjectMember | null>(null);

  submitAdd(): void {
    if (!this.canManage || this.adding || this.removingUserId !== null) return;
    if (this.addMemberForm.invalid) {
      this.addMemberForm.markAllAsTouched();
      return;
    }
    this.addSubmitted.emit();
  }

  requestRemove(member: ProjectMember): void {
    if (!this.canManage || this.adding || this.removingUserId !== null) return;
    this.pendingRemoval.set(member);
  }

  cancelRemove(): void {
    if (this.removingUserId !== null) return;
    this.pendingRemoval.set(null);
  }

  confirmRemove(): void {
    const member = this.pendingRemoval();
    if (!member || !this.canManage || this.adding || this.removingUserId !== null) return;
    this.pendingRemoval.set(null);
    this.removeConfirmed.emit(member.user_id);
  }
}
