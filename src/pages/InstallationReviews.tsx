import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { api, ApiClientError } from '../lib/api';
import { Badge, EmptyState, Modal, PageHeader, statusTone } from '../components/UI';
import { ExcelButton } from '../components/ExcelButton';
import { dateValue, downloadExcel } from '../lib/excel';
import { TablePagination } from '../components/TablePagination';

type Installation = {
  id: string;
  status: string;
  createdAt: string;
  reviewedAt?: string | null;
  rejectionReason?: string | null;
  lastSyncedAt?: string | null;
  lastVerifiedAt?: string | null;
  app: { id:string; name:string; slug:string; defaultCommissionPercentage:string };
  subscriptions: { transactions: { paidAt:string; amount:string; currency:string; verificationSource:string }[] }[];
  store: { id:string; shopDomain:string; displayName?:string|null; developer:{user:{fullName:string;username:string;email:string}} };
};

const latestPayment = (item: Installation) => item.subscriptions
  .flatMap(subscription => subscription.transactions)
  .sort((a, b) => b.paidAt.localeCompare(a.paidAt))[0];

function PaymentReview({ item, busy, onClose, onSave }: {
  item: Installation;
  busy: boolean;
  onClose: () => void;
  onSave: (payment?: Record<string, string>) => Promise<void>;
}) {
  const approving = item.status === 'PENDING';
  const previous = latestPayment(item);
  const useExisting = approving && previous;
  const today = new Date().toISOString().slice(0, 10);
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState(previous?.currency || 'USD');
  const rate = Number(item.app.defaultCommissionPercentage);
  return (
    <Modal title={approving ? 'Approve paid installation' : 'Record payment'} onClose={onClose}>
      <form className="space-y-4" onSubmit={event => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        void onSave(useExisting ? undefined : {
          amount, currency, paidAt: String(fields.get('paidAt')), planName: String(fields.get('planName')),
        });
      }}>
        <div className="text-sm">
          <p className="font-semibold">{item.app.name} · {item.store.shopDomain}</p>
          <p className="text-slate-500">{item.store.developer.user.fullName}</p>
        </div>
        {useExisting ? (
          <p className="text-sm">Verified payment of {previous.amount} {previous.currency} on {previous.paidAt.slice(0, 10)}.
            Approval will calculate commission on eligible recorded payments.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <label><span className="label">Paid amount</span>
                <input className="field" type="number" min="0.01" step="0.01" required autoFocus
                  value={amount} onChange={event => setAmount(event.target.value)} />
              </label>
              <label><span className="label">Currency</span>
                <input className="field" pattern="[A-Za-z]{3}" maxLength={3} required
                  value={currency} onChange={event => setCurrency(event.target.value.toUpperCase())} />
              </label>
            </div>
            <label className="block"><span className="label">Payment date</span>
              <input className="field" name="paidAt" type="date" max={today} required />
            </label>
            <label className="block"><span className="label">Plan name (optional)</span>
              <input className="field" name="planName" maxLength={120} />
            </label>
            <p className="text-sm text-slate-600">
              Confirm one paid charge for this month. Commission rate {rate}%.
              {previous && <> Last payment {previous.paidAt.slice(0, 10)}.</>}
            </p>
          </>
        )}
        <button className="btn-primary w-full" disabled={busy}>
          {busy ? 'Saving…' : approving ? 'Approve and add commission' : 'Record payment and add commission'}
        </button>
      </form>
    </Modal>
  );
}

