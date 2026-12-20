import { useEffect, useState } from 'react';
import Button from '../../components/common/Button.jsx';
import Badge from '../../components/common/Badge.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import Notice from '../../components/common/Notice.jsx';
import PageIntro from '../../components/dashboard/PageIntro.jsx';
import Panel from '../../components/dashboard/Panel.jsx';
import DetailRows from '../../components/dashboard/DetailRows.jsx';
import FilterTabs from '../../components/dashboard/FilterTabs.jsx';
import SearchInput from '../../components/dashboard/SearchInput.jsx';
import PortalLoader from '../../components/dashboard/PortalLoader.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { fetchRequests, updateRequestStatus, deleteRequest } from '../../services/adminService.js';
import { CONTACT_METHODS, MOVE_TYPES, PROPERTY_SIZES, PROPERTY_TYPES, labelFor } from '../../constants/options.js';
import { SERVICES } from '../../constants/services.js';
import { fmtDate, formatPlace } from '../../utils/format.js';

const TABS = [{ value: '', label: 'All' }, { value: 'new', label: 'New' }, { value: 'reviewing', label: 'Reviewing' }, { value: 'quoted', label: 'Quoted' }, { value: 'closed', label: 'Closed' }];
const STATUSES = ['new', 'reviewing', 'quoted', 'closed'];
const tone = (s) => (s === 'new' ? 'warning' : s === 'closed' ? 'neutral' : s === 'quoted' ? 'success' : 'info');
const serviceName = (v) => SERVICES.find((s) => s.quoteValue === v)?.name || v;
const fullDate = (v) => fmtDate(v, { hour: 'numeric', minute: '2-digit' });

/** One place's details: address, property type and size, laid out as label/value rows. */
const placeRows = (p, kind) => [
  [`${kind} address`, formatPlace(p, { withAddress: true })],
  ['Property type', labelFor(PROPERTY_TYPES, p?.propertyType)],
  ['Size', p?.rooms ? labelFor(PROPERTY_SIZES, p.rooms) : '—'],
];

function Detail({ r, onStatus, onDelete }) {
  const c = r.contact || {};
  const name = `${c.firstName} ${c.lastName}`;
  return (
    <Panel
      className="detail request-detail-panel" title={name} subtitle={`${r.reference} · received ${fullDate(r.createdAt)}`}
      badge={<Badge tone={tone(r.status)}>{r.status}</Badge>}
    >
      <label className="request-status">
        <span>Status</span>
        <select className="input" value={r.status} onChange={(e) => onStatus(r.reference, e.target.value)} aria-label={`Status for ${r.reference}`}>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </label>
      <div className="request-actions">
        <Button size="sm" icon="mail" href={`mailto:${c.email}?subject=${encodeURIComponent(`Your moving quote ${r.reference}`)}`}>Email</Button>
        {c.phone && <Button size="sm" variant="outline" icon="phone" href={`tel:${c.phone}`}>Call</Button>}
        <Button size="sm" variant="ghost" icon="trash" onClick={() => onDelete(r)}>Delete</Button>
      </div>

      {r.notify && (r.notify.sent
        ? <p className="request-alert is-ok">Alert delivered to the company inbox.</p>
        : <p className="request-alert">No alert reached the inbox: {r.notify.error || 'unknown reason'}</p>)}

      <h4 className="detail-sub">Customer</h4>
      <DetailRows rows={[
        ['Name', name],
        ['Email', <a key="e" className="link" href={`mailto:${c.email}`}>{c.email}</a>],
        ['Phone', c.phone ? <a key="p" className="link" href={`tel:${c.phone}`}>{c.phone}</a> : '—'],
        ['Prefers contact by', labelFor(CONTACT_METHODS, c.contactMethod)],
        ['Wants an account', r.wantsAccount ? 'Yes' : 'No'],
      ]} />

      <h4 className="detail-sub">Move</h4>
      <DetailRows rows={[
        ['Preferred date', fmtDate(r.moveDate)],
        ['Move type', labelFor(MOVE_TYPES, r.moveType)],
        ['Route', `${formatPlace(r.origin)} → ${formatPlace(r.destination)}`],
        ...placeRows(r.origin, 'Moving from'),
        ...placeRows(r.destination, 'Moving to'),
      ]} />

      <h4 className="detail-sub">Services and items</h4>
      {r.services?.length
        ? <p className="request-chips">{r.services.map((s) => <span key={s} className="chip">{serviceName(s)}</span>)}</p>
        : <p className="muted">No services selected.</p>}
      <DetailRows rows={[
        ['Heavy / oversized items', r.heavyItems || '—'],
        ['Storage details', r.storageDetails || '—'],
      ]} />

      <h4 className="detail-sub">Notes from the customer</h4>
      <p className="request-notes">{r.notes || 'No notes.'}</p>
    </Panel>
  );
}

