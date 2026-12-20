import { useState } from 'react';
import Button from '../../components/common/Button.jsx';
import Notice from '../../components/common/Notice.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';
import PageIntro from '../../components/dashboard/PageIntro.jsx';
import Panel from '../../components/dashboard/Panel.jsx';
import FilterTabs from '../../components/dashboard/FilterTabs.jsx';
import PortalLoader from '../../components/dashboard/PortalLoader.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { fetchAdminReviews, updateReviewStatus } from '../../services/adminService.js';
import { fmtDate } from '../../utils/format.js';

const TABS = [{ value: 'pending', label: 'Pending' }, { value: 'published', label: 'Published' }, { value: 'rejected', label: 'Rejected' }];

export default function AdminReviewsPage() {
  useDocumentTitle('Reviews', undefined, { noindex: true });
  const [status, setStatus] = useState('pending');
  const [msg, setMsg] = useState('');
  const { data, loading, error, reload } = useAsync(() => fetchAdminReviews(status), [status]);
  const set = async (id, next) => { setMsg(''); try { await updateReviewStatus(id, next); reload(); } catch (e) { setMsg(e.message); } };
  const items = data?.items || [];
  return (
    <>
      <PageIntro kicker="Admin" title="Customer reviews" text="Reviews stay private until you publish them." />
      <FilterTabs label="Review status" options={TABS} value={status} onChange={setStatus} />
      {msg && <Notice tone="error">{msg}</Notice>}
      <PortalLoader loading={loading && !data} error={error} reload={reload}>
        {items.length ? items.map((r) => (
          <Panel key={r.id} title={`${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)} ${r.title || ''}`} subtitle={`${r.name} · ${r.email} · ${fmtDate(r.createdAt)}`}
            action={(
              <span className="review-actions">
                {status !== 'published' && <Button size="sm" onClick={() => set(r.id, 'published')}>Publish</Button>}
                {status !== 'rejected' && <Button size="sm" variant="outline" onClick={() => set(r.id, 'rejected')}>Reject</Button>}
              </span>
            )}>
            <p>{r.body}</p>
          </Panel>
        )) : <EmptyState icon="star" title="Nothing here" text="No reviews with this status." dashed={false} />}
      </PortalLoader>
    </>
  );
}
