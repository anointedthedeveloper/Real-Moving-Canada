import { useEffect, useState } from 'react';
import Button from '../../components/common/Button.jsx';
import Notice from '../../components/common/Notice.jsx';
import PageIntro from '../../components/dashboard/PageIntro.jsx';
import Panel from '../../components/dashboard/Panel.jsx';
import DataTable from '../../components/dashboard/DataTable.jsx';
import FilterTabs from '../../components/dashboard/FilterTabs.jsx';
import SearchInput from '../../components/dashboard/SearchInput.jsx';
import PortalLoader from '../../components/dashboard/PortalLoader.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { fetchUsers, updateUserRole, deleteUser } from '../../services/adminService.js';
import { fmtDate } from '../../utils/format.js';

const TABS = [{ value: '', label: 'Everyone' }, { value: 'customer', label: 'Customers' }, { value: 'staff', label: 'Staff' }, { value: 'admin', label: 'Admins' }];

export default function AdminUsersPage() {
  useDocumentTitle('Users', undefined, { noindex: true });
  const { user: me } = useAuth();
  const [role, setRole] = useState('');
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [msg, setMsg] = useState('');
  useEffect(() => { const t = setTimeout(() => { setQ(query.trim()); setPage(1); }, 400); return () => clearTimeout(t); }, [query]);
  const { data, loading, error, reload } = useAsync(() => fetchUsers({ role, q, page }), [role, q, page]);

  const change = async (u, next) => {
    if (next === 'admin' && !window.confirm(`Make ${u.email} an admin? Admins can manage every user.`)) return;
    setMsg('');
    try { await updateUserRole(u.id, next); reload(); } catch (e) { setMsg(e.message); }
  };
  const remove = async (u) => {
    if (!window.confirm(`Delete the account ${u.email}? This can’t be undone.`)) return;
    setMsg('');
    try { await deleteUser(u.id); reload(); } catch (e) { setMsg(e.message); }
  };
  const pages = Math.max(1, Math.ceil((data?.total || 0) / (data?.perPage || 20)));

  return (
    <>
      <PageIntro kicker="Admin" title="Users" text="Everyone with an account. Give teammates staff or admin access here." />
      <FilterTabs label="Filter by role" options={TABS} value={role} onChange={(v) => { setRole(v); setPage(1); }} />
      <SearchInput label="Search users" value={query} onChange={setQuery} placeholder="Search name, email or phone" />
      {msg && <Notice tone="error">{msg}</Notice>}
      <PortalLoader loading={loading && !data} error={error} reload={reload}>
        <Panel>
          <DataTable
            caption="Users" empty="No users match." rows={data?.items || []}
            columns={[
              { key: 'name', label: 'Name', render: (u) => `${u.firstName} ${u.lastName}` },
              { key: 'email', label: 'Email' },
              { key: 'phone', label: 'Phone' },
              { key: 'joined', label: 'Joined', render: (u) => fmtDate(u.createdAt) },
              { key: 'last', label: 'Last sign-in', render: (u) => fmtDate(u.lastLoginAt) },
              { key: 'role', label: 'Role', render: (u) => (u.id === me?.id
                ? <strong>{u.role} (you)</strong>
                : (
                  <select className="input" aria-label={`Role for ${u.email}`} value={u.role} onChange={(e) => change(u, e.target.value)}>
                    <option value="customer">customer</option><option value="staff">staff</option><option value="admin">admin</option>
                  </select>
                )) },
              { key: 'actions', label: '', render: (u) => (u.id === me?.id ? '' : <Button size="sm" variant="ghost" icon="trash" onClick={() => remove(u)} aria-label={`Delete ${u.email}`}>Delete</Button>) },
            ]}
          />
        </Panel>
        {pages > 1 && (
          <nav className="mail-pager" aria-label="Pages">
            <Button size="sm" variant="outline" icon="arrow-left" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page" />
            <span>Page {page} of {pages}</span>
            <Button size="sm" variant="outline" iconRight="arrow-right" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Next page" />
          </nav>
        )}
      </PortalLoader>
    </>
  );
}
