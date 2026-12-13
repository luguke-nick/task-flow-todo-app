import { useState, type DragEvent, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  ListPlus,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { ItemFilter, TodoItem, TodoList } from '../types';
import { TodoItemRow } from './TodoItemRow';

interface ListWorkspaceProps {
  listsCount: number;
  activeList: TodoList | null;
  items: TodoItem[];
  loadingItems: boolean;
  filter: ItemFilter;
  onChangeFilter: (filter: ItemFilter) => void;
  onCreateList: (name: string) => Promise<void>;
  onRenameList: (listId: string, name: string) => Promise<void>;
  onRequestDeleteList: (list: TodoList) => void;
  onCreateItem: (text: string, dueDate: string | null) => Promise<void>;
  onToggleItem: (item: TodoItem) => Promise<void>;
  onUpdateItem: (
    itemId: string,
    updates: { text: string; dueDate: string | null }
  ) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
  onReorderItems: (itemIds: string[]) => Promise<void>;
  onClearCompleted: () => Promise<void>;
}

export function ListWorkspace({
  listsCount,
  activeList,
  items,
  loadingItems,
  filter,
  onChangeFilter,
  onCreateList,
  onRenameList,
  onRequestDeleteList,
  onCreateItem,
  onToggleItem,
  onUpdateItem,
  onDeleteItem,
  onReorderItems,
  onClearCompleted,
}: ListWorkspaceProps) {
  const [firstListName, setFirstListName] = useState('');
  const [firstListError, setFirstListError] = useState<string | null>(null);
  const [creatingFirstList, setCreatingFirstList] = useState(false);

  const [newItemText, setNewItemText] = useState('');
  const [newItemDueDate, setNewItemDueDate] = useState('');
  const [addingItem, setAddingItem] = useState(false);
  const [addItemError, setAddItemError] = useState<string | null>(null);

  const [editingHeaderName, setEditingHeaderName] = useState(false);
  const [headerNameInput, setHeaderNameInput] = useState('');

  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const handleFirstListSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = firstListName.trim();
    if (!trimmed) {
      setFirstListError('Please enter a name for your list.');
      return;
    }
    setFirstListError(null);
    setCreatingFirstList(true);
    try {
      await onCreateList(trimmed);
      setFirstListName('');
    } catch (err) {
      setFirstListError(err instanceof Error ? err.message : 'Failed to create list.');
    } finally {
      setCreatingFirstList(false);
    }
  };

  if (listsCount === 0 || !activeList) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
            <ListPlus className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900 dark:text-white">
            Create your first list
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            Organize your tasks into lists—for work, errands, or anything you are planning.
          </p>

          <form onSubmit={handleFirstListSubmit} className="mt-6 space-y-3 text-left">
            <label htmlFor="first-list-input" className="sr-only">
              List name
            </label>
            <input
              id="first-list-input"
              type="text"
              value={firstListName}
              onChange={(e) => {
                setFirstListName(e.target.value);
                if (firstListError) setFirstListError(null);
              }}
              placeholder="e.g. Today's Focus, Groceries, Launch Checklist"
              maxLength={100}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            {firstListError && (
              <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                {firstListError}
              </p>
            )}
            <button
              type="submit"
              disabled={creatingFirstList}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors disabled:opacity-50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {creatingFirstList ? 'Creating list...' : 'Create list'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const openItems = items.filter((item) => !item.isDone);
  const doneItems = items.filter((item) => item.isDone);

  const visibleItems =
    filter === 'open' ? openItems : filter === 'done' ? doneItems : [...openItems, ...doneItems];

  const handleAddItem = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newItemText.trim();
    if (!trimmed) {
      setAddItemError('Please enter a task description.');
      return;
    }
    setAddItemError(null);
    setAddingItem(true);
    try {
      await onCreateItem(trimmed, newItemDueDate || null);
      setNewItemText('');
      setNewItemDueDate('');
    } catch (err) {
      setAddItemError(err instanceof Error ? err.message : 'Failed to add task.');
    } finally {
      setAddingItem(false);
    }
  };

  const startHeaderRename = () => {
    setHeaderNameInput(activeList.name);
    setEditingHeaderName(true);
  };

  const submitHeaderRename = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = headerNameInput.trim();
    if (!trimmed) {
      setEditingHeaderName(false);
      return;
    }
    await onRenameList(activeList.id, trimmed);
    setEditingHeaderName(false);
  };

  const reorderPair = (sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    const ordered = [...openItems, ...doneItems];
    const fromIndex = ordered.findIndex((i) => i.id === sourceId);
    const toIndex = ordered.findIndex((i) => i.id === targetId);
    if (fromIndex === -1 || toIndex === -1) return;

    const updated = [...ordered];
    const [moved] = updated.splice(fromIndex, 1);
    updated.splice(toIndex, 0, moved);
    void onReorderItems(updated.map((i) => i.id));
  };

  const handleMoveByOffset = (itemId: string, offset: -1 | 1) => {
    const idx = visibleItems.findIndex((i) => i.id === itemId);
    if (idx === -1) return;
    const target = visibleItems[idx + offset];
    if (!target) return;
    reorderPair(itemId, target.id);
  };

  const handleDragStart = (itemId: string, e: DragEvent<HTMLLIElement>) => {
    setDraggedId(itemId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', itemId);
  };

  const handleDragOver = (itemId: string, e: DragEvent<HTMLLIElement>) => {
    e.preventDefault();
    if (dragOverId !== itemId) {
      setDragOverId(itemId);
    }
  };

  const handleDrop = (targetId: string, e: DragEvent<HTMLLIElement>) => {
    e.preventDefault();
    const sourceId = draggedId || e.dataTransfer.getData('text/plain');
    setDraggedId(null);
    setDragOverId(null);
    if (sourceId && sourceId !== targetId) {
      reorderPair(sourceId, targetId);
    }
  };

  const handleDragEnd = () => {
    setDraggedId(null);
    setDragOverId(null);
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 sm:px-8 py-6 sm:py-10">
      {/* List Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0 flex-1">
          {editingHeaderName ? (
            <form onSubmit={submitHeaderRename} className="flex items-center gap-2">
              <input
                type="text"
                autoFocus
                value={headerNameInput}
                onChange={(e) => setHeaderNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setEditingHeaderName(false);
                }}
                aria-label="Edit list name"
                maxLength={100}
                className="min-w-0 flex-1 rounded-xl border border-indigo-400 bg-white dark:bg-slate-900 px-3 py-1.5 text-xl font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              <button
                type="submit"
                aria-label="Save list name"
                className="rounded-xl bg-indigo-600 p-2 text-white hover:bg-indigo-700"
              >
                <Check className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setEditingHeaderName(false)}
                aria-label="Cancel list rename"
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-2">
              <h1
                onDoubleClick={startHeaderRename}
                className="truncate text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white"
              >
                {activeList.name}
              </h1>
              <button
                type="button"
                onClick={startHeaderRename}
                aria-label="Rename current list"
                className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {openItems.length} open
            </span>
            {' · '}
            <span>{doneItems.length} completed</span>
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center">
          <button
            type="button"
            onClick={() => onRequestDeleteList(activeList)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-rose-300 dark:hover:border-rose-800 hover:text-rose-600 dark:hover:text-rose-400 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete list
          </button>
        </div>
      </div>

      {/* Add Task Form */}
      <form onSubmit={handleAddItem} className="mt-6">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="flex-1">
            <label htmlFor="new-item-text" className="sr-only">
              Add a task
            </label>
            <input
              id="new-item-text"
              type="text"
              value={newItemText}
              onChange={(e) => {
                setNewItemText(e.target.value);
                if (addItemError) setAddItemError(null);
              }}
              placeholder={`Add a task to ${activeList.name}...`}
              maxLength={500}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 shadow-2xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="new-item-due" className="sr-only">
              Due date (optional)
            </label>
            <input
              id="new-item-due"
              type="date"
              value={newItemDueDate}
              onChange={(e) => setNewItemDueDate(e.target.value)}
              title="Optional due date"
              className="flex-1 sm:flex-initial rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2.5 text-sm text-slate-700 dark:text-slate-200 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <button
              type="submit"
              disabled={addingItem}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors disabled:opacity-50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add
            </button>
          </div>
        </div>
        {addItemError && (
          <p role="alert" className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">
            {addItemError}
          </p>
        )}
      </form>

      {/* Filter Tabs + Clear Completed */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200/70 dark:border-slate-800"
          role="tablist"
          aria-label="Filter items"
        >
          {(
            [
              { id: 'all', label: 'All', count: items.length },
              { id: 'open', label: 'Open', count: openItems.length },
              { id: 'done', label: 'Done', count: doneItems.length },
            ] as const
          ).map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeFilter(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
                <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {doneItems.length > 0 && (
          <button
            type="button"
            onClick={() => void onClearCompleted()}
            className="text-xs font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 transition-colors"
          >
            Clear completed ({doneItems.length})
          </button>
        )}
      </div>

      {/* Items List */}
      <div className="mt-4">
        {loadingItems ? (
          <div className="space-y-2.5" aria-busy="true" aria-label="Loading tasks">
            {[0, 1, 2].map((idx) => (
              <div
                key={idx}
                className="h-12 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/60"
              />
            ))}
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 py-12 px-6 text-center">
            {items.length === 0 ? (
              <>
                <Sparkles
                  className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600"
                  aria-hidden="true"
                />
                <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
                  This list is empty
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Add your first task above to get started.
                </p>
              </>
            ) : (
              <>
                <CheckCircle2
                  className="mx-auto h-7 w-7 text-emerald-500/70"
                  aria-hidden="true"
                />
                <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
                  {filter === 'open' ? 'All caught up! No open tasks.' : 'No completed tasks yet.'}
                </p>
              </>
            )}
          </div>
        ) : (
          <ul className="space-y-2" aria-label={`Tasks in ${activeList.name}`}>
            {visibleItems.map((item, idx) => (
              <TodoItemRow
                key={item.id}
                item={item}
                canMoveUp={idx > 0}
                canMoveDown={idx < visibleItems.length - 1}
                isDragging={draggedId === item.id}
                isDragOver={dragOverId === item.id && draggedId !== item.id}
                onToggleDone={onToggleItem}
                onUpdateItem={onUpdateItem}
                onDeleteItem={onDeleteItem}
                onMoveByOffset={handleMoveByOffset}
                onDragStart={handleDragStart}
                onDragOver={handleDragOver}
                onDrop={handleDrop}
                onDragEnd={handleDragEnd}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
