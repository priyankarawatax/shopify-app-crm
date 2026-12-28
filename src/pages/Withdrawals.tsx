import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { api, ApiClientError } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Badge, EmptyState, Modal, PageHeader, statusTone } from '../components/UI';
import { ExcelButton } from '../components/ExcelButton';
import { dateValue, downloadExcel } from '../lib/excel';
import { TablePagination } from '../components/TablePagination';

type Withdrawal = {
  id: string;
  amount: string;
  currency: string;
  status: string;
  upiId?: string;
  payoutReference?: string;
  requestedAt: string;
  developer?: { user: { fullName: string; email: string } };
  paymentProof?: { uploadedAt: string } | null;
};
type Wallet = { balances: Record<string, number>; withdrawals: Withdrawal[] };

const formatDate = (value: string) => new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value));

function PaymentProof({ withdrawal, onUpload }: {
  withdrawal: Withdrawal;
  onUpload: (proof: { uploadedAt: string }) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [image, setImage] = useState<string | null>(null);
  const path = `/admin/withdrawals/${withdrawal.id}/proof`;

  const upload = async (file: File) => {
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 2 * 1024 * 1024) {
      toast.error('Choose a PNG or JPEG image up to 2 MB.');
      return;
    }
    setBusy(true);
    try {
      const preview = await createImageBitmap(file);
      preview.close();
      const proof = await api<{ uploadedAt: string }>(path, { method: 'POST', body: file });
      onUpload(proof);
      toast.success('Payment proof uploaded');
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : 'Unable to upload the image. Check the file and try again.');
    } finally {
      setBusy(false);
    }
  };

  const view = async () => {
    setBusy(true);
    try {
      const proof = await api<{ image: string }>(path);
      setImage(proof.image);
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : 'Unable to load payment proof.');
    } finally {
      setBusy(false);
    }
  };

  if (!withdrawal.paymentProof) {
    return (
      <label className="btn-secondary inline-flex cursor-pointer focus-within:ring-2 focus-within:ring-brand-600"
        title="Admin only · PNG or JPEG up to 2 MB">
        {busy ? 'Uploading…' : 'Upload proof'}
        <input type="file" className="sr-only" accept="image/png,image/jpeg" disabled={busy}
          onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void upload(file);
          }}
        />
      </label>
    );
  }
  return (
    <>
      <button className="btn-secondary" disabled={busy} onClick={() => void view()}>
        {busy ? 'Loading…' : 'View proof'}
      </button>
      {image && (
        <Modal title="Payment proof" onClose={() => setImage(null)}>
          <p className="mb-3 text-left text-sm text-slate-600">
            {withdrawal.developer?.user.fullName} · {withdrawal.amount} {withdrawal.currency} · {withdrawal.payoutReference}
          </p>
          <img className="w-full" src={image} alt="Payment transaction receipt" />
        </Modal>
      )}
    </>
  );
}