export function InstallationReviews() {
  const [items,setItems]=useState<Installation[]>([]);
  const [loading,setLoading]=useState(true);
  const [busyId,setBusyId]=useState<string|null>(null);
  const [selected, setSelected] = useState<Installation | null>(null);
  const [status,setStatus]=useState('PENDING');
  const [search,setSearch]=useState('');
  const [page,setPage]=useState(1);
  const load=useCallback(async()=>{setLoading(true);try{const response=await api<{items:Installation[]}>('/admin/installations');setItems(response.items)}catch(error){toast.error(error instanceof ApiClientError?error.message:'Unable to load installation claims')}finally{setLoading(false)}},[]);
  useEffect(()=>{void load()},[load]);

  const review = async (item: Installation, target: 'APPROVED' | 'REJECTED' | 'RECORD_PAYMENT', payment?: Record<string, string>) => {
    const rejectionReason = target === 'REJECTED' ? window.prompt('Reason for rejection:')?.trim() : undefined;
    if (target === 'REJECTED' && !rejectionReason) return;
    setBusyId(item.id);
    try {
      const result = await api<{ backfilledCommissions: number; releasePending: boolean }>(`/admin/installations/${item.id}`, {
        method: 'PATCH', body: JSON.stringify({ status: target, rejectionReason, payment }),
      });
      setSelected(null);
      if (result.releasePending) {
        toast.warning('Payment and commission saved. Wallet release will be retried during the next scheduled sync.');
      } else {
        toast.success(target === 'REJECTED' ? 'Installation rejected' :
          result.backfilledCommissions ? 'Payment verified and commission recorded' : 'Installation approved');
      }
      await load();
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : 'Check Latest payment before retrying.');
      if (!(error instanceof ApiClientError) || error.status >= 500) {
        setSelected(null);
        await load();
      }
    } finally {
      setBusyId(null);
    }
  };

  const filtered=useMemo(()=>{const term=search.trim().toLowerCase();return items.filter(item=>(status==='ALL'||item.status===status)&&(!term||[item.app.name,item.store.shopDomain,item.store.displayName,item.store.developer.user.fullName,item.store.developer.user.username].some(value=>value?.toLowerCase().includes(term))))},[items,search,status]);
  useEffect(()=>setPage(1),[search,status]);
  const rows=filtered.slice((page-1)*10,page*10);
  const download=()=>downloadExcel('installation-reviews','Installation Reviews',items.map(item=>({ID:item.id,App:item.app.name,'App Slug':item.app.slug,'Store Name':item.store.displayName||'',Domain:item.store.shopDomain,Developer:item.store.developer.user.fullName,Username:item.store.developer.user.username,Email:item.store.developer.user.email,Status:item.status,Submitted:dateValue(item.createdAt),Reviewed:dateValue(item.reviewedAt),'Last Verified':dateValue(item.lastVerifiedAt),'Rejection Reason':item.rejectionReason||''})));

  return <>
    <PageHeader title="Installation Reviews" description="Manually verify developer-submitted app installation claims." action={<ExcelButton onDownload={download}/>} />
    <div className="card">
      <div className="flex flex-wrap gap-3 border-b p-4">
        <input className="field min-w-64 max-w-sm" placeholder="Search app, store, or developer..." value={search} onChange={event=>setSearch(event.target.value)} />
        <select className="field w-auto min-w-44" value={status} onChange={event=>setStatus(event.target.value)}>
          <option value="PENDING">Pending review</option><option value="ACTIVE">Approved</option><option value="REJECTED">Rejected</option><option value="UNINSTALLED">Uninstalled</option><option value="ALL">All statuses</option>
        </select>
      </div>
      {loading?<div className="space-y-3 p-5">{[1,2,3].map(row=><div className="h-16 animate-pulse rounded-lg bg-slate-100" key={row}/>)}</div>:filtered.length?<><div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-4">App</th><th>Store</th><th>Developer</th><th>Submitted</th><th>Status</th><th>Latest payment</th><th /></tr></thead>
        <tbody>{rows.map(item => {
          const payment = latestPayment(item);
          return <tr className="border-t align-top" key={item.id}>
          <td className="p-4"><p className="font-semibold">{item.app.name}</p><p className="text-xs text-slate-500">{item.app.slug}</p></td>
          <td className="py-4 pr-4"><p className="font-medium">{item.store.displayName||item.store.shopDomain}</p>{item.store.displayName&&<p className="text-xs text-slate-500">{item.store.shopDomain}</p>}</td>
          <td className="py-4 pr-4"><p>{item.store.developer.user.fullName}</p><p className="text-xs text-slate-500">@{item.store.developer.user.username}</p></td>
          <td className="py-4 pr-4">{new Date(item.createdAt).toLocaleString()}</td>
          <td className="py-4 pr-4"><Badge tone={statusTone(item.status) as never}>{item.status}</Badge>{item.rejectionReason&&<p className="mt-2 max-w-48 text-xs text-red-700">{item.rejectionReason}</p>}</td>
          <td className="py-4 pr-4 text-xs text-slate-500">
            {payment ? <><p>{payment.amount} {payment.currency} · {payment.paidAt.slice(0, 10)}</p>
              <p>{payment.verificationSource === 'ADMIN_MANUAL' ? 'Admin verified' : payment.verificationSource}</p></>
              : 'No payment recorded'}
          </td>
          <td className="space-x-2 py-4 pr-4 text-right">
            {(item.status === 'PENDING' || item.status === 'ACTIVE') &&
              <button className="btn-primary" disabled={!!busyId} onClick={() => setSelected(item)}>
                {item.status === 'PENDING' ? 'Approve' : 'Record payment'}
              </button>}
            {item.status === 'PENDING' &&
              <button className="btn-secondary" disabled={!!busyId} onClick={() => void review(item, 'REJECTED')}>Reject</button>}
          </td>
        </tr>})}</tbody>
      </table></div><TablePagination page={page} pageSize={10} total={filtered.length} onPageChange={setPage}/></>:<EmptyState title="No installation claims" text="Developer-submitted app installation claims will appear here for review." />}
    </div>
    {selected && <PaymentReview item={selected} busy={!!busyId}
      onClose={() => !busyId && setSelected(null)}
      onSave={payment => review(selected, selected.status === 'PENDING' ? 'APPROVED' : 'RECORD_PAYMENT', payment)}
    />}
  </>;
}
