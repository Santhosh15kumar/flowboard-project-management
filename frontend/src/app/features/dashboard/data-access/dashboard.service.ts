import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api.config';
import { Project } from '../../../shared/models/project.model';
import { DashboardApiResponse, DashboardStats } from '../models/dashboard.model';

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  getStats(): Observable<DashboardStats> {
    return this.http
      .get<DashboardApiResponse<DashboardStats>>(`${this.apiBaseUrl}/dashboard/stats`)
      .pipe(map((response) => this.requireData(response, 'Dashboard statistics are unavailable.')));
  }

  getProjects(): Observable<Project[]> {
    return this.http
      .get<DashboardApiResponse<{ projects: Project[] }>>(`${this.apiBaseUrl}/projects`)
      .pipe(map((response) => this.requireData(response, 'Projects are unavailable.').projects));
  }

  private requireData<T>(response: DashboardApiResponse<T>, fallbackMessage: string): T {
    if (!response.success || response.data === undefined) {
      throw new Error(response.message || fallbackMessage);
    }
    return response.data;
  }
}
