export type ProjectMemberRole = 'admin' | 'member';

export interface ProjectMember {
  id: number;
  project_id: number;
  user_id: number;
  name: string;
  email: string;
  role: ProjectMemberRole;
  joined_at: string | null;
}

export interface AddProjectMemberRequest {
  user_id: number;
}
