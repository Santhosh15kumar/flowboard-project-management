import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api.config';
import { ProjectMember } from '../../../shared/models/project-member.model';

interface ProjectMembersResponse {
  success: boolean;
  message?: string;
  data?: { members: ProjectMember[] };
}

@Injectable({ providedIn: 'root' })
export class ProjectMemberService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  getForProject(projectId: number): Observable<ProjectMember[]> {
    return this.http
      .get<ProjectMembersResponse>(`${this.apiBaseUrl}/projects/${projectId}/members`)
      .pipe(map((response) => {
        if (!response.success || !response.data) {
          throw new Error(response.message || 'Project members are unavailable.');
        }
        return response.data.members;
      }));
  }
}
