'use client';

import { useCallback, useEffect, useState } from 'react';
import { Plus, Upload } from 'lucide-react';
import { useSession } from '../../../lib/auth-client';
import { apiFetch, apiUpload } from '../../../lib/api';
import { DAYS, STATUS, Timesheet, formatWeek, recentWeeks } from '../../../lib/timesheets';
import { DashboardLayout } from '../../../components/dashboard-layout';
import { TimesheetFiles } from '../../../components/timesheet-files';
import { Badge, Button, Card, Modal, PageHeader, PageSkeleton } from '../../../components/ui';

const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg';
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const WEEKS_OFFERED = 12;

const fieldClass =
  'w-full border border-surface-200 rounded-lg px-3 py-2 text-sm text-content-primary bg-white focus:outline-none focus:ring-2 focus:ring-brand-500';
const labelClass = 'block text-sm font-medium text-content-secondary mb-1';

interface FormState {
  rejected: Timesheet | null; // set when correcting a rejected week
  weekStart: string;
  hours: string[];
  notes: string;
  report: File | null;
  timesheet: File | null;
}

export default function MyTimesheetsPage() {
  const { data: session } = useSession();
  const token = session?.session?.token;
  const [timesheets, setTimesheets] = useState<Timesheet[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState<FormState | null>(null);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setTimesheets(await apiFetch<Timesheet[]>('/portal/timesheets', { token }));
      setLoadError('');
    } catch (e: any) {
      setLoadError(e.message || 'Could not load your timesheets.');
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const submittedWeeks = new Set(timesheets?.map((t) => t.weekStart.slice(0, 10)));
  const openWeeks = recentWeeks(WEEKS_OFFERED).filter((week) => !submittedWeeks.has(week));

  const openForm = (rejected: Timesheet | null) => {
    setFormError('');
    setMessage('');
    setForm({
      rejected,
      weekStart: rejected ? rejected.weekStart.slice(0, 10) : openWeeks[0],
      hours: rejected ? rejected.hours.map(String) : DAYS.map(() => ''),
      notes: rejected?.notes ?? '',
      report: null,
      timesheet: null,
    });
  };

  const update = (changes: Partial<FormState>) => setForm((current) => current && { ...current, ...changes });
  const total = form?.hours.reduce((sum, h) => sum + (Number(h) || 0), 0) ?? 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !token) return;
    if ([form.report, form.timesheet].some((file) => file && file.size > MAX_FILE_BYTES)) {
      setFormError('Each file can be up to 10 MB.');
      return;
    }
    const body = new FormData();
    body.append('weekStart', form.weekStart);
    body.append('hours', JSON.stringify(form.hours.map((h) => Number(h) || 0)));
    body.append('notes', form.notes);
    if (form.report) body.append('report', form.report);
    if (form.timesheet) body.append('timesheet', form.timesheet);

    setSubmitting(true);
    setFormError('');
    try {
      await apiUpload('/portal/timesheets', body, { token });
      setForm(null);
      setMessage(`Week of ${formatWeek(form.weekStart)} submitted for approval.`);
      await load();
    } catch (err: any) {
      setFormError(err.message || 'Could not submit. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardLayout>
      <div className="p-4 md:p-6 max-w-[1400px] mx-auto space-y-6">
        <PageHeader
          title="My Timesheets"
          breadcrumbs={[{ label: 'My Portal', href: '/portal' }, { label: 'Timesheets' }]}
          actions={
            <Button
              size="sm"
              icon={<Plus size={16} />}
              disabled={!timesheets || openWeeks.length === 0}
              onClick={() => openForm(null)}
            >
              Submit Week
            </Button>
          }
        />

        {message && (
          <div role="status" className="px-4 py-3 rounded-lg text-sm font-medium bg-success-light text-success-dark">{message}</div>
        )}
        {loadError && (
          <div role="alert" className="px-4 py-3 rounded-lg text-sm font-medium bg-danger-light text-danger-dark">{loadError}</div>
        )}

        {!timesheets ? (!loadError && <PageSkeleton />) : (
          <Card padding="none" className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-surface-50 text-left border-b border-surface-200">
                <tr>
                  {['Week', 'Hours', 'Files', 'Status', ''].map((heading) => (
                    <th key={heading} className="px-4 py-3 font-medium text-content-secondary">{heading}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-100">
                {timesheets.map((t) => (
                  <tr key={t.id} className="align-top">
                    <td className="px-4 py-3 font-medium text-content-primary whitespace-nowrap">{formatWeek(t.weekStart)}</td>
                    <td className="px-4 py-3 text-content-primary">{Number(t.totalHours)}</td>
                    <td className="px-4 py-3 whitespace-nowrap"><TimesheetFiles timesheet={t} path="/portal/timesheets" /></td>
                    <td className="px-4 py-3">
                      <Badge variant={STATUS[t.status].variant} dot>{STATUS[t.status].label}</Badge>
                      {t.status !== 'PENDING' && t.reviewComment && (
                        <p className="mt-1.5 text-content-secondary max-w-sm break-words">{t.reviewComment}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {t.status === 'REJECTED' && (
                        <Button size="sm" variant="secondary" icon={<Upload size={14} />} onClick={() => openForm(t)}>
                          Update &amp; Resubmit
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
                {timesheets.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-content-tertiary">
                      No weeks submitted yet. Choose Submit Week to add your first one.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Card>
        )}
      </div>

      <Modal
        open={!!form}
        onClose={() => { if (!submitting) setForm(null); }}
        title={form?.rejected ? 'Update and Resubmit' : 'Submit Week'}
        size="xl"
        footer={
          <>
            <Button variant="secondary" size="sm" disabled={submitting} onClick={() => setForm(null)}>Cancel</Button>
            <Button type="submit" form="timesheet-form" size="sm" loading={submitting}>Submit for Approval</Button>
          </>
        }
      >
        {form && (
          <form id="timesheet-form" onSubmit={submit} className="space-y-4">
            {formError && (
              <div role="alert" className="px-3 py-2 rounded-lg text-sm bg-danger-light text-danger-dark">{formError}</div>
            )}
            {form.rejected?.reviewComment && (
              <div className="px-3 py-2 rounded-lg text-sm bg-warning-light text-warning-dark">
                <span className="font-medium">Changes requested:</span> {form.rejected.reviewComment}
              </div>
            )}

            <div>
              <label htmlFor="week" className={labelClass}>Week</label>
              <select
                id="week"
                className={fieldClass}
                value={form.weekStart}
                disabled={!!form.rejected}
                onChange={(e) => update({ weekStart: e.target.value })}
              >
                {(form.rejected ? [form.weekStart] : openWeeks).map((week) => (
                  <option key={week} value={week}>{formatWeek(week)}</option>
                ))}
              </select>
            </div>

            <fieldset>
              <legend className={labelClass}>Hours worked</legend>
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                {DAYS.map((day, i) => (
                  <label key={day} className="text-xs text-content-tertiary">
                    {day}
                    <input
                      type="number"
                      min={0}
                      max={24}
                      step={0.25}
                      placeholder="0"
                      className={`${fieldClass} mt-1 !px-2`}
                      value={form.hours[i]}
                      onChange={(e) => update({ hours: form.hours.map((h, j) => (j === i ? e.target.value : h)) })}
                    />
                  </label>
                ))}
              </div>
              <p className="mt-2 text-sm text-content-secondary">Total: <span className="font-semibold">{total}</span> hours</p>
            </fieldset>

            <div>
              <label htmlFor="report" className={labelClass}>Weekly status report</label>
              <input
                id="report"
                type="file"
                accept={ACCEPT}
                required={!form.rejected}
                className={fieldClass}
                onChange={(e) => update({ report: e.target.files?.[0] ?? null })}
              />
              <p className="mt-1 text-xs text-content-tertiary">
                {form.rejected
                  ? `Leave empty to keep ${form.rejected.reportName}.`
                  : 'PDF, Word, Excel or image, up to 10 MB.'}
              </p>
            </div>

            <div>
              <label htmlFor="timesheet" className={labelClass}>Timesheet document (optional)</label>
              <input
                id="timesheet"
                type="file"
                accept={ACCEPT}
                className={fieldClass}
                onChange={(e) => update({ timesheet: e.target.files?.[0] ?? null })}
              />
              <p className="mt-1 text-xs text-content-tertiary">
                {form.rejected?.timesheetName
                  ? `Leave empty to keep ${form.rejected.timesheetName}.`
                  : 'For example, a timesheet signed by your client.'}
              </p>
            </div>

            <div>
              <label htmlFor="notes" className={labelClass}>Notes (optional)</label>
              <textarea
                id="notes"
                maxLength={2000}
                className={`${fieldClass} min-h-[72px] resize-none`}
                value={form.notes}
                onChange={(e) => update({ notes: e.target.value })}
              />
            </div>
          </form>
        )}
      </Modal>
    </DashboardLayout>
  );
}
