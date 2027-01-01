import { FileText } from 'lucide-react';
import { API_BASE } from '../lib/api';
import type { Timesheet } from '../lib/timesheets';

/** Download links for a week's files. `path` is the API path the viewer may use. */
export function TimesheetFiles({ timesheet, path }: {
  timesheet: Timesheet;
  path: '/timesheets' | '/portal/timesheets';
}) {
  const files = [
    { kind: 'report', label: 'Status report', name: timesheet.reportName },
    ...(timesheet.timesheetName ? [{ kind: 'timesheet', label: 'Timesheet', name: timesheet.timesheetName }] : []),
  ];
  return (
    <div className="flex flex-col items-start gap-1">
      {files.map((file) => (
        <a
          key={file.kind}
          href={`${API_BASE}${path}/${timesheet.id}/files/${file.kind}`}
          title={file.name}
          className="inline-flex items-center gap-1.5 text-sm text-brand-600 hover:underline"
        >
          <FileText size={14} className="shrink-0" />
          {file.label}
        </a>
      ))}
    </div>
  );
}
