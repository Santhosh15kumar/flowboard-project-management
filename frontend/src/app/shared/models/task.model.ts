export type TaskStatus = 'todo' | 'in_progress' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskSortBy = 'created_at' | 'due_date' | 'priority' | 'title';
export type TaskSortOrder = 'ASC' | 'DESC';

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
  created_at: string | null;
  updated_at: string | null;
}

export interface TaskPagination {
  currentPage: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface PaginatedTasks {
  tasks: Task[];
  pagination: TaskPagination;
}

export interface TaskListQuery {
  page: number;
  limit: number;
  search?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  assigned_to?: number;
  sortBy?: TaskSortBy;
  sortOrder?: TaskSortOrder;
}

export interface CreateTaskRequest {
  title: string;
  description?: string | null;
  priority?: TaskPriority;
  assigned_to?: number | null;
  due_date?: string | null;
}

export interface UpdateTaskRequest {
  title?: string;
  description?: string | null;
  status?: TaskStatus;
  priority?: TaskPriority;
  assigned_to?: number | null;
  due_date?: string | null;
}
