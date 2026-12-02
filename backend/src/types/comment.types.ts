export interface CreateCommentInput {
  content: string;
}

export interface UpdateCommentInput {
  content: string;
}

export interface TaskComment {
  id: number;
  task_id: number;
  user_id: number;
  author_name: string;
  content: string;
  created_at: Date;
  updated_at: Date;
}