export function Withdrawals() {
  const { user } = useAuth();
  const admin = user?.role === 'ADMIN';
  const [items, setItems] = useState<Withdrawal[]>([]);
  const [balances, setBalances] = useState<Record<string, number>>({});
  const [form, setForm] = useState({ amount: '', currency: '', upiId: '' });
  const [search,setSearch]=useState('');
  const [statusFilter,setStatusFilter]=useState('ALL');
  const [page,setPage]=useState(1);

  const load = useCallback(async () => {
    if (admin) {
      const response = await api<{ items: Withdrawal[] }>('/admin/withdrawals');
      setItems(response.items);
      return;
    }
    const [withdrawals, wallet] = await Promise.all([
      api<{ items: Withdrawal[] }>('/developer/withdrawals'),
      api<Wallet>('/developer/wallet'),
    ]);
    setItems(withdrawals.items);
    setBalances(wallet.balances || {});
    const currencies = Object.entries(wallet.balances || {}).filter(([, amount]) => Number(amount) > 0).map(([currency]) => currency);
    setForm(current => ({ ...current, currency: currencies.includes(current.currency) ? current.currency : currencies[0] || '' }));
  }, [admin]);

  useEffect(() => { void load(); }, [load]);

  const pendingByCurrency = useMemo(() => items.filter(item => ['REQUESTED', 'APPROVED', 'PROCESSING'].includes(item.status)).reduce<Record<string, number>>((total, item) => {
    total[item.currency] = (total[item.currency] || 0) + Number(item.amount); return total;
  }, {}), [items]);
  const availableByCurrency = useMemo(() => Object.fromEntries(Object.entries(balances).map(([currency, amount]) => [currency, Math.max(0, Number(amount) - (pendingByCurrency[currency] || 0))])), [balances, pendingByCurrency]);
  const currencies = Object.entries(availableByCurrency).filter(([, amount]) => amount > 0).map(([currency]) => currency);
  const maximum = form.currency ? availableByCurrency[form.currency] || 0 : 0;
  const filtered=useMemo(()=>{const term=search.trim().toLowerCase();return items.filter(item=>(statusFilter==='ALL'||item.status===statusFilter)&&(!term||[item.developer?.user.fullName,item.developer?.user.email,item.upiId,item.payoutReference,item.currency,item.status].some(value=>value?.toLowerCase().includes(term))))},[items,search,statusFilter]);
  useEffect(()=>setPage(1),[search,statusFilter]);
  const rows=filtered.slice((page-1)*10,page*10);

  const request = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await api('/developer/withdrawals', { method: 'POST', body: JSON.stringify(form) });
      toast.success('Withdrawal requested');
      setForm(current => ({ ...current, amount: '' }));
      await load();
    } catch (error) { toast.error(error instanceof ApiClientError ? error.message : 'Request failed'); }
  };

  const action = async (id: string, name: string) => {
    const payoutReference = name === 'mark-paid' ? window.prompt('Payout transaction reference:') || undefined : undefined;
    const reason = name === 'reject' ? window.prompt('Rejection reason:') || undefined : undefined;
    if (name === 'mark-paid' && !payoutReference) return;
    try {
      await api(`/admin/withdrawals/${id}/${name}`, { method: 'POST', body: JSON.stringify({ payoutReference, reason }) });
      toast.success('Withdrawal updated');
      await load();
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : 'Unable to update withdrawal.');
    }
  };
  const download=()=>downloadExcel('withdrawals','Withdrawals',items.map(item=>({ID:item.id,Requested:dateValue(item.requestedAt),Developer:item.developer?.user.fullName||'',Email:item.developer?.user.email||'',Amount:Number(item.amount),Currency:item.currency,'Payout Details':item.upiId||'',Status:item.status,'Payout Reference':item.payoutReference||''})));

  return <>
    <PageHeader title="Withdrawals" description={admin ? 'Review and record manual payouts. No money is sent automatically.' : 'Request a payout from your ready-to-withdraw wallet balance.'} action={admin?<ExcelButton onDownload={download}/>:undefined}/>
    {!admin && <>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {Object.entries(availableByCurrency).filter(([, amount]) => amount > 0).map(([currency, amount]) => <div className="card p-4" key={currency}><p className="text-xs font-medium uppercase text-slate-500">Available balance</p><p className="mt-1 text-2xl font-bold">{amount.toFixed(2)} {currency}</p></div>)}
      </div>
      <form className="card mb-6 grid gap-4 p-5 sm:grid-cols-4" onSubmit={request}>
        <label><span className="label">Amount</span><input className="field" type="number" min="0.01" max={maximum || undefined} step="0.01" value={form.amount} onChange={event => setForm({ ...form, amount: event.target.value })} placeholder={maximum ? `Max ${maximum.toFixed(2)}` : 'No balance'} required disabled={!maximum}/><span className="mt-1 block text-xs text-slate-500">Maximum: {maximum.toFixed(2)} {form.currency || '—'}</span></label>
        <label><span className="label">Wallet currency</span><select className="field" value={form.currency} onChange={event => setForm({ ...form, currency: event.target.value })} disabled={!currencies.length}>{currencies.length ? currencies.map(currency => <option key={currency}>{currency}</option>) : <option value="">No available balance</option>}</select></label>
        <label><span className="label">UPI ID <span className="text-red-600">*</span></span><input className="field" placeholder="name@bank" value={form.upiId} onChange={event => setForm({ ...form, upiId: event.target.value })} pattern="[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,64}" title="Enter a valid UPI ID, for example name@bank" maxLength={100} required/><span className="mt-1 block text-xs text-slate-500">Required for manual payout</span></label>
        <button className="btn-primary self-end" disabled={!maximum}>Request withdrawal</button>
      </form>
    </>}
    <div className="card"><div className="flex flex-wrap gap-3 border-b p-4"><input className="field min-w-64 max-w-sm" placeholder="Search developer, UPI, currency..." value={search} onChange={event=>setSearch(event.target.value)}/><select className="field w-auto min-w-44" value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}><option value="ALL">All statuses</option>{['REQUESTED','APPROVED','PROCESSING','PAID','REJECTED','FAILED','CANCELLED'].map(value=><option key={value}>{value}</option>)}</select></div>{filtered.length ? <><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-4">Requested</th>{admin && <th>Developer</th>}<th>Amount</th><th>Payout details</th><th>Status</th>{admin && <th></th>}</tr></thead><tbody>{rows.map(item => <tr className="border-t" key={item.id}><td className="p-4">{formatDate(item.requestedAt)}</td>{admin && <td>{item.developer?.user.fullName}<p className="text-xs text-slate-500">{item.developer?.user.email}</p></td>}<td>{item.amount} {item.currency}</td><td>{item.upiId ? item.upiId : <><span className="font-medium text-red-600">Missing UPI ID</span><p className="mt-1 max-w-48 text-xs text-slate-500">Reject this request and ask the developer to submit it again.</p></>}</td><td><Badge tone={statusTone(item.status) as never}>{item.status}</Badge></td>{admin && <td className="space-x-1 pr-4 text-right">
        {item.status === 'PAID' && (
          <PaymentProof key={item.id} withdrawal={item} onUpload={paymentProof =>
            setItems(current => current.map(w => w.id === item.id ? { ...w, paymentProof } : w))
          } />
        )}
        {item.status === 'REQUESTED' && <button className="btn-primary" disabled={!item.upiId} title={!item.upiId ? 'UPI ID is required' : undefined} onClick={() => void action(item.id, 'approve')}>Approve</button>}
        {item.status === 'APPROVED' && <button className="btn-secondary" disabled={!item.upiId} title={!item.upiId ? 'UPI ID is required' : undefined} onClick={() => void action(item.id, 'processing')}>Processing</button>}
        {item.status === 'PROCESSING' && <button className="btn-primary" disabled={!item.upiId} title={!item.upiId ? 'UPI ID is required' : undefined} onClick={() => void action(item.id, 'mark-paid')}>Mark paid</button>}
        {['REQUESTED','APPROVED','PROCESSING'].includes(item.status) && <button className="btn-secondary" onClick={() => void action(item.id, 'reject')}>Reject</button>}
      </td>}</tr>)}</tbody></table></div><TablePagination page={page} pageSize={10} total={filtered.length} onPageChange={setPage}/></> : <EmptyState title="No withdrawals" text="No withdrawal records match the current search and status."/>}</div>
  </>;
}
