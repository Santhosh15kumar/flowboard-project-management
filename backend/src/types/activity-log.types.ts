export type ActivityActionType =
  | "task_created"
  | "task_updated"
  | "task_status_changed"
  | "task_assigned"
  | "task_deleted"
  | "comment_added"
  | "comment_updated"
  | "comment_deleted"
  | "member_added"
  | "member_removed";

export interface CreateActivityLogInput {
  project_id: number;
  task_id?: number | null;
  user_id?: number | null;
  action_type: ActivityActionType;
  details?: Record<string, unknown> | null;
}

export interface ActivityLog {
  id: number;
  project_id: number;
  task_id: number | null;
  user_id: number | null;
  action_type: ActivityActionType;
  details: Record<string, unknown> | null;
  actor_name: string | null;
  created_at: Date;
}
