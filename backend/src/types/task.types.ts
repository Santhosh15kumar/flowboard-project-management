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

export type TaskSortBy = "created_at" | "due_date" | "priority" | "title";

export type SortOrder = "ASC" | "DESC";

export interface TaskFilters {
  search?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  assigned_to?: number;
  sortBy?: TaskSortBy;
  sortOrder?: SortOrder;
}

export interface PaginationOptions {
  page: number;
  limit: number;
}

export interface PaginatedTasks {
  tasks: Task[];
  pagination: {
    currentPage: number;
    pageSize: number;
    totalItems: number;
    totalPages: number;
  };
}
