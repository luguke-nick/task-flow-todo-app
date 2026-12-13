import { useState, type FormEvent } from 'react';
import {
  Check,
  CheckSquare,
  ListTodo,
  LogOut,
  Moon,
  Pencil,
  Plus,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { TodoList, User } from '../types';

interface SidebarProps {
  user: User;
  lists: TodoList[];
  selectedListId: string | null;
  theme: 'light' | 'dark';
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onToggleTheme: () => void;
  onSelectList: (listId: string) => void;
  onCreateList: (name: string) => Promise<void>;
  onRenameList: (listId: string, name: string) => Promise<void>;
  onRequestDeleteList: (list: TodoList) => void;
  onLogout: () => Promise<void>;
}

export function Sidebar({
  user,
  lists,
  selectedListId,
  theme,
  mobileOpen,
  onCloseMobile,
  onToggleTheme,
  onSelectList,
  onCreateList,
  onRenameList,
  onRequestDeleteList,
  onLogout,
}: SidebarProps) {
  const [newListName, setNewListName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [renameSaving, setRenameSaving] = useState(false);

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newListName.trim();
    if (!trimmed) {
      setCreateError('Please enter a list name.');
      return;
    }
    setCreateError(null);
    setCreating(true);
    try {
      await onCreateList(trimmed);
      setNewListName('');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create list.');
    } finally {
      setCreating(false);
    }
  };

  const startRename = (list: TodoList) => {
    setEditingListId(list.id);
    setEditingName(list.name);
  };

  const cancelRename = () => {
    setEditingListId(null);
    setEditingName('');
  };

  const submitRename = async (listId: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) {
      cancelRename();
      return;
    }
    setRenameSaving(true);
    try {
      await onRenameList(listId, trimmed);
      setEditingListId(null);
    } finally {
      setRenameSaving(false);
    }
  };

  const initials = (user.displayName || user.email)
    .split(/[\s@]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const content = (
    <div className="flex h-full flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      {/* Brand Bar */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-slate-100 dark:border-slate-800/80">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
            <CheckSquare className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
            TaskFlow
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            className="rounded-lg p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="md:hidden rounded-lg p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Lists Section */}
      <div className="flex-1 overflow-y-auto px-3 py-4">
        <div className="flex items-center justify-between px-2 mb-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            My Lists
          </h2>
          <span className="text-xs text-slate-400 dark:text-slate-500">{lists.length}</span>
        </div>

        <nav aria-label="Task lists" className="space-y-1">
          {lists.map((list) => {
            const isSelected = list.id === selectedListId;
            const isEditing = editingListId === list.id;

            if (isEditing) {
              return (
                <form
                  key={list.id}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitRename(list.id);
                  }}
                  className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-800 px-2 py-1.5"
                >
                  <input
                    type="text"
                    autoFocus
                    value={editingName}
                    onChange={(e) => setEditingName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') cancelRename();
                    }}
                    aria-label="Rename list"
                    className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 dark:text-white focus:outline-none px-1"
                  />
                  <button
                    type="submit"
                    disabled={renameSaving}
                    aria-label="Save list name"
                    className="rounded-lg p-1 text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={cancelRename}
                    aria-label="Cancel rename"
                    className="rounded-lg p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </form>
              );
            }

            return (
              <div
                key={list.id}
                className={`group flex items-center gap-1 rounded-xl px-2.5 py-2 text-sm transition-colors ${
                  isSelected
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-200 font-medium'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectList(list.id);
                    onCloseMobile();
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <ListTodo
                    className={`h-4 w-4 shrink-0 ${
                      isSelected
                        ? 'text-indigo-600 dark:text-indigo-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{list.name}</span>
                </button>

                <span
                  aria-label={`${list.openCount} open items`}
                  className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                    isSelected
                      ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/70 dark:text-indigo-200'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {list.openCount}
                </span>

                <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                  <button
                    type="button"
                    onClick={() => startRename(list)}
                    aria-label={`Rename ${list.name}`}
                    className="rounded-lg p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white/70 dark:hover:bg-slate-700/60"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestDeleteList(list)}
                    aria-label={`Delete ${list.name}`}
                    className="rounded-lg p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-white/70 dark:hover:bg-slate-700/60"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </nav>

        {/* New List Inline Form */}
        <form onSubmit={handleCreateSubmit} className="mt-4 px-1">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={newListName}
              onChange={(e) => {
                setNewListName(e.target.value);
                if (createError) setCreateError(null);
              }}
              placeholder="New list name..."
              aria-label="New list name"
              maxLength={100}
              className="min-w-0 flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <button
              type="submit"
              disabled={creating}
              aria-label="Create list"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs transition-colors disabled:opacity-50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          {createError && (
            <p role="alert" className="mt-1.5 text-xs text-rose-600 dark:text-rose-400 px-1">
              {createError}
            </p>
          )}
        </form>
      </div>

      {/* User Account Footer */}
      <div className="border-t border-slate-100 dark:border-slate-800 p-3">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 px-3 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 dark:bg-indigo-900/70 text-xs font-bold text-indigo-700 dark:text-indigo-200">
              {initials || 'U'}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                {user.displayName}
              </p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {user.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            aria-label="Log out"
            title="Log out"
            className="shrink-0 rounded-lg p-1.5 text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-white dark:hover:bg-slate-800 transition-colors"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop fixed sidebar */}
      <aside className="hidden md:block w-72 shrink-0 h-screen sticky top-0">
        {content}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
