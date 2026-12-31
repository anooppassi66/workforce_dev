'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { usePermissions } from '../../lib/use-permissions';
import { DashboardLayout } from '../../components/dashboard-layout';
import {
  Badge, Button, Card, EmptyState, Input, Modal, PageHeader, PageSkeleton, Pagination, Select,
} from '../../components/ui';
import { Ban, CheckCircle, Globe, Pencil, Plus, Search, ShieldAlert } from 'lucide-react';

interface Company {
  id: string;
  name: string;
  slug: string;
  plan: string;
  currency: string;
  timezone: string;
  isActive: boolean;
  createdAt: string;
  _count: { users: number; employees: number };
}

interface Meta {
  total: number;
  page: number;
  totalPages: number;
}

const PLANS = [
  { value: 'STARTER', label: 'Starter' },
  { value: 'PROFESSIONAL', label: 'Professional' },
  { value: 'ENTERPRISE', label: 'Enterprise' },
];

const EMPTY_FORM = {
  name: '', slug: '', adminName: '', adminEmail: '',
  plan: 'STARTER', currency: 'INR', timezone: 'Asia/Kolkata',
};

const toSlug = (name: string) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const TH = 'text-left px-4 py-3 text-xs font-medium text-content-tertiary uppercase tracking-wider';

export default function SuperAdminPage() {
  return (
    <DashboardLayout>
      <div className="p-4 md:p-6 max-w-[1400px] mx-auto space-y-6">
        <Companies />
      </div>
    </DashboardLayout>
  );
}

