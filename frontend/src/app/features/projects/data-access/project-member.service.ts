import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/api.config';
import { AddProjectMemberRequest, ProjectMember } from '../../../shared/models/project-member.model';

interface ProjectMembersResponse {
  success: boolean;
  message?: string;
  data?: { members: ProjectMember[] };
}

interface ProjectMemberResponse {
  success: boolean;
  message?: string;
  data?: { member: ProjectMember };
}

interface ApiResponse {
  success: boolean;
  message?: string;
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

  add(projectId: number, request: AddProjectMemberRequest): Observable<ProjectMember> {
    return this.http
      .post<ProjectMemberResponse>(`${this.apiBaseUrl}/projects/${projectId}/members`, request)
      .pipe(map((response) => {
        if (!response.success || !response.data?.member) {
          throw new Error(response.message || 'This project member could not be added.');
        }
        return response.data.member;
      }));
  }

  remove(projectId: number, userId: number): Observable<void> {
    return this.http.delete<ApiResponse>(`${this.apiBaseUrl}/projects/${projectId}/members/${userId}`).pipe(
      map((response) => {
        if (!response.success) throw new Error(response.message || 'This project member could not be removed.');
      }),
    );
  }
}
