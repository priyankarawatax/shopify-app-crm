import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Badge, EmptyState, PageHeader } from '../components/UI';
import { ExcelButton } from '../components/ExcelButton';
import { TablePagination } from '../components/TablePagination';
import { dateValue, downloadExcel } from '../lib/excel';

type Activity = {
  id: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  ipAddress?: string | null;
  createdAt: string;
  metadata?: Record<string, unknown> | null;
  actor?: {
    id: string;
    fullName: string;
    username: string;
    email: string;
    role: 'ADMIN' | 'DEVELOPER';
  } | null;
};

type ActivityResponse = {
  items: Activity[];
  availableActions: string[];
  pagination: { page: number; pageSize: number; total: number; pages: number };
};

const actionLabels: Record<string, string> = {
  AUTH_LOGIN: 'Signed in',
  AUTH_LOGOUT: 'Signed out',
  PASSWORD_CHANGED: 'Password changed',
  PASSWORD_RESET: 'Password reset by admin',
  DEVELOPER_CREATED: 'Developer created',
  DEVELOPER_UPDATED: 'Developer updated',
  DEVELOPER_DELETED: 'Developer deleted',
  STORE_REGISTERED: 'Store registered',
  STORE_DOMAIN_UPDATED: 'Store domain updated',
  APP_CREATED: 'App created',
  APP_UPDATED: 'App updated',
  INSTALLATION_APPROVED: 'Installation approved',
  INSTALLATION_PAYMENT_RECORDED: 'Installation payment recorded',
  INSTALLATION_REJECTED: 'Installation rejected',
  WITHDRAWAL_PAID: 'Withdrawal marked paid',
  WITHDRAWAL_PROOF_UPLOADED: 'Payment proof uploaded',
  WITHDRAWAL_REJECTED: 'Withdrawal rejected',
};

const labelFor = (action: string) => actionLabels[action] || action.toLowerCase().replaceAll('_', ' ').replace(/^./, value => value.toUpperCase());
const toneFor = (action: string): 'green' | 'amber' | 'red' | 'blue' | 'slate' => action === 'AUTH_LOGIN' ? 'green' : action === 'AUTH_LOGOUT' ? 'slate' : action.includes('REJECTED') || action.includes('DELETED') ? 'red' : action.includes('PASSWORD') ? 'amber' : 'blue';
const actorDetails = (item: Activity) => item.actor || (item.metadata ? {
  fullName: String(item.metadata.fullName || 'Deleted user'),
  username: String(item.metadata.username || 'unknown'),
  email: String(item.metadata.email || ''),
  role: String(item.metadata.role || ''),
} : null);

export function ActivityLogs() {
  const [items, setItems] = useState<Activity[]>([]);
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('ALL');
  const [page, setPage] = useState(1);
  const [actions, setActions] = useState<string[]>([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 10, total: 0, pages: 0 });

  useEffect(() => {
    const query = `page=${page}&pageSize=10&search=${encodeURIComponent(search)}&action=${encodeURIComponent(action)}`;
    void api<ActivityResponse>(`/admin/activity?${query}`).then(response => {
      setItems(response.items);
      setActions(response.availableActions);
      setPagination(response.pagination);
    });
  }, [action, page, search]);

  const download = async () => {
    const all: Activity[] = [];
    for (let current = 1; ; current += 1) {
      const query = `page=${current}&pageSize=50&search=${encodeURIComponent(search)}&action=${encodeURIComponent(action)}`;
      const response = await api<ActivityResponse>(`/admin/activity?${query}`);
      all.push(...response.items);
      if (current >= response.pagination.pages) break;
    }
    await downloadExcel('activity-logs', 'Activity Logs', all.map(item => {
      const actor = actorDetails(item);
      return {
        Date: dateValue(item.createdAt),
        Activity: labelFor(item.action),
        Name: actor?.fullName || 'Unknown user',
        Username: actor?.username || '',
        Email: actor?.email || '',
        Role: actor?.role || '',
        'IP Address': item.ipAddress || '',
        'Entity Type': item.entityType,
        'Entity ID': item.entityId || '',
      };
    }));
  };

  return <>
    <PageHeader title="Developer Activity Logs" description="Review developer sign-ins, sign-outs, password changes and other CRM activity. Administrator activity is excluded." action={<ExcelButton onDownload={download} />} />
    <div className="card">
      <div className="flex flex-wrap gap-3 border-b p-4">
        <input className="field min-w-64 flex-1" placeholder="Search user, email, activity or IP address…" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} />
        <select className="field max-w-64" value={action} onChange={event => { setAction(event.target.value); setPage(1); }}>
          <option value="ALL">All activities</option>
          {actions.map(value => <option value={value} key={value}>{labelFor(value)}</option>)}
        </select>
      </div>
      {items.length ? <>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-4">Date & time</th><th>User</th><th>Activity</th><th>IP address</th><th>Related record</th></tr></thead>
            <tbody>{items.map(item => {
              const actor = actorDetails(item);
              return <tr className="border-t" key={item.id}>
                <td className="whitespace-nowrap p-4"><p className="font-medium">{new Date(item.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</p><p className="text-xs text-slate-500">{new Date(item.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</p></td>
                <td className="min-w-52 py-4 pr-4"><p className="font-semibold">{actor?.fullName || 'Unknown/deleted user'}</p><p className="text-xs text-slate-500">{actor?.username ? `@${actor.username}` : ''}{actor?.email ? ` · ${actor.email}` : ''}</p></td>
                <td className="py-4 pr-4"><Badge tone={toneFor(item.action)}>{labelFor(item.action)}</Badge></td>
                <td className="whitespace-nowrap py-4 pr-4 text-slate-600">{item.ipAddress || 'Not available'}</td>
                <td className="whitespace-nowrap py-4 pr-4"><p>{item.entityType}</p><p className="text-xs text-slate-500">{item.entityId ? `ID ${item.entityId}` : '—'}</p></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
        <TablePagination page={page} pageSize={pagination.pageSize} total={pagination.total} onPageChange={setPage} />
      </> : <EmptyState title="No activity found" text="Login, logout, password and administrative activity will appear here." />}
    </div>
  </>;
}
