import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api.config';
import { ActivityLog } from '../../../shared/models/activity.model';

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
}

@Injectable({ providedIn: 'root' })
export class ActivityService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  getForProject(projectId: number): Observable<ActivityLog[]> {
    return this.http
      .get<ApiResponse<ActivityLog[]>>(`${this.apiBaseUrl}/projects/${projectId}/activity`)
      .pipe(map((response) => {
        if (!response.success || response.data === undefined) {
          throw new Error(response.message || 'Project activity is unavailable.');
        }
        return response.data;
      }));
  }
}
