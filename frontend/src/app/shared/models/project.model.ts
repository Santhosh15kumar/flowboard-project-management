export interface Project {
  id: number;
  name: string;
  description: string | null;
  owner_id: number;
  created_at: string | null;
  updated_at: string | null;
}

export interface CreateProjectRequest {
  name: string;
  description?: string;
}

export interface UpdateProjectRequest {
  name: string;
  description: string;
}
