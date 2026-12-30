import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { api, ApiClientError } from '../lib/api';
import { Badge, EmptyState, PageHeader, StatCard } from '../components/UI';
import { ExcelButton } from '../components/ExcelButton';
import { dateValue, downloadExcel } from '../lib/excel';

type Commission = {
  id: string;
  eligibleAmount: string;
  percentage: string;
  amount: string;
  currency: string;
  status: string;
  commissionMonth: string;
  holdUntil?: string | null;
  availableAt?: string | null;
  adjustmentReason?: string | null;
  developer: { user: { fullName: string } };
  billingTransaction: {
    externalTransactionId: string;
    amount: string;
    refundedAmount: string;
    paidAt?: string | null;
    verificationStatus: string;
    verificationSource: string;
    app: { name: string };
    store: { shopDomain: string };
    subscription: { planName?: string | null };
  };
};

const PAGE_SIZE = 10;
const statuses = ['ALL', 'VERIFIED', 'AVAILABLE', 'PAID', 'ADJUSTED', 'REVERSED', 'PENDING', 'PENDING_VERIFICATION'];
const formatDate = (value?: string | null) => value
  ? new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value))
  : '—';

const tone = (status: string): 'green' | 'amber' | 'red' | 'blue' | 'slate' => {
  if (status === 'AVAILABLE' || status === 'PAID') return 'green';
  if (status === 'VERIFIED') return 'blue';
  if (status === 'REVERSED' || status === 'VOID') return 'red';
  if (status.includes('PENDING')) return 'amber';
  return 'slate';
};

const moneySummary = (items: Commission[], predicate: (item: Commission) => boolean) => {
  const totals = new Map<string, number>();
  for (const item of items.filter(predicate)) totals.set(item.currency, (totals.get(item.currency) || 0) + Number(item.amount));
  return [...totals.entries()].map(([currency, amount]) => `${amount.toFixed(2)} ${currency}`).join(' · ') || '0.00';
};

