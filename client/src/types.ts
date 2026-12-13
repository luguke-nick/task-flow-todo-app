export interface User {
  id: string;
  email: string;
  displayName: string;
}

export interface TodoList {
  id: string;
  name: string;
  position: number;
  openCount: number;
  totalCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface TodoItem {
  id: string;
  listId: string;
  text: string;
  isDone: boolean;
  dueDate: string | null;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export type ItemFilter = 'all' | 'open' | 'done';