function Companies() {
  const { me, hasMinRole } = usePermissions();
  const isOwner = hasMinRole('OWNER');

  const [companies, setCompanies] = useState<Company[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [slugEdited, setSlugEdited] = useState(false);

  const [editing, setEditing] = useState<Company | null>(null);
  const [toggling, setToggling] = useState<Company | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    if (!isOwner) return;
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (search) params.set('search', search);
      const res = await apiFetch<{ data: Company[]; meta: Meta }>(`/tenants?${params}`);
      setCompanies(res.data);
      setMeta(res.meta);
      setError('');
    } catch (err: any) {
      setError(err.message || 'Could not load companies.');
    }
  }, [isOwner, page, search]);

  useEffect(() => { load(); }, [load]);

  const closeModals = useCallback(() => {
    setShowCreate(false);
    setEditing(null);
    setToggling(null);
    setFormError('');
  }, []);

  const submit = async (request: () => Promise<unknown>, done: string) => {
    setSaving(true);
    setFormError('');
    try {
      await request();
      closeModals();
      setNotice(done);
      load();
    } catch (err: any) {
      const message = err.message;
      setFormError(Array.isArray(message) ? message.join('. ') : message || 'Something went wrong.');
    } finally {
      setSaving(false);
    }
  };

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setSlugEdited(false);
    setFormError('');
    setShowCreate(true);
  };

  const setField = (key: keyof typeof EMPTY_FORM, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    submit(
      () => apiFetch('/tenants', { method: 'POST', body: JSON.stringify(form) }),
      `${form.name} was created. ${form.adminEmail} can now sign in with an email code.`,
    );
  };

  const handleEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    submit(
      () => apiFetch(`/tenants/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: editing.name, plan: editing.plan }),
      }),
      `${editing.name} was updated.`,
    );
  };

  const handleToggle = () => {
    if (!toggling) return;
    submit(
      () => apiFetch(`/tenants/${toggling.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !toggling.isActive }),
      }),
      `${toggling.name} was ${toggling.isActive ? 'disabled' : 'enabled'}.`,
    );
  };

  if (!me) return <PageSkeleton />;
  if (!isOwner) {
    return (
      <EmptyState
        icon={<ShieldAlert />}
        title="Super admin only"
        description="Your account doesn't have access to this page."
      />
    );
  }

  const formErrorBox = formError && (
    <p role="alert" className="text-sm text-danger mb-3">{formError}</p>
  );

  return (
    <>
      <PageHeader
        title="Companies"
        description={meta ? `${meta.total} ${meta.total === 1 ? 'company' : 'companies'}` : 'Loading...'}
        breadcrumbs={[{ label: 'Super admin' }]}
        actions={<Button icon={<Plus size={16} />} onClick={openCreate}>Add company</Button>}
      />

      {error && (
        <div role="alert" className="p-3 bg-danger-light border border-danger rounded-lg text-danger-dark text-sm">{error}</div>
      )}
      {notice && (
        <div role="status" className="p-3 bg-success-light rounded-lg text-success-dark text-sm">{notice}</div>
      )}

      <div className="max-w-md">
        <Input
          aria-label="Search companies"
          placeholder="Search by name or short name..."
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          icon={<Search size={15} />}
        />
      </div>

      <Card padding="none">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-surface-200 bg-surface-50">
                <th className={TH}>Company</th>
                <th className={TH}>Plan</th>
                <th className={TH}>Users</th>
                <th className={TH}>Employees</th>
                <th className={TH}>Status</th>
                <th className={TH}>Created</th>
                <th className={`${TH} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-surface-100">
              {companies.map((c) => (
                <tr key={c.id} className="hover:bg-surface-50 transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-medium text-content-primary">
                      {c.name}
                      {c.id === me.tenantId && <span className="ml-2 text-xs font-normal text-content-tertiary">(yours)</span>}
                    </div>
                    <div className="font-mono text-xs text-content-tertiary">{c.slug}</div>
                  </td>
                  <td className="px-4 py-3 text-content-secondary">
                    {PLANS.find((p) => p.value === c.plan)?.label ?? c.plan}
                  </td>
                  <td className="px-4 py-3 tabular-nums">{c._count.users}</td>
                  <td className="px-4 py-3 tabular-nums">{c._count.employees}</td>
                  <td className="px-4 py-3">
                    <Badge variant={c.isActive ? 'success' : 'danger'} dot>{c.isActive ? 'Active' : 'Disabled'}</Badge>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-content-secondary">
                    {new Date(c.createdAt).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-1">
                      <Button variant="ghost" size="xs" icon={<Pencil size={14} />} onClick={() => { setFormError(''); setEditing(c); }}>
                        Edit
                      </Button>
                      {c.id !== me.tenantId && (
                        <Button
                          variant="ghost"
                          size="xs"
                          icon={c.isActive ? <Ban size={14} /> : <CheckCircle size={14} />}
                          className={c.isActive ? 'text-danger' : ''}
                          onClick={() => { setFormError(''); setToggling(c); }}
                        >
                          {c.isActive ? 'Disable' : 'Enable'}
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {companies.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-12 text-content-tertiary">
                    {!meta ? 'Loading companies...' : 'No companies match your search.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {meta && <Pagination page={meta.page} totalPages={meta.totalPages} total={meta.total} onPageChange={setPage} />}

      <Modal
        open={showCreate}
        onClose={closeModals}
        title="Add company"
        description="Creates the company and its first admin."
        size="lg"
        footer={
          <>
            <Button variant="secondary" onClick={closeModals}>Cancel</Button>
            <Button type="submit" form="create-company" loading={saving}>Create company</Button>
          </>
        }
      >
        {formErrorBox}
        <form id="create-company" onSubmit={handleCreate} className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Company name" required minLength={2} maxLength={200} value={form.name}
            onChange={(e) => {
              const name = e.target.value;
              setForm((f) => ({ ...f, name, slug: slugEdited ? f.slug : toSlug(name) }));
            }}
          />
          <Input
            label="Short name" required minLength={2} maxLength={100} pattern="[a-z0-9\-]+"
            title="Lowercase letters, numbers and hyphens" hint="Unique. Lowercase letters, numbers and hyphens."
            value={form.slug}
            onChange={(e) => { setSlugEdited(true); setField('slug', e.target.value); }}
          />
          <Input label="Admin name" required minLength={2} maxLength={200} value={form.adminName} onChange={(e) => setField('adminName', e.target.value)} />
          <Input
            label="Admin email" type="email" required maxLength={255} value={form.adminEmail}
            hint="They sign in with a code sent here." onChange={(e) => setField('adminEmail', e.target.value)}
          />
          <Select label="Plan" options={PLANS} value={form.plan} onChange={(e) => setField('plan', e.target.value)} />
          <Input
            label="Currency" required pattern="[A-Z]{3}" title="Three-letter code, such as INR" maxLength={3}
            value={form.currency} onChange={(e) => setField('currency', e.target.value.toUpperCase())}
          />
          <Input label="Time zone" required maxLength={50} value={form.timezone} onChange={(e) => setField('timezone', e.target.value)} />
        </form>
      </Modal>

      <Modal
        open={!!editing}
        onClose={closeModals}
        title="Edit company"
        footer={
          <>
            <Button variant="secondary" onClick={closeModals}>Cancel</Button>
            <Button type="submit" form="edit-company" loading={saving}>Save</Button>
          </>
        }
      >
        {formErrorBox}
        {editing && (
          <form id="edit-company" onSubmit={handleEdit} className="space-y-4">
            <Input label="Name" required minLength={2} maxLength={200} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            <Select label="Plan" options={PLANS} value={editing.plan} onChange={(e) => setEditing({ ...editing, plan: e.target.value })} />
          </form>
        )}
      </Modal>

      <Modal
        open={!!toggling}
        onClose={closeModals}
        title={toggling ? `${toggling.isActive ? 'Disable' : 'Enable'} ${toggling.name}?` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={closeModals}>Cancel</Button>
            <Button variant={toggling?.isActive ? 'danger' : 'primary'} onClick={handleToggle} loading={saving}>
              {toggling?.isActive ? 'Disable company' : 'Enable company'}
            </Button>
          </>
        }
      >
        {formErrorBox}
        <p className="text-sm text-content-secondary">
          {toggling?.isActive
            ? 'Everyone in this company is signed out right away and can’t sign in again until you enable it. No data is deleted.'
            : 'Everyone in this company will be able to sign in again.'}
        </p>
      </Modal>
    </>
  );
}
