import type { TodoItem, TodoList, User } from '../types';

export class ApiError extends Error {
  public readonly status: number;
  public readonly fieldErrors: Record<string, string>;

  constructor(message: string, status: number, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  });

  const isJson = response.headers.get('content-type')?.includes('application/json');
  const payload = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    const message =
      payload && typeof payload.error === 'string'
        ? payload.error
        : `Request failed (${response.status})`;
    const fieldErrors =
      payload && typeof payload.fieldErrors === 'object' && payload.fieldErrors !== null
        ? (payload.fieldErrors as Record<string, string>)
        : {};
    throw new ApiError(message, response.status, fieldErrors);
  }

  return payload as T;
}

export const api = {
  auth: {
    me: () => request<{ user: User }>('/api/auth/me'),
    login: (body: { email: string; password: string }) =>
      request<{ user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    signup: (body: { email: string; password: string; displayName?: string }) =>
      request<{ user: User }>('/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    forgotPassword: (email: string) =>
      request<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    resetPassword: (body: { token: string; newPassword: string }) =>
      request<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    logout: () =>
      request<{ ok: boolean }>('/api/auth/logout', {
        method: 'POST',
      }),
  },
  lists: {
    getAll: () => request<{ lists: TodoList[] }>('/api/lists'),
    create: (name: string) =>
      request<{ list: TodoList }>('/api/lists', {
        method: 'POST',
        body: JSON.stringify({ name }),
      }),
    rename: (id: string, name: string) =>
      request<{ list: TodoList }>(`/api/lists/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ name }),
      }),
    remove: (id: string) =>
      request<{ ok: boolean }>(`/api/lists/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
  },
  items: {
    getForList: (listId: string) =>
      request<{ items: TodoItem[] }>(`/api/lists/${encodeURIComponent(listId)}/items`),
    create: (listId: string, body: { text: string; dueDate?: string | null }) =>
      request<{ item: TodoItem }>(`/api/lists/${encodeURIComponent(listId)}/items`, {
        method: 'POST',
        body: JSON.stringify(body),
      }),
    update: (
      id: string,
      body: { text?: string; isDone?: boolean; dueDate?: string | null }
    ) =>
      request<{ item: TodoItem }>(`/api/items/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      }),
    remove: (id: string) =>
      request<{ ok: boolean }>(`/api/items/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    reorder: (listId: string, itemIds: string[]) =>
      request<{ items: TodoItem[] }>(
        `/api/lists/${encodeURIComponent(listId)}/items/reorder`,
        {
          method: 'POST',
          body: JSON.stringify({ itemIds }),
        }
      ),
    clearCompleted: (listId: string) =>
      request<{ deletedCount: number }>(
        `/api/lists/${encodeURIComponent(listId)}/items/clear-completed`,
        {
          method: 'POST',
        }
      ),
  },
};
