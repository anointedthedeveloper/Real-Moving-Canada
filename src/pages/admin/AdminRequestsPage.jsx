import { useEffect, useState } from 'react';
import Button from '../../components/common/Button.jsx';
import Badge from '../../components/common/Badge.jsx';
import Notice from '../../components/common/Notice.jsx';
import PageIntro from '../../components/dashboard/PageIntro.jsx';
import Panel from '../../components/dashboard/Panel.jsx';
import DataTable from '../../components/dashboard/DataTable.jsx';
import FilterTabs from '../../components/dashboard/FilterTabs.jsx';
import SearchInput from '../../components/dashboard/SearchInput.jsx';
import PortalLoader from '../../components/dashboard/PortalLoader.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { fetchRequests, updateRequestStatus } from '../../services/adminService.js';
import { fmtDate, formatPlace } from '../../utils/format.js';

const TABS = [{ value: '', label: 'All' }, { value: 'new', label: 'New' }, { value: 'reviewing', label: 'Reviewing' }, { value: 'quoted', label: 'Quoted' }, { value: 'closed', label: 'Closed' }];
const STATUSES = ['new', 'reviewing', 'quoted', 'closed'];

export default function AdminRequestsPage() {
  useDocumentTitle('Requests', undefined, { noindex: true });
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [openRef, setOpenRef] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { const t = setTimeout(() => { setQ(query.trim()); setPage(1); }, 400); return () => clearTimeout(t); }, [query]);
  const { data, loading, error, reload } = useAsync(() => fetchRequests({ status, q, page }), [status, q, page]);

  const change = async (ref, next) => {
    setMsg('');
    try { await updateRequestStatus(ref, next); reload(); } catch (e) { setMsg(e.message); }
  };
  const pages = Math.max(1, Math.ceil((data?.total || 0) / (data?.perPage || 20)));

  return (
    <>
      <PageIntro kicker="Admin" title="Quote requests" text="Requests that customers send from the website quote form." />
      <FilterTabs label="Filter by status" options={TABS} value={status} onChange={(v) => { setStatus(v); setPage(1); }} />
      <SearchInput label="Search requests" value={query} onChange={setQuery} placeholder="Search name, email, phone, city or reference" />
      {msg && <Notice tone="error">{msg}</Notice>}
      <PortalLoader loading={loading && !data} error={error} reload={reload}>
        <Panel>
          <DataTable
            caption="Quote requests" rowKey="reference" empty="No requests match."
            rows={data?.items || []}
            columns={[
              { key: 'reference', label: 'Reference', render: (r) => <button type="button" className="link" onClick={() => setOpenRef(openRef === r.reference ? null : r.reference)}>{r.reference}</button> },
              { key: 'name', label: 'Customer', render: (r) => <>{r.contact.firstName} {r.contact.lastName}<br /><small><a className="link" href={`mailto:${r.contact.email}`}>{r.contact.email}</a></small></> },
              { key: 'route', label: 'Route', render: (r) => `${formatPlace(r.origin)} → ${formatPlace(r.destination)}` },
              { key: 'moveDate', label: 'Move date', render: (r) => fmtDate(r.moveDate) },
              { key: 'created', label: 'Received', render: (r) => fmtDate(r.createdAt) },
              { key: 'status', label: 'Status', render: (r) => (
                <select className="input" aria-label={`Status for ${r.reference}`} value={r.status} onChange={(e) => change(r.reference, e.target.value)}>
                  {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              ) },
            ]}
          />
          {openRef && (() => {
            const r = (data?.items || []).find((x) => x.reference === openRef);
            if (!r) return null;
            return (
              <div className="request-detail">
                <h4>{r.reference} <Badge>{r.status}</Badge></h4>
                <p><strong>Phone:</strong> {r.contact.phone || '—'} · <strong>Prefers:</strong> {r.contact.contactMethod || '—'}</p>
                <p><strong>From:</strong> {formatPlace(r.origin, { withAddress: true })}</p>
                <p><strong>To:</strong> {formatPlace(r.destination, { withAddress: true })}</p>
                <p><strong>Move type:</strong> {r.moveType || '—'} · <strong>Services:</strong> {(r.services || []).join(', ') || '—'}</p>
                {r.heavyItems && <p><strong>Heavy items:</strong> {r.heavyItems}</p>}
                {r.storageDetails && <p><strong>Storage:</strong> {r.storageDetails}</p>}
                {r.notes && <p><strong>Notes:</strong> {r.notes}</p>}
                <Button size="sm" icon="mail" href={`mailto:${r.contact.email}?subject=${encodeURIComponent(`Your moving quote ${r.reference}`)}`}>Email customer</Button>
              </div>
            );
          })()}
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
