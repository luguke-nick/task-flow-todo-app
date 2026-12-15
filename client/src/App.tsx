import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckSquare, Menu, X } from 'lucide-react';
import { AuthPage } from './components/AuthPage';
import { ConfirmModal } from './components/ConfirmModal';
import { ListWorkspace } from './components/ListWorkspace';
import { ForgotPasswordPage, ResetPasswordPage } from './components/PasswordResetPage';
import { Sidebar } from './components/Sidebar';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { ApiError, api } from './lib/api';
import type { ItemFilter, TodoItem, TodoList } from './types';

function AuthenticatedApp() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [lists, setLists] = useState<TodoList[]>([]);
  const [loadingLists, setLoadingLists] = useState(true);
  const [selectedListId, setSelectedListId] = useState<string | null>(null);

  const [items, setItems] = useState<TodoItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [filter, setFilter] = useState<ItemFilter>('all');

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [listToDelete, setListToDelete] = useState<TodoList | null>(null);
  const [deletingList, setDeletingList] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const handleApiError = useCallback(
    async (err: unknown, fallbackMessage: string) => {
      if (err instanceof ApiError && err.status === 401) {
        await logout();
        return;
      }
      setBannerError(err instanceof Error ? err.message : fallbackMessage);
    },
    [logout]
  );

  // Load user's lists on mount
  useEffect(() => {
    let active = true;
    setLoadingLists(true);
    api.lists
      .getAll()
      .then((res) => {
        if (!active) return;
        setLists(res.lists);
        setSelectedListId((prev) => {
          if (prev && res.lists.some((l) => l.id === prev)) return prev;
          return res.lists[0]?.id ?? null;
        });
      })
      .catch((err) => {
        if (active) void handleApiError(err, 'Failed to load your lists.');
      })
      .finally(() => {
        if (active) setLoadingLists(false);
      });

    return () => {
      active = false;
    };
  }, [handleApiError]);

  // Load items when selectedListId changes
  useEffect(() => {
    if (!selectedListId) {
      setItems([]);
      return;
    }

    let active = true;
    setLoadingItems(true);
    api.items
      .getForList(selectedListId)
      .then((res) => {
        if (active) setItems(res.items);
      })
      .catch((err) => {
        if (active) void handleApiError(err, 'Failed to load tasks.');
      })
      .finally(() => {
        if (active) setLoadingItems(false);
      });

    return () => {
      active = false;
    };
  }, [selectedListId, handleApiError]);

  const activeList = useMemo(
    () => lists.find((l) => l.id === selectedListId) ?? null,
    [lists, selectedListId]
  );

  const syncListCounts = useCallback((listId: string, nextItems: TodoItem[]) => {
    const openCount = nextItems.filter((i) => !i.isDone).length;
    const totalCount = nextItems.length;
    setLists((prev) =>
      prev.map((l) => (l.id === listId ? { ...l, openCount, totalCount } : l))
    );
  }, []);

  const handleCreateList = async (name: string) => {
    const res = await api.lists.create(name);
    setLists((prev) => [...prev, res.list]);
    setSelectedListId(res.list.id);
    setFilter('all');
  };

  const handleRenameList = async (listId: string, name: string) => {
    try {
      const res = await api.lists.rename(listId, name);
      setLists((prev) => prev.map((l) => (l.id === listId ? res.list : l)));
    } catch (err) {
      await handleApiError(err, 'Failed to rename list.');
      throw err;
    }
  };

  const handleConfirmDeleteList = async () => {
    if (!listToDelete) return;
    setDeletingList(true);
    try {
      await api.lists.remove(listToDelete.id);
      const remaining = lists.filter((l) => l.id !== listToDelete.id);
      setLists(remaining);
      if (selectedListId === listToDelete.id) {
        setSelectedListId(remaining[0]?.id ?? null);
      }
      setListToDelete(null);
    } catch (err) {
      await handleApiError(err, 'Failed to delete list.');
    } finally {
      setDeletingList(false);
    }
  };

  const handleCreateItem = async (text: string, dueDate: string | null) => {
    if (!selectedListId) return;
    const res = await api.items.create(selectedListId, { text, dueDate });
    const nextItems = [...items, res.item];
    setItems(nextItems);
    syncListCounts(selectedListId, nextItems);
  };

  const handleToggleItem = async (item: TodoItem) => {
    try {
      const res = await api.items.update(item.id, { isDone: !item.isDone });
      const nextItems = items.map((i) => (i.id === item.id ? res.item : i));
      setItems(nextItems);
      syncListCounts(item.listId, nextItems);
    } catch (err) {
      await handleApiError(err, 'Failed to update task.');
    }
  };

  const handleUpdateItem = async (
    itemId: string,
    updates: { text: string; dueDate: string | null }
  ) => {
    const res = await api.items.update(itemId, updates);
    const nextItems = items.map((i) => (i.id === itemId ? res.item : i));
    setItems(nextItems);
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!selectedListId) return;
    try {
      await api.items.remove(itemId);
      const nextItems = items.filter((i) => i.id !== itemId);
      setItems(nextItems);
      syncListCounts(selectedListId, nextItems);
    } catch (err) {
      await handleApiError(err, 'Failed to delete task.');
    }
  };

  const handleReorderItems = async (itemIds: string[]) => {
    if (!selectedListId) return;
    const positionMap = new Map(itemIds.map((id, index) => [id, index]));
    const optimistic = [...items].sort(
      (a, b) => (positionMap.get(a.id) ?? 0) - (positionMap.get(b.id) ?? 0)
    );
    setItems(optimistic);

    try {
      const res = await api.items.reorder(selectedListId, itemIds);
      setItems(res.items);
    } catch (err) {
      await handleApiError(err, 'Failed to save item order.');
    }
  };

  const handleClearCompleted = async () => {
    if (!selectedListId) return;
    try {
      await api.items.clearCompleted(selectedListId);
      const nextItems = items.filter((i) => !i.isDone);
      setItems(nextItems);
      syncListCounts(selectedListId, nextItems);
    } catch (err) {
      await handleApiError(err, 'Failed to clear completed items.');
    }
  };

  if (!user) return null;

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50 dark:bg-slate-950">
      {/* Mobile Header */}
      <header className="md:hidden sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm px-4 py-3">
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Open lists menu"
          className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="flex items-center gap-2 min-w-0">
          <CheckSquare className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
          <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">
            {activeList ? activeList.name : 'TaskFlow'}
          </span>
        </div>

        <span className="w-8 text-right text-xs font-semibold text-slate-500 dark:text-slate-400">
          {activeList ? `${activeList.openCount}` : ''}
        </span>
      </header>

      <Sidebar
        user={user}
        lists={lists}
        selectedListId={selectedListId}
        theme={theme}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onToggleTheme={toggleTheme}
        onSelectList={(id) => {
          setSelectedListId(id);
          setFilter('all');
        }}
        onCreateList={handleCreateList}
        onRenameList={handleRenameList}
        onRequestDeleteList={(list) => setListToDelete(list)}
        onLogout={logout}
      />

      <main className="flex-1 flex flex-col min-w-0">
        {bannerError && (
          <div
            role="alert"
            className="mx-4 sm:mx-8 mt-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-300"
          >
            <span>{bannerError}</span>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              aria-label="Dismiss error"
              className="rounded-lg p-1 hover:bg-rose-100 dark:hover:bg-rose-900/50"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {loadingLists ? (
          <div className="mx-auto w-full max-w-3xl px-4 sm:px-8 py-10 space-y-4">
            <div className="h-9 w-56 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
            <div className="h-12 w-full animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
            <div className="h-12 w-full animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/70" />
          </div>
        ) : (
          <ListWorkspace
            listsCount={lists.length}
            activeList={activeList}
            items={items}
            loadingItems={loadingItems}
            filter={filter}
            onChangeFilter={setFilter}
            onCreateList={handleCreateList}
            onRenameList={handleRenameList}
            onRequestDeleteList={(list) => setListToDelete(list)}
            onCreateItem={handleCreateItem}
            onToggleItem={handleToggleItem}
            onUpdateItem={handleUpdateItem}
            onDeleteItem={handleDeleteItem}
            onReorderItems={handleReorderItems}
            onClearCompleted={handleClearCompleted}
          />
        )}
      </main>

      <ConfirmModal
        open={Boolean(listToDelete)}
        title={`Delete "${listToDelete?.name ?? ''}"?`}
        description="This will permanently delete this list and all tasks inside it. This action cannot be undone."
        confirmLabel="Delete list"
        loading={deletingList}
        onConfirm={() => void handleConfirmDeleteList()}
        onCancel={() => setListToDelete(null)}
      />
    </div>
  );
}

function AppGate() {
  const { user, loading } = useAuth();
  const [pathname, setPathname] = useState(() => window.location.pathname);

  useEffect(() => {
    const updatePathname = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', updatePathname);
    return () => window.removeEventListener('popstate', updatePathname);
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-3 border-indigo-600 border-t-transparent" />
          <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
            Loading your workspace...
          </p>
        </div>
      </div>
    );
  }

  if (pathname === '/forgot-password') return <ForgotPasswordPage />;
  if (pathname === '/reset-password') return <ResetPasswordPage />;
  return user ? <AuthenticatedApp /> : <AuthPage />;
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppGate />
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