export default function AdminRequestsPage() {
  useDocumentTitle('Requests', undefined, { noindex: true });
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [msg, setMsg] = useState('');
  useEffect(() => { const t = setTimeout(() => { setQ(query.trim()); setPage(1); }, 400); return () => clearTimeout(t); }, [query]);
  const { data, loading, error, reload } = useAsync(() => fetchRequests({ status, q, page }), [status, q, page]);

  const items = data?.items || [];
  const current = items.find((r) => r.reference === selected) || items[0];
  const pages = Math.max(1, Math.ceil((data?.total || 0) / (data?.perPage || 20)));

  const change = async (ref, next) => {
    setMsg('');
    try { await updateRequestStatus(ref, next); reload(); } catch (e) { setMsg(e.message); }
  };

  const remove = async (r) => {
    if (!window.confirm(`Delete ${r.reference} from ${r.contact.firstName} ${r.contact.lastName}? This can’t be undone.`)) return;
    setMsg('');
    try { await deleteRequest(r.reference); setSelected(null); reload(); } catch (e) { setMsg(e.message); }
  };

  return (
    <>
      <PageIntro kicker="Admin" title="Quote requests" text={`${data?.total ?? 0} request${data?.total === 1 ? '' : 's'}. Select one to see everything the customer filled in.`} />
      <FilterTabs label="Filter by status" options={TABS} value={status} onChange={(v) => { setStatus(v); setPage(1); setSelected(null); }} />
      <SearchInput label="Search requests" value={query} onChange={setQuery} placeholder="Search name, email, phone, city or reference" />
      {msg && <Notice tone="error">{msg}</Notice>}
      <PortalLoader loading={loading && !data} error={error} reload={reload}>
        {items.length ? (
          <div className="master-detail">
            <Panel title="Requests">
              <ul className="request-list">
                {items.map((r) => (
                  <li key={r.reference}>
                    <button type="button" className={`request-row${current?.reference === r.reference ? ' is-active' : ''}`} onClick={() => setSelected(r.reference)} aria-pressed={current?.reference === r.reference}>
                      <span className="request-row-top"><strong>{r.contact.firstName} {r.contact.lastName}</strong><Badge tone={tone(r.status)}>{r.status}</Badge></span>
                      <span className="request-row-route">{formatPlace(r.origin)} → {formatPlace(r.destination)}</span>
                      <small>{r.reference} · moves {fmtDate(r.moveDate)} · {labelFor(MOVE_TYPES, r.moveType)}</small>
                      <small>{(r.services || []).slice(0, 3).map(serviceName).join(', ')}{r.services?.length > 3 ? ` +${r.services.length - 3}` : ''}</small>
                    </button>
                  </li>
                ))}
              </ul>
              {pages > 1 && (
                <nav className="mail-pager" aria-label="Pages">
                  <Button size="sm" variant="outline" icon="arrow-left" disabled={page <= 1} onClick={() => { setPage(page - 1); setSelected(null); }} aria-label="Previous page" />
                  <span>Page {page} of {pages}</span>
                  <Button size="sm" variant="outline" iconRight="arrow-right" disabled={page >= pages} onClick={() => { setPage(page + 1); setSelected(null); }} aria-label="Next page" />
                </nav>
              )}
            </Panel>
            {current && <Detail r={current} onStatus={change} onDelete={remove} />}
          </div>
        ) : (
          <EmptyState icon="file" title="No requests match" text="Try a different filter or search." dashed={false} />
        )}
      </PortalLoader>
    </>
  );
}