export function AdminCommissions() {
  const [items, setItems] = useState<Commission[]>([]);
  const [walletSummary,setWalletSummary]=useState<Record<string,string|number>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [month, setMonth] = useState('');
  const [status, setStatus] = useState('ALL');
  const [page, setPage] = useState(1);

  useEffect(() => {
    Promise.all([api<{ items: Commission[] }>('/admin/commissions'),api<Record<string,string|number>>('/dashboard')])
      .then(([response,dashboard])=>{setItems(response.items);setWalletSummary(dashboard)})
      .catch(error => toast.error(error instanceof ApiClientError ? error.message : 'Unable to load commissions.'))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter(item => {
      const matchesSearch = !query || [
        item.developer.user.fullName,
        item.billingTransaction.store.shopDomain,
        item.billingTransaction.app.name,
        item.billingTransaction.subscription.planName || '',
        item.billingTransaction.externalTransactionId,
      ].some(value => value.toLowerCase().includes(query));
      const itemMonth = item.billingTransaction.paidAt?.slice(0, 7) || item.commissionMonth.slice(0, 7);
      return matchesSearch && (!month || itemMonth === month) && (status === 'ALL' || item.status === status);
    });
  }, [items, month, search, status]);

  useEffect(() => setPage(1), [month, search, status]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const rows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const download = () => downloadExcel(`admin-commissions-${month || 'all'}`,'Commissions',filtered.map(item=>({ID:item.id,Developer:item.developer.user.fullName,'Billing Date':dateValue(item.billingTransaction.paidAt),Store:item.billingTransaction.store.shopDomain,App:item.billingTransaction.app.name,Plan:item.billingTransaction.subscription.planName||'Paid plan','Shopify Payment':Number(item.billingTransaction.amount),'Eligible Amount':Number(item.eligibleAmount),Currency:item.currency,'Rate %':Number(item.percentage),Commission:Number(item.amount),Refunded:Number(item.billingTransaction.refundedAmount),Verification:item.billingTransaction.verificationStatus,Status:item.status,'Hold Until':dateValue(item.holdUntil),'Available At':dateValue(item.availableAt),'Transaction ID':item.billingTransaction.externalTransactionId})));

  return <>
    <PageHeader
      title="Commissions"
      description="Commissions from admin-confirmed and Shopify-verified payments, refunds, and payout availability."
      action={<ExcelButton disabled={!filtered.length} onDownload={download}/>} 
    />
    <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
      <StatCard label="Commission records" value={items.length}/>
      <StatCard label="Awaiting release" value={moneySummary(items, item => item.status === 'VERIFIED')} hint="Verified, but not withdrawable yet" />
      <StatCard label="Available to request now" value={walletSummary.readyToWithdraw||'0.00 USD'} hint="Current unreserved wallet balance" />
      <StatCard label="Withdrawal in process" value={walletSummary.withdrawalInProcess||'0.00 USD'} hint="Requested, but not marked paid" />
      <StatCard label="Paid to developers" value={walletSummary.paidToDevelopers||'0.00 USD'} />
    </div>
    <div className="card">
      <div className="grid gap-3 border-b p-4 md:grid-cols-[minmax(240px,1fr)_190px_220px]">
        <input className="field" placeholder="Search developer, store, app, transaction..." value={search} onChange={event => setSearch(event.target.value)}/>
        <input className="field" type="month" value={month} onChange={event => setMonth(event.target.value)}/>
        <select className="field" value={status} onChange={event => setStatus(event.target.value)}>
          {statuses.map(value => <option key={value} value={value}>{value === 'ALL' ? 'All statuses' : value.replaceAll('_', ' ')}</option>)}
        </select>
      </div>
      {loading ? <div className="p-10 text-center text-sm text-slate-500">Loading commissions…</div> : rows.length ? <>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>
              <th className="p-4">Developer</th><th>Billing date</th><th>Store / App</th><th>Payment</th><th>Rate</th><th>Commission</th><th>Payout availability</th><th>Status</th>
            </tr></thead>
            <tbody>{rows.map(item => <tr className="border-t align-top" key={item.id}>
              <td className="p-4 font-medium">{item.developer.user.fullName}</td>
              <td>{formatDate(item.billingTransaction.paidAt)}<p className="mt-1 text-xs text-slate-500">{item.billingTransaction.verificationSource === 'ADMIN_MANUAL' ? 'Admin verified' : item.billingTransaction.verificationSource}</p></td>
              <td><p className="font-medium">{item.billingTransaction.store.shopDomain}</p><p className="mt-1 text-xs text-slate-500">{item.billingTransaction.app.name} · {item.billingTransaction.subscription.planName || 'Paid plan'}</p></td>
              <td>{item.billingTransaction.amount} {item.currency}<p className="mt-1 text-xs text-slate-500">{item.billingTransaction.verificationStatus}{Number(item.billingTransaction.refundedAmount) > 0 ? ` · Refunded ${item.billingTransaction.refundedAmount}` : ''}</p></td>
              <td>{Number(item.percentage).toFixed(2)}%</td>
              <td className="font-semibold">{Number(item.amount).toFixed(2)} {item.currency}</td>
              <td>{item.status === 'AVAILABLE'
                ? <><span className="font-medium text-emerald-700">Released to wallet</span>{item.availableAt && <p className="mt-1 text-xs text-slate-500">Released {formatDate(item.availableAt)}</p>}</>
                : item.status === 'PAID'
                  ? <span className="font-medium text-emerald-700">Paid to developer</span>
                  : item.holdUntil
                    ? <><span className="font-medium text-amber-700">On hold</span><p className="mt-1 text-xs text-slate-500">Available on {formatDate(item.holdUntil)}</p></>
                    : 'Not available yet'}</td>
              <td><Badge tone={tone(item.status)}>{item.status === 'VERIFIED' ? 'ON HOLD' : item.status === 'AVAILABLE' ? 'RELEASED TO WALLET' : item.status.replaceAll('_', ' ')}</Badge>{item.adjustmentReason && <p className="mt-2 max-w-40 text-xs text-slate-500">{item.adjustmentReason}</p>}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="flex items-center justify-between border-t p-4 text-sm">
          <span className="text-slate-500">Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length}</span>
          <div className="flex items-center gap-2"><button className="btn-secondary" disabled={page === 1} onClick={() => setPage(value => value - 1)}>Previous</button><span>Page {page} of {pages}</span><button className="btn-secondary" disabled={page === pages} onClick={() => setPage(value => value + 1)}>Next</button></div>
        </div>
      </> : <EmptyState title="No commissions found" text="Confirm a payment in Installation Reviews to record a commission."/>}
    </div>
  </>;
}
