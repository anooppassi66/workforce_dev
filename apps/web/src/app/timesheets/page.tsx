'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Eye, X } from 'lucide-react';
import { useSession } from '../../lib/auth-client';
import { apiFetch } from '../../lib/api';
import { DAYS, STATUS, Timesheet, TimesheetStatus, formatWeek } from '../../lib/timesheets';
import { DashboardLayout } from '../../components/dashboard-layout';
import { TimesheetFiles } from '../../components/timesheet-files';
import { Badge, Button, Card, Modal, PageHeader, PageSkeleton, Pagination } from '../../components/ui';

interface EmployeeTimesheet extends Timesheet {
  employee: { firstName: string; lastName: string; employeeCode: string };
}

interface ListResponse {
  data: EmployeeTimesheet[];
  meta: { total: number; page: number; totalPages: number };
}

const FILTERS: { value: TimesheetStatus | ''; label: string }[] = [
  { value: 'PENDING', label: 'Pending Review' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: '', label: 'All' },
];

export default function TimesheetsPage() {
  const { data: session } = useSession();
  const token = session?.session?.token;
  const [filter, setFilter] = useState<TimesheetStatus | ''>('PENDING');
  const [page, setPage] = useState(1);
  const [list, setList] = useState<ListResponse | null>(null);
  const [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState<EmployeeTimesheet | null>(null);
  const [comment, setComment] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [saving, setSaving] = useState<'APPROVED' | 'REJECTED' | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    const params = new URLSearchParams({ page: String(page), ...(filter && { status: filter }) });
    try {
      const result = await apiFetch<ListResponse>(`/timesheets?${params}`, { token });
      // Reviewing the last item on the last page leaves that page empty
      if (result.data.length === 0 && page > 1) { setPage(page - 1); return; }
      setList(result);
      setLoadError('');
    } catch (e: any) {
      setLoadError(e.message || 'Could not load timesheets.');
    }
  }, [token, filter, page]);

  useEffect(() => { load(); }, [load]);

  const open = (timesheet: EmployeeTimesheet) => {
    setComment('');
    setReviewError('');
    setSelected(timesheet);
  };

  const review = async (status: 'APPROVED' | 'REJECTED') => {
    if (!selected || !token) return;
    if (status === 'REJECTED' && !comment.trim()) {
      setReviewError('Please say what needs to be corrected.');
      return;
    }
    setSaving(status);
    setReviewError('');
    try {
      await apiFetch(`/timesheets/${selected.id}/review`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ status, comment: comment.trim() || undefined }),
      });
      setSelected(null);
      await load();
    } catch (e: any) {
      setReviewError(e.message || 'Could not save. Please try again.');
    } finally {
      setSaving(null);
    }
  };

  return (
    <DashboardLayout>
      <div className="p-4 md:p-6 max-w-[1400px] mx-auto space-y-6">
        <PageHeader title="Timesheets" breadcrumbs={[{ label: 'Timesheets' }]} />

        <div className="flex gap-1 border-b border-surface-200 overflow-x-auto">
          {FILTERS.map((f) => (
            <button
              key={f.label}
              onClick={() => { if (f.value !== filter) { setFilter(f.value); setPage(1); setList(null); } }}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                filter === f.value
                  ? 'border-brand-600 text-brand-600'
                  : 'border-transparent text-content-tertiary hover:text-content-secondary'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {loadError && (
          <div role="alert" className="px-4 py-3 rounded-lg text-sm font-medium bg-danger-light text-danger-dark">{loadError}</div>
        )}

        {!list ? (!loadError && <PageSkeleton />) : (
          <div>
            <Card padding="none" className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface-50 text-left border-b border-surface-200">
                  <tr>
                    {['Employee', 'Week', 'Hours', 'Files', 'Status', ''].map((heading) => (
                      <th key={heading} className="px-4 py-3 font-medium text-content-secondary">{heading}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-100">
                  {list.data.map((t) => (
                    <tr key={t.id} className="align-top">
                      <td className="px-4 py-3">
                        <p className="font-medium text-content-primary">{t.employee.firstName} {t.employee.lastName}</p>
                        <p className="text-xs text-content-tertiary">{t.employee.employeeCode}</p>
                      </td>
                      <td className="px-4 py-3 text-content-secondary whitespace-nowrap">{formatWeek(t.weekStart)}</td>
                      <td className="px-4 py-3 text-content-primary">{Number(t.totalHours)}</td>
                      <td className="px-4 py-3 whitespace-nowrap"><TimesheetFiles timesheet={t} path="/timesheets" /></td>
                      <td className="px-4 py-3"><Badge variant={STATUS[t.status].variant} dot>{STATUS[t.status].label}</Badge></td>
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" variant="secondary" icon={<Eye size={14} />} onClick={() => open(t)}>
                          {t.status === 'PENDING' ? 'Review' : 'View'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {list.data.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-content-tertiary">
                        {filter === 'PENDING' ? 'Nothing is waiting for review.' : 'No timesheets here yet.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </Card>
            <Pagination page={page} totalPages={list.meta.totalPages} total={list.meta.total} onPageChange={setPage} />
          </div>
        )}
      </div>

      <Modal
        open={!!selected}
        onClose={() => { if (!saving) setSelected(null); }}
        title={selected ? `${selected.employee.firstName} ${selected.employee.lastName}` : ''}
        description={selected ? formatWeek(selected.weekStart) : ''}
        size="xl"
        footer={
          selected?.status === 'PENDING' ? (
            <>
              <Button variant="danger" icon={<X size={16} />} loading={saving === 'REJECTED'} disabled={!!saving} onClick={() => review('REJECTED')}>
                Reject
              </Button>
              <Button icon={<Check size={16} />} loading={saving === 'APPROVED'} disabled={!!saving} onClick={() => review('APPROVED')}>
                Approve
              </Button>
            </>
          ) : (
            <Button variant="secondary" onClick={() => setSelected(null)}>Close</Button>
          )
        }
      >
        {selected && (
          <div className="space-y-4">
            {reviewError && (
              <div role="alert" className="px-3 py-2 rounded-lg text-sm bg-danger-light text-danger-dark">{reviewError}</div>
            )}
            {selected.reviewComment && (
              <div className="px-3 py-2 rounded-lg text-sm bg-surface-50 text-content-secondary break-words">
                <span className="font-medium">
                  {selected.status === 'PENDING' ? 'Resubmitted. You asked for:' : 'Review comment:'}
                </span>{' '}
                {selected.reviewComment}
              </div>
            )}

            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2 text-center">
              {[...DAYS.map((day, i) => [day, selected.hours[i]]), ['Total', Number(selected.totalHours)]].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-surface-200 py-2">
                  <p className="text-xs text-content-tertiary">{label}</p>
                  <p className="text-sm font-semibold text-content-primary">{value}</p>
                </div>
              ))}
            </div>

            <TimesheetFiles timesheet={selected} path="/timesheets" />

            {selected.notes && (
              <p className="text-sm text-content-secondary whitespace-pre-wrap break-words">{selected.notes}</p>
            )}

            {selected.status === 'PENDING' && (
              <div>
                <label htmlFor="comment" className="block text-sm font-medium text-content-secondary mb-1">
                  Comment (required to reject)
                </label>
                <textarea
                  id="comment"
                  maxLength={1000}
                  className="w-full h-20 px-3 py-2 rounded-lg border border-surface-200 bg-white text-sm text-content-primary focus:outline-none focus:ring-2 focus:ring-brand-500 resize-none"
                  placeholder="What should the employee correct?"
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                />
              </div>
            )}
          </div>
        )}
      </Modal>
    </DashboardLayout>
  );
}
