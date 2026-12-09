import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { Badge, EmptyState, PageHeader, statusTone } from '../components/UI';
import { TablePagination } from '../components/TablePagination';

type Row = {
  id: string; amount: string; percentage: string; currency: string; status: string; commissionMonth: string;
  holdUntil?: string | null; availableAt?: string | null;
  billingTransaction: { amount: string; paidAt?: string | null; verificationStatus: string; app: { name: string }; store: { shopDomain: string }; subscription: { planName?: string | null } };
};

const formatDate = (value?: string | null) => value
  ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value))
  : '—';
const earningMonth = (value: string) => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(value));

export function CommissionHistory() {
  const [items, setItems] = useState<Row[]>([]);
  const [month, setMonth] = useState('');
  const [search,setSearch]=useState('');
  const [status,setStatus]=useState('ALL');
  const [page,setPage]=useState(1);
  useEffect(() => { void api<{ items: Row[] }>(`/developer/commissions${month ? `?month=${month}` : ''}`).then(response => setItems(response.items)); }, [month]);
  const filtered=useMemo(()=>{const term=search.trim().toLowerCase();return items.filter(item=>(status==='ALL'||item.status===status)&&(!term||[item.billingTransaction.store.shopDomain,item.billingTransaction.app.name,item.billingTransaction.subscription.planName,item.status,item.currency].some(value=>value?.toLowerCase().includes(term))))},[items,search,status]);
  useEffect(()=>setPage(1),[month,search,status]);
  const visible=filtered.slice((page-1)*10,page*10);

  const csv = () => {
    const rows = [['Billing Date', 'Earning Month', 'Store', 'App', 'Plan', 'Paid Amount', 'Currency', 'Rate', 'Commission', 'Verification', 'Status', 'Available Date'], ...items.map(item => [item.billingTransaction.paidAt || '', item.commissionMonth, item.billingTransaction.store.shopDomain, item.billingTransaction.app.name, item.billingTransaction.subscription.planName || '', item.billingTransaction.amount, item.currency, item.percentage, item.amount, item.billingTransaction.verificationStatus, item.status, item.availableAt || item.holdUntil || ''])];
    const blob = new Blob([rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `commission-statement-${month || 'all'}.csv`; anchor.click(); URL.revokeObjectURL(url);
  };

  return <>
    <PageHeader title="Monthly Commissions" description="Track when each verified commission becomes ready for withdrawal." action={<button className="btn-secondary" onClick={csv} disabled={!items.length}>Download CSV</button>}/>
    <div className="card">
      <div className="flex flex-wrap gap-3 border-b p-4"><input className="field min-w-64 max-w-sm" placeholder="Search store, app, or plan..." value={search} onChange={event=>setSearch(event.target.value)}/><input className="field max-w-52" type="month" value={month} onChange={event => setMonth(event.target.value)}/><select className="field w-auto min-w-44" value={status} onChange={event=>setStatus(event.target.value)}><option value="ALL">All statuses</option>{['VERIFIED','AVAILABLE','PAID','ADJUSTED','REVERSED'].map(value=><option key={value}>{value}</option>)}</select></div>
      {filtered.length ? <><div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-4">Billing date</th><th>Store / App</th><th>Paid</th><th>Rate</th><th>Commission</th><th>Payout availability</th><th>Status</th></tr></thead>
        <tbody>{visible.map(item => <tr className="border-t align-top" key={item.id}>
          <td className="p-4">{formatDate(item.billingTransaction.paidAt)}<p className="mt-1 text-xs text-slate-500">{earningMonth(item.commissionMonth)} commission</p></td>
          <td><p className="font-medium">{item.billingTransaction.store.shopDomain}</p><p className="mt-1 text-xs text-slate-500">{item.billingTransaction.app.name} · {item.billingTransaction.subscription.planName || 'Paid plan'}</p></td>
          <td>{item.billingTransaction.amount} {item.currency}<p className="mt-1 text-xs text-slate-500">{item.billingTransaction.verificationStatus}</p></td>
          <td>{Number(item.percentage).toFixed(2)}%</td><td className="font-semibold">{Number(item.amount).toFixed(2)} {item.currency}</td>
          <td>{item.status === 'AVAILABLE'
            ? <><p className="font-medium text-emerald-700">Ready to withdraw now</p><Link className="mt-1 inline-block text-xs font-medium text-indigo-600 hover:underline" to="/portal/withdrawals">Request withdrawal →</Link></>
            : item.status === 'PAID' ? <p className="font-medium text-emerald-700">Payment completed</p>
              : item.holdUntil ? <><p className="font-medium text-amber-700">Available on {formatDate(item.holdUntil)}</p><p className="mt-1 text-xs text-slate-500">Withdrawal unlocks automatically</p></>
                : <p className="text-slate-500">Not available yet</p>}</td>
          <td><Badge tone={statusTone(item.status) as never}>{item.status === 'VERIFIED' ? 'ON HOLD' : item.status === 'AVAILABLE' ? 'READY TO WITHDRAW' : item.status.replaceAll('_', ' ')}</Badge></td>
        </tr>)}</tbody>
      </table></div><TablePagination page={page} pageSize={10} total={filtered.length} onPageChange={setPage}/></> : <EmptyState title="No commissions" text="No commission records match the current filters."/>}
    </div>
  </>;
}
