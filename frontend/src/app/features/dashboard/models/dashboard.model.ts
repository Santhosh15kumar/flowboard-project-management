export interface DashboardStats {
  totalProjects: number;
  totalTasks: number;
  todoTasks: number;
  inProgressTasks: number;
  completedTasks: number;
  overdueTasks: number;
}

export interface DashboardApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
}
