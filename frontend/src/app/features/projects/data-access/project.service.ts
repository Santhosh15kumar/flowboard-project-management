import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api.config';
import { CreateProjectRequest, Project, UpdateProjectRequest } from '../../../shared/models/project.model';

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
}

@Injectable({ providedIn: 'root' })
export class ProjectService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  getAll(): Observable<Project[]> {
    return this.http
      .get<ApiResponse<{ projects: Project[] }>>(`${this.apiBaseUrl}/projects`)
      .pipe(map((response) => this.requireData(response, 'Projects are unavailable.').projects));
  }

  getById(id: number): Observable<Project> {
    return this.http
      .get<ApiResponse<{ project: Project }>>(`${this.apiBaseUrl}/projects/${id}`)
      .pipe(map((response) => this.requireData(response, 'This project could not be loaded.').project));
  }

  create(input: CreateProjectRequest): Observable<Project> {
    return this.http
      .post<ApiResponse<{ project: Project }>>(`${this.apiBaseUrl}/projects`, input)
      .pipe(map((response) => this.requireData(response, 'This project could not be created.').project));
  }

  update(id: number, input: UpdateProjectRequest): Observable<Project> {
    return this.http
      .put<ApiResponse<{ project: Project }>>(`${this.apiBaseUrl}/projects/${id}`, input)
      .pipe(map((response) => this.requireData(response, 'This project could not be updated.').project));
  }

  delete(id: number): Observable<void> {
    return this.http.delete<ApiResponse<never>>(`${this.apiBaseUrl}/projects/${id}`).pipe(
      map((response) => {
        if (!response.success) throw new Error(response.message || 'This project could not be deleted.');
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
