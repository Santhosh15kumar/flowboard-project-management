import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api.config';
import { CreateCommentRequest, TaskComment, UpdateCommentRequest } from '../../../shared/models/comment.model';

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
}

@Injectable({ providedIn: 'root' })
export class CommentService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  getForTask(projectId: number, taskId: number): Observable<TaskComment[]> {
    return this.http
      .get<ApiResponse<{ comments: TaskComment[] }>>(this.commentsUrl(projectId, taskId))
      .pipe(map((response) => this.requireData(response, 'Comments are unavailable.').comments));
  }

  create(projectId: number, taskId: number, request: CreateCommentRequest): Observable<TaskComment> {
    return this.http
      .post<ApiResponse<{ comment: TaskComment }>>(this.commentsUrl(projectId, taskId), request)
      .pipe(map((response) => this.requireData(response, 'This comment could not be added.').comment));
  }

  update(projectId: number, taskId: number, commentId: number, request: UpdateCommentRequest): Observable<TaskComment> {
    return this.http
      .put<ApiResponse<{ comment: TaskComment }>>(`${this.commentsUrl(projectId, taskId)}/${commentId}`, request)
      .pipe(map((response) => this.requireData(response, 'This comment could not be updated.').comment));
  }

  delete(projectId: number, taskId: number, commentId: number): Observable<void> {
    return this.http.delete<ApiResponse<never>>(`${this.commentsUrl(projectId, taskId)}/${commentId}`).pipe(
      map((response) => {
        if (!response.success) throw new Error(response.message || 'This comment could not be deleted.');
      }),
    );
  }

  private commentsUrl(projectId: number, taskId: number): string {
    return `${this.apiBaseUrl}/projects/${projectId}/tasks/${taskId}/comments`;
  }

  private requireData<T>(response: ApiResponse<T>, fallbackMessage: string): T {
    if (!response.success || response.data === undefined) {
      throw new Error(response.message || fallbackMessage);
    }
    return response.data;
  }
}
