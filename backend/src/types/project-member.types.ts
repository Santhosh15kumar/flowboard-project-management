export type ProjectMemberRole = "admin" | "member";

export interface AddProjectMemberInput {
  user_id: number;
}

export interface ProjectMember {
  id: number;
  project_id: number;
  user_id: number;
  name: string;
  email: string;
  role: ProjectMemberRole;
  joined_at: Date;
}
