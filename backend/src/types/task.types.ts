export type TaskStatus = "todo" | "in_progress" | "done";

export type TaskPriority = "low" | "medium" | "high";

export interface CreateTaskInput {
  title: string;
  description?: string | null;
  priority?: TaskPriority;
  assigned_to?: number | null;
  due_date?: string | null;
  position?: number;
}

export interface UpdateTaskInput {
  title?: string;
  description?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  assigned_to?: number | null;
  due_date?: string | null;
  position?: number;
}

export interface Task {
  id: number;
  project_id: number;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  assigned_to: number | null;
  due_date: string | null;
  position: number;
  created_at: Date;
  updated_at: Date;
}
