import { useState, type DragEvent, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  GripVertical,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { formatDueDateLabel, getDueStatus } from '../lib/dates';
import type { TodoItem } from '../types';

interface TodoItemRowProps {
  item: TodoItem;
  canMoveUp: boolean;
  canMoveDown: boolean;
  isDragging: boolean;
  isDragOver: boolean;
  onToggleDone: (item: TodoItem) => Promise<void>;
  onUpdateItem: (
    itemId: string,
    updates: { text: string; dueDate: string | null }
  ) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
  onMoveByOffset: (itemId: string, offset: -1 | 1) => void;
  onDragStart: (itemId: string, e: DragEvent<HTMLLIElement>) => void;
  onDragOver: (itemId: string, e: DragEvent<HTMLLIElement>) => void;
  onDrop: (itemId: string, e: DragEvent<HTMLLIElement>) => void;
  onDragEnd: () => void;
}

export function TodoItemRow({
  item,
  canMoveUp,
  canMoveDown,
  isDragging,
  isDragOver,
  onToggleDone,
  onUpdateItem,
  onDeleteItem,
  onMoveByOffset,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: TodoItemRowProps) {
  const [editing, setEditing] = useState(false);
  const [editText, setEditText] = useState(item.text);
  const [editDueDate, setEditDueDate] = useState(item.dueDate ?? '');
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const dueStatus = getDueStatus(item.dueDate, item.isDone);
  const dueLabel = formatDueDateLabel(item.dueDate, item.isDone);

  const startEdit = () => {
    setEditText(item.text);
    setEditDueDate(item.dueDate ?? '');
    setEditError(null);
    setEditing(true);
  };

  const cancelEdit = () => {
    setEditing(false);
    setEditError(null);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = editText.trim();
    if (!trimmed) {
      setEditError('Task description cannot be empty.');
      return;
    }
    setSaving(true);
    setEditError(null);
    try {
      await onUpdateItem(item.id, {
        text: trimmed,
        dueDate: editDueDate ? editDueDate : null,
      });
      setEditing(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to update task.');
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <li className="rounded-xl border border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-900 p-3 shadow-xs">
        <form onSubmit={handleSave} className="space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              autoFocus
              value={editText}
              onChange={(e) => {
                setEditText(e.target.value);
                if (editError) setEditError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') cancelEdit();
              }}
              aria-label="Edit task description"
              maxLength={500}
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={editDueDate}
                onChange={(e) => setEditDueDate(e.target.value)}
                aria-label="Edit due date"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-indigo-500 focus:outline-none"
              />
              {editDueDate && (
                <button
                  type="button"
                  onClick={() => setEditDueDate('')}
                  aria-label="Clear due date"
                  className="rounded-lg p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          {editError && (
            <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
              {editError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={cancelEdit}
              disabled={saving}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li
      draggable
      onDragStart={(e) => onDragStart(item.id, e)}
      onDragOver={(e) => onDragOver(item.id, e)}
      onDrop={(e) => onDrop(item.id, e)}
      onDragEnd={onDragEnd}
      className={`group flex items-start sm:items-center gap-2.5 rounded-xl border px-3 py-3 transition-all ${
        isDragOver
          ? 'border-indigo-500 ring-2 ring-indigo-500/20'
          : item.isDone
            ? 'border-slate-200/70 dark:border-slate-800/70 bg-slate-50/70 dark:bg-slate-900/40'
            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 shadow-2xs'
      } ${isDragging ? 'opacity-40' : ''}`}
    >
      {/* Drag Handle */}
      <span
        className="mt-1 sm:mt-0 cursor-grab active:cursor-grabbing text-slate-300 hover:text-slate-500 dark:text-slate-600 dark:hover:text-slate-400"
        title="Drag to reorder"
        aria-hidden="true"
      >
        <GripVertical className="h-4 w-4" />
      </span>

      {/* Accessible Checkbox */}
      <button
        type="button"
        role="checkbox"
        aria-checked={item.isDone}
        aria-label={item.isDone ? `Mark "${item.text}" as not done` : `Mark "${item.text}" as done`}
        onClick={() => void onToggleDone(item)}
        className={`mt-0.5 sm:mt-0 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
          item.isDone
            ? 'border-emerald-500 bg-emerald-500 text-white'
            : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 hover:border-indigo-500'
        }`}
      >
        {item.isDone && <Check className="h-3.5 w-3.5 stroke-[3]" aria-hidden="true" />}
      </button>

      {/* Text + Due Date */}
      <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
        <span
          onDoubleClick={startEdit}
          className={`text-sm leading-snug break-words select-text ${
            item.isDone
              ? 'line-through text-slate-400 dark:text-slate-500'
              : 'text-slate-800 dark:text-slate-100'
          }`}
        >
          {item.text}
        </span>

        {dueLabel && (
          <span
            className={`inline-flex w-fit shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${
              dueStatus === 'overdue'
                ? 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900/60'
                : dueStatus === 'today'
                  ? 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/60'
                  : item.isDone
                    ? 'bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }`}
          >
            <Calendar className="h-3 w-3" aria-hidden="true" />
            {dueLabel}
          </span>
        )}
      </div>

      {/* Action Buttons (visible on mobile, hover/focus-within on desktop) */}
      <div className="flex items-center gap-0.5 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity shrink-0">
        {canMoveUp && (
          <button
            type="button"
            onClick={() => onMoveByOffset(item.id, -1)}
            aria-label={`Move "${item.text}" up`}
            className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        {canMoveDown && (
          <button
            type="button"
            onClick={() => onMoveByOffset(item.id, 1)}
            aria-label={`Move "${item.text}" down`}
            className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={startEdit}
          aria-label={`Edit "${item.text}"`}
          className="rounded-lg p-1.5 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => void onDeleteItem(item.id)}
          aria-label={`Delete "${item.text}"`}
          className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}
