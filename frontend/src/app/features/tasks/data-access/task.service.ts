import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api.config';
import {
  CreateTaskRequest,
  PaginatedTasks,
  Task,
  TaskListQuery,
  UpdateTaskRequest,
} from '../../../shared/models/task.model';

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
}

@Injectable({ providedIn: 'root' })
export class TaskService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  getForProject(projectId: number, query: TaskListQuery): Observable<PaginatedTasks> {
    let params = new HttpParams().set('page', query.page).set('limit', query.limit);
    if (query.search) params = params.set('search', query.search);
    if (query.status) params = params.set('status', query.status);
    if (query.priority) params = params.set('priority', query.priority);
    if (query.assigned_to !== undefined) params = params.set('assigned_to', query.assigned_to);
    if (query.sortBy) params = params.set('sortBy', query.sortBy);
    if (query.sortOrder) params = params.set('sortOrder', query.sortOrder);

    return this.http
      .get<ApiResponse<PaginatedTasks>>(`${this.apiBaseUrl}/projects/${projectId}/tasks`, { params })
      .pipe(map((response) => this.requireData(response, 'Tasks are unavailable.')));
  }

  getById(taskId: number): Observable<Task> {
    return this.http
      .get<ApiResponse<Task>>(`${this.apiBaseUrl}/tasks/${taskId}`)
      .pipe(map((response) => this.requireData(response, 'This task could not be loaded.')));
  }

  create(projectId: number, request: CreateTaskRequest): Observable<Task> {
    return this.http
      .post<ApiResponse<Task>>(`${this.apiBaseUrl}/projects/${projectId}/tasks`, request)
      .pipe(map((response) => this.requireData(response, 'This task could not be created.')));
  }

  update(taskId: number, request: UpdateTaskRequest): Observable<Task> {
    return this.http
      .put<ApiResponse<Task>>(`${this.apiBaseUrl}/tasks/${taskId}`, request)
      .pipe(map((response) => this.requireData(response, 'This task could not be updated.')));
  }

  delete(taskId: number): Observable<void> {
    return this.http.delete<ApiResponse<never>>(`${this.apiBaseUrl}/tasks/${taskId}`).pipe(
      map((response) => {
        if (!response.success) throw new Error(response.message || 'This task could not be deleted.');
      }),
    );
  }

  private requireData<T>(response: ApiResponse<T>, fallbackMessage: string): T {
    if (!response.success || response.data === undefined) {
      throw new Error(response.message || fallbackMessage);
    }
    return response.data;
  }
}
