export type DueStatus = 'overdue' | 'today' | 'upcoming' | 'none';

export function getTodayLocalIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDueStatus(dueDate: string | null, isDone: boolean): DueStatus {
  if (!dueDate) return 'none';
  if (isDone) return 'upcoming';
  const today = getTodayLocalIso();
  if (dueDate < today) return 'overdue';
  if (dueDate === today) return 'today';
  return 'upcoming';
}

export function formatDueDateLabel(dueDate: string | null, isDone: boolean): string | null {
  if (!dueDate) return null;
  const today = getTodayLocalIso();
  if (dueDate === today) return 'Today';

  const [y, m, d] = dueDate.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (
    dateObj.getFullYear() === tomorrow.getFullYear() &&
    dateObj.getMonth() === tomorrow.getMonth() &&
    dateObj.getDate() === tomorrow.getDate()
  ) {
    return 'Tomorrow';
  }

  const formatted = dateObj.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: dateObj.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });

  if (!isDone && dueDate < today) {
    return `Overdue · ${formatted}`;
  }
  return formatted;
}
