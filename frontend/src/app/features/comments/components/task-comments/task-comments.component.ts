import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, EventEmitter, Input, OnChanges, Output, SimpleChanges, ViewChild, afterNextRender, inject, signal, Injector } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { AuthService } from '../../../../core/auth/auth.service';
import { CommentService } from '../../data-access/comment.service';
import { TaskComment } from '../../../../shared/models/comment.model';
import { ModalAccessibilityDirective } from '../../../../shared/directives/modal-accessibility.directive';

@Component({
  selector: 'app-task-comments',
  standalone: true,
  imports: [DatePipe, ReactiveFormsModule, ModalAccessibilityDirective],
  templateUrl: './task-comments.component.html',
  styleUrl: './task-comments.component.scss',
})
export class TaskCommentsComponent implements OnChanges {
  private readonly commentService = inject(CommentService);
  private readonly auth = inject(AuthService);
  private readonly host: HTMLElement = inject(ElementRef).nativeElement as HTMLElement;
  private readonly injector = inject(Injector);
  private pendingEditActionFocusId: number | null = null;

  @ViewChild('editCommentInput') set editCommentInput(input: ElementRef<HTMLTextAreaElement> | undefined) {
    input?.nativeElement.focus();
  }

  @Input({ required: true }) projectId!: number;
  @Input({ required: true }) taskId!: number;
  @Input() currentUserId: number | null = null;
  @Output() readonly commentsChanged = new EventEmitter<void>();

  readonly comments = signal<TaskComment[]>([]);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly mutationError = signal('');
  readonly successMessage = signal('');
  readonly posting = signal(false);
  readonly editingId = signal<number | null>(null);
  readonly savingEdit = signal(false);
  readonly deleteTarget = signal<TaskComment | null>(null);
  readonly deleting = signal(false);
  readonly commentForm = new FormGroup({
    content: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(5000)] }),
  });
  readonly editForm = new FormGroup({
    content: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(5000)] }),
  });

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['projectId'] || changes['taskId']) this.loadComments();
  }

  loadComments(): void {
    if (!Number.isSafeInteger(this.projectId) || !Number.isSafeInteger(this.taskId)) return;
    this.loading.set(true);
    this.loadError.set('');
    this.commentService.getForTask(this.projectId, this.taskId)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (comments) => {
          this.comments.set(comments);
          if (this.pendingEditActionFocusId !== null) {
            const commentId = this.pendingEditActionFocusId;
            this.pendingEditActionFocusId = null;
            this.restoreEditActionFocus(commentId);
          }
        },
        error: (error: unknown) => {
          this.pendingEditActionFocusId = null;
          this.loadError.set(this.getErrorMessage(error, 'We could not load comments.'));
        },
      });
  }

  addComment(): void {
    const content = this.commentForm.controls.content.value.trim();
    if (!content || this.commentForm.invalid || this.posting()) return;
    this.posting.set(true);
    this.mutationError.set('');
    this.successMessage.set('');
    this.commentService.create(this.projectId, this.taskId, { content })
      .pipe(finalize(() => this.posting.set(false)))
      .subscribe({
        next: (comment) => {
          this.comments.update((comments) => [...comments, comment]);
          this.commentForm.reset();
          this.successMessage.set('Comment added.');
          this.refreshAfterMutation();
        },
        error: (error: unknown) => this.mutationError.set(this.getErrorMessage(error, 'We could not add your comment.')),
      });
  }

  beginEdit(comment: TaskComment): void {
    if (!this.isOwnComment(comment) || this.savingEdit() || this.deleting()) return;
    this.editingId.set(comment.id);
    this.editForm.controls.content.setValue(comment.content);
    this.mutationError.set('');
    this.successMessage.set('');
  }

  cancelEdit(): void {
    if (this.savingEdit()) return;
    const commentId = this.editingId();
    this.editingId.set(null);
    this.editForm.reset();
    this.mutationError.set('');
    if (commentId !== null) this.restoreEditActionFocus(commentId);
  }

  saveEdit(comment: TaskComment): void {
    const content = this.editForm.controls.content.value.trim();
    if (!this.isOwnComment(comment) || !content || this.editForm.invalid || this.savingEdit()) return;
    this.savingEdit.set(true);
    this.mutationError.set('');
    this.successMessage.set('');
    this.commentService.update(this.projectId, this.taskId, comment.id, { content })
      .pipe(finalize(() => this.savingEdit.set(false)))
      .subscribe({
        next: (updatedComment) => {
          this.comments.update((comments) => comments.map((item) => item.id === updatedComment.id ? updatedComment : item));
          this.editingId.set(null);
          this.pendingEditActionFocusId = updatedComment.id;
          this.successMessage.set('Comment updated.');
          this.refreshAfterMutation();
        },
        error: (error: unknown) => this.mutationError.set(this.getErrorMessage(error, 'We could not update this comment.')),
      });
  }

  requestDelete(comment: TaskComment): void {
    if (!this.isOwnComment(comment) || this.deleting()) return;
    this.deleteTarget.set(comment);
    this.mutationError.set('');
    this.successMessage.set('');
  }

  cancelDelete(): void {
    if (this.deleting()) return;
    this.deleteTarget.set(null);
    this.mutationError.set('');
  }

  confirmDelete(): void {
    const target = this.deleteTarget();
    if (!target || !this.isOwnComment(target) || this.deleting()) return;
    this.deleting.set(true);
    this.mutationError.set('');
    this.commentService.delete(this.projectId, this.taskId, target.id)
      .pipe(finalize(() => this.deleting.set(false)))
      .subscribe({
        next: () => {
          this.comments.update((comments) => comments.filter((comment) => comment.id !== target.id));
          this.deleteTarget.set(null);
          this.successMessage.set('Comment deleted.');
          this.refreshAfterMutation();
        },
        error: (error: unknown) => this.mutationError.set(this.getErrorMessage(error, 'We could not delete this comment.')),
      });
  }

  isOwnComment(comment: TaskComment): boolean {
    return this.currentUserId !== null && comment.user_id === this.currentUserId;
  }

  private refreshAfterMutation(): void {
    this.commentsChanged.emit();
    this.loadComments();
  }

  private restoreEditActionFocus(commentId: number): void {
    afterNextRender(() => {
      this.host.querySelector<HTMLButtonElement>(`[data-edit-comment-action="${commentId}"]`)?.focus();
    }, { injector: this.injector });
  }

  private getErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401) {
        this.auth.logout();
        return 'Your session has expired. Please sign in again.';
      }
      if (error.status === 0) return 'FlowBoard could not be reached. Check your connection and try again.';
      if (error.status >= 500) return 'FlowBoard is having trouble right now. Please try again in a moment.';
      const message = error.error && typeof error.error === 'object' && 'message' in error.error ? error.error['message'] : null;
      return typeof message === 'string' ? message : fallback;
    }
    return error instanceof Error ? error.message : fallback;
  }
}
