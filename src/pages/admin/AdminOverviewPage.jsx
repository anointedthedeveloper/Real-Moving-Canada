import Badge from '../../components/common/Badge.jsx';
import PageIntro from '../../components/dashboard/PageIntro.jsx';
import Panel from '../../components/dashboard/Panel.jsx';
import StatCard from '../../components/dashboard/StatCard.jsx';
import DataTable from '../../components/dashboard/DataTable.jsx';
import PortalLoader from '../../components/dashboard/PortalLoader.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { fetchAdminOverview } from '../../services/adminService.js';
import { fmtDate, formatPlace } from '../../utils/format.js';
import { Link } from 'react-router-dom';

export default function AdminOverviewPage() {
  useDocumentTitle('Admin overview', undefined, { noindex: true });
  const { user } = useAuth();
  const { data, loading, error, reload } = useAsync(fetchAdminOverview);
  const s = data?.stats;
  return (
    <PortalLoader loading={loading} error={error} reload={reload}>
      <PageIntro kicker="Admin" title={`Welcome, ${user?.firstName || 'team'}`} text="Everything that needs your attention, in one place." />
      <div className="stat-grid">
        <StatCard icon="file" label="New requests" value={s?.newRequests ?? 0} meta={`${s?.reviewing ?? 0} being reviewed`} to="/admin/requests" />
        <StatCard icon="star" label="Reviews to approve" value={s?.pendingReviews ?? 0} to="/admin/reviews" />
        <StatCard icon="users" label="Customers" value={s?.users ?? 0} meta={`${s?.newUsers ?? 0} new this week`} to={user?.role === 'admin' ? '/admin/users' : undefined} />
        <StatCard icon="mail" label="Company inbox" value="Open mail" to="/admin/mail" />
      </div>
      <Panel title="Latest quote requests" action={<Link className="link" to="/admin/requests">View all</Link>}>
        <DataTable
          caption="Latest quote requests" rowKey="reference" empty="No requests yet."
          rows={data?.recentRequests || []}
          columns={[
            { key: 'reference', label: 'Reference' },
            { key: 'name', label: 'Customer', render: (r) => `${r.contact.firstName} ${r.contact.lastName}` },
            { key: 'route', label: 'Route', render: (r) => `${formatPlace(r.origin)} → ${formatPlace(r.destination)}` },
            { key: 'moveDate', label: 'Move date', render: (r) => fmtDate(r.moveDate) },
            { key: 'status', label: 'Status', render: (r) => <Badge tone={r.status === 'new' ? 'warning' : r.status === 'closed' ? 'neutral' : 'info'}>{r.status}</Badge> },
          ]}
        />
      </Panel>
    </PortalLoader>
  );
}
