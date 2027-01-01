export type TimesheetStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface Timesheet {
  id: string;
  weekStart: string;
  hours: number[]; // Monday to Sunday
  totalHours: string;
  notes: string | null;
  reportName: string;
  timesheetName: string | null;
  status: TimesheetStatus;
  submittedAt: string;
  reviewedAt: string | null;
  reviewComment: string | null;
}

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const STATUS: Record<TimesheetStatus, { variant: 'warning' | 'success' | 'danger'; label: string }> = {
  PENDING: { variant: 'warning', label: 'Pending' },
  APPROVED: { variant: 'success', label: 'Approved' },
  REJECTED: { variant: 'danger', label: 'Rejected' },
};

const DAY_MS = 24 * 60 * 60 * 1000;

const formatDay = (date: Date) =>
  date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** "27 Oct 2025 – 2 Nov 2025" */
export function formatWeek(weekStart: string): string {
  const start = new Date(weekStart);
  return `${formatDay(start)} – ${formatDay(new Date(start.getTime() + 6 * DAY_MS))}`;
}

/** Mondays (YYYY-MM-DD) of this week and the weeks before it, newest first. */
export function recentWeeks(count: number): string[] {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const monday = today - ((now.getDay() + 6) % 7) * DAY_MS;
  return Array.from({ length: count }, (_, i) => new Date(monday - i * 7 * DAY_MS).toISOString().slice(0, 10));
}
