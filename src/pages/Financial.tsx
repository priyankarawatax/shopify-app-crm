import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiClientError } from '../lib/api';
import { Badge, EmptyState, Modal, PageHeader, StatCard, statusTone } from '../components/UI';
import { TablePagination } from '../components/TablePagination';

type WalletData = {
  balances: Record<string, number>;
  pending: { currency: string; _sum: { amount: string | null } }[];
  verified: { currency: string; _sum: { amount: string | null } }[];
  total: { currency: string; _sum: { amount: string | null } }[];
  entries: { id: string; type: string; amount: string; currency: string; description: string; createdAt: string }[];
};

type Subscription = {
  id: string;
  status: string;
  planName?: string | null;
  billingAmount?: string | null;
  currency?: string | null;
  billingInterval?: string | null;
  trialEndsAt?: string | null;
  currentPeriodEnd?: string | null;
  lastVerifiedAt?: string | null;
  lastSyncedAt?: string | null;
};

type Installation = {
  id: string;
  status: string;
  installedAt?: string | null;
  uninstalledAt?: string | null;
  lastVerifiedAt?: string | null;
  lastSyncedAt?: string | null;
  syncError?: string | null;
  rejectionReason?: string | null;
  app: { id: string; name: string; slug: string };
  store: { id: string; shopDomain: string; displayName?: string | null };
  subscriptions: Subscription[];
};

const dateTime = (value?: string | null) => value
  ? new Date(value).toLocaleString()
  : '—';

const installationTone = (status: string): 'green' | 'red' | 'amber' | 'slate' => {
  if (status === 'ACTIVE') return 'green';
  if (status === 'UNINSTALLED' || status === 'SYNC_FAILED' || status === 'REJECTED') return 'red';
  if (status === 'UNKNOWN' || status === 'PENDING') return 'amber';
  return 'slate';
};

const installationLabel = (status: string) => ({ PENDING: 'AWAITING ADMIN APPROVAL', ACTIVE: 'ADMIN APPROVED', REJECTED: 'ADMIN REJECTED' }[status] || status.replaceAll('_', ' '));

const subscriptionTone = (status?: string): 'green' | 'red' | 'amber' | 'blue' | 'slate' => {
  if (status === 'ACTIVE_PAID') return 'green';
  if (status === 'FREE') return 'blue';
  if (status === 'TRIAL') return 'amber';
  if (status === 'CANCELLED' || status === 'EXPIRED') return 'red';
  return 'slate';
};

function InstalledApps() {
  const [items, setItems] = useState<Installation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [page,setPage]=useState(1);
  const [claimOpen,setClaimOpen]=useState(false);
  const [claiming,setClaiming]=useState(false);
  const [stores,setStores]=useState<{id:string;shopDomain:string;displayName?:string|null}[]>([]);
  const [apps,setApps]=useState<{id:string;name:string;slug:string}[]>([]);
  const [claim,setClaim]=useState({storeDomain:'',appId:''});

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api<{ items: Installation[] }>('/developer/installations');
      setItems(response.items);
    } catch (loadError) {
      setError(loadError instanceof ApiClientError ? loadError.message : 'Unable to load installed apps.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openClaim=async()=>{try{const[storeResponse,appResponse]=await Promise.all([api<{items:{id:string;shopDomain:string;displayName?:string|null}[]}>('/developer/stores?page=1&pageSize=50'),api<{items:{id:string;name:string;slug:string}[]}>('/developer/apps')]);setStores(storeResponse.items);setApps(appResponse.items);setClaim({storeDomain:storeResponse.items[0]?.shopDomain||'',appId:appResponse.items[0]?.id||''});setClaimOpen(true)}catch(claimError){toast.error(claimError instanceof ApiClientError?claimError.message:'Unable to load stores and apps')}};
  const submitClaim=async(event:React.FormEvent)=>{event.preventDefault();setClaiming(true);try{await api('/developer/installations',{method:'POST',body:JSON.stringify(claim)});toast.success('Installation submitted for admin review');setClaimOpen(false);await load()}catch(claimError){toast.error(claimError instanceof ApiClientError?claimError.message:'Unable to submit installation')}finally{setClaiming(false)}};

  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((item) => {
      const matchesStatus = status === 'ALL' || item.status === status;
      const matchesSearch = !term || [
        item.app.name,
        item.app.slug,
        item.store.displayName,
        item.store.shopDomain,
        item.subscriptions[0]?.planName,
      ].some((value) => value?.toLowerCase().includes(term));
      return matchesStatus && matchesSearch;
    });
  }, [items, search, status]);
  useEffect(()=>setPage(1),[search,status]);
  const visibleItems=filteredItems.slice((page-1)*10,page*10);

  const activeCount = items.filter((item) => item.status === 'ACTIVE').length;
  const paidCount = items.filter((item) => item.subscriptions[0]?.status === 'ACTIVE_PAID').length;
  const pendingCount = items.filter((item) => item.status === 'PENDING').length;

  return (
    <>
      <PageHeader
        title="Installed Apps"
        description="Submit installed apps for administrator verification."
        action={(
          <button className="btn-primary inline-flex items-center gap-2" onClick={() => void openClaim()}>
            <Plus size={15} /> Add installed app
          </button>
        )}
      />

      <div className="mb-6 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
        <p className="font-semibold">How app approval and commission work</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-blue-900">
          <li>You submit the app installed on your registered store.</li>
          <li>An administrator manually checks and approves the installation.</li>
          <li>After approval, verified historical and future paid transactions become eligible for commission. Pending claims do not earn commission.</li>
        </ol>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total Installations" value={loading ? '—' : items.length} />
        <StatCard label="Active Installs" value={loading ? '—' : activeCount} />
        <StatCard label="Active Paid Plans" value={loading ? '—' : paidCount} />
        <StatCard label="Pending Review" value={loading ? '—' : pendingCount} />
      </div>

      <div className="card">
        <div className="flex flex-wrap gap-3 border-b p-4">
          <input
            className="field min-w-64 max-w-sm"
            placeholder="Search app, store, or plan…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <select className="field w-auto min-w-44" value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="PENDING">Awaiting admin approval</option>
            <option value="REJECTED">Rejected</option>
            <option value="UNINSTALLED">Uninstalled</option>
            <option value="SYNC_FAILED">Sync failed</option>
            <option value="UNKNOWN">Unknown</option>
          </select>
        </div>

        {error ? (
          <div className="p-6">
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <p className="font-semibold">Installed apps could not be loaded.</p>
              <p className="mt-1">{error}</p>
              <button className="mt-3 font-semibold underline" onClick={() => void load()}>Try again</button>
            </div>
          </div>
        ) : loading ? (
          <div className="space-y-3 p-5" aria-label="Loading installed apps">
            {[1, 2, 3].map((row) => <div className="h-16 animate-pulse rounded-lg bg-slate-100" key={row} />)}
          </div>
        ) : !items.length ? (
          <EmptyState
            title="No app installations submitted"
            text="Add an app installed on one of your registered stores. It will remain pending until an administrator verifies it."
          />
        ) : !filteredItems.length ? (
          <EmptyState title="No matching installations" text="Change the search text or status filter." />
        ) : (
          <><div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="p-4">App</th>
                  <th>Store</th>
                  <th>Approval status</th>
                  <th>Current plan</th>
                  <th>Billing</th>
                  <th>Last verified</th>
                </tr>
              </thead>
              <tbody>
                {visibleItems.map((installation) => {
                  const subscription = installation.subscriptions[0];
                  const verificationDate = subscription?.lastVerifiedAt || installation.lastVerifiedAt;
                  return (
                    <tr className="border-t align-top" key={installation.id}>
                      <td className="p-4">
                        <p className="font-semibold">{installation.app.name}</p>
                        <p className="mt-1 text-xs text-slate-500">{installation.app.slug}</p>
                      </td>
                      <td className="py-4 pr-4">
                        <p className="font-medium">{installation.store.displayName || installation.store.shopDomain}</p>
                        {installation.store.displayName && (
                          <p className="mt-1 text-xs text-slate-500">{installation.store.shopDomain}</p>
                        )}
                      </td>
                      <td className="py-4 pr-4">
                        <Badge tone={installationTone(installation.status)}>{installationLabel(installation.status)}</Badge>
                        {installation.status==='PENDING'&&<p className="mt-2 max-w-64 text-xs font-medium text-amber-700">Admin verification is pending. After approval, verified past and future payments will be checked for commission.</p>}
                        {installation.status==='ACTIVE'&&<p className="mt-2 max-w-64 text-xs font-medium text-emerald-700">Approved by admin. Verified historical and future paid transactions are commission eligible.</p>}
                        {installation.status==='REJECTED'&&<p className="mt-2 max-w-64 text-xs font-medium text-red-700">Not approved by admin.{installation.rejectionReason?` Reason: ${installation.rejectionReason}`:''}</p>}
                        {installation.status==='UNINSTALLED'&&<p className="mt-2 text-xs text-slate-500">Uninstalled {dateTime(installation.uninstalledAt)}</p>}
                        {installation.syncError && <p className="mt-1 max-w-60 text-xs text-red-700">{installation.syncError}</p>}
                      </td>
                      <td className="py-4 pr-4">
                        {subscription ? (
                          <>
                            <p className="font-medium">{subscription.planName || 'Unnamed plan'}</p>
                            <div className="mt-2">
                              <Badge tone={subscriptionTone(subscription.status)}>
                                {subscription.status.replaceAll('_', ' ')}
                              </Badge>
                            </div>
                            {subscription.status === 'TRIAL' && subscription.trialEndsAt && (
                              <p className="mt-2 text-xs text-slate-500">Trial ends {dateTime(subscription.trialEndsAt)}</p>
                            )}
                          </>
                        ) : <span className="text-slate-500">{installation.status==='PENDING'?'Available after admin approval':'No verified plan'}</span>}
                      </td>
                      <td className="py-4 pr-4">
                        {subscription?.billingAmount && subscription.currency ? (
                          <>
                            <p className="font-semibold">{Number(subscription.billingAmount).toFixed(2)} {subscription.currency}</p>
                            <p className="mt-1 text-xs text-slate-500">per {subscription.billingInterval || 'billing period'}</p>
                          </>
                        ) : <span className="text-slate-500">—</span>}
                      </td>
                      <td className="py-4 pr-4">
                        {installation.status==='PENDING'?<p className="text-xs font-medium text-amber-700">Waiting for admin review</p>:<><p>{dateTime(verificationDate)}</p><p className="mt-1 text-xs text-slate-500">Synced {dateTime(installation.lastSyncedAt)}</p></>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div><TablePagination page={page} pageSize={10} total={filteredItems.length} onPageChange={setPage}/></>
        )}
      </div>
      {claimOpen&&<Modal title="Add installed app" onClose={()=>setClaimOpen(false)}><form className="space-y-4" onSubmit={submitClaim}>
        {!stores.length?<p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">Add a Shopify store before submitting an installed app.</p>:<label className="block"><span className="label">Store</span><select className="field" value={claim.storeDomain} onChange={event=>setClaim({...claim,storeDomain:event.target.value})} required>{stores.map(store=><option value={store.shopDomain} key={store.shopDomain}>{store.displayName?`${store.displayName} — `:''}{store.shopDomain}</option>)}</select></label>}
        {!apps.length?<p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">No active Shopify apps are available.</p>:<label className="block"><span className="label">Installed app</span><select className="field" value={claim.appId} onChange={event=>setClaim({...claim,appId:event.target.value})} required>{apps.map(app=><option value={app.id} key={app.id}>{app.name}</option>)}</select></label>}
        <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">The claim will remain pending until an administrator manually verifies the installation.</p>
        <button className="btn-primary w-full" disabled={claiming||!stores.length||!apps.length}>{claiming?'Submitting...':'Submit for review'}</button>
      </form></Modal>}
    </>
  );
}

function Wallet() {
  const [data, setData] = useState<WalletData | null>(null);
  const [search,setSearch]=useState('');
  const [page,setPage]=useState(1);

  useEffect(() => {
    void api<WalletData>('/developer/wallet').then(setData);
  }, []);

  const sums = (rows: WalletData['pending']) => rows
    .map((row) => `${Number(row._sum.amount || 0).toFixed(2)} ${row.currency}`)
    .join(' · ') || '0.00';
  const available = data
    ? Object.entries(data.balances).map(([currency, value]) => `${value.toFixed(2)} ${currency}`).join(' · ') || '0.00'
    : '—';

  const filteredEntries=useMemo(()=>{const term=search.trim().toLowerCase();return (data?.entries||[]).filter(entry=>!term||[entry.description,entry.type,entry.currency,entry.amount].some(value=>value.toLowerCase().includes(term)))},[data,search]);
  useEffect(()=>setPage(1),[search]);
  const visibleEntries=filteredEntries.slice((page-1)*10,page*10);

  return (
    <>
      <PageHeader title="Wallet" description="Immutable, currency-separated balances from verified commission records." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Pending Earnings" value={data ? sums(data.pending) : '—'} />
        <StatCard label="Verified on Hold" value={data ? sums(data.verified) : '—'} />
        <StatCard label="Available Balance" value={available} />
      </div>
      <div className="card">
        <div className="border-b p-4"><input className="field max-w-sm" placeholder="Search description, type, currency..." value={search} onChange={event=>setSearch(event.target.value)}/></div>
        {filteredEntries.length ? (
          <><div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="p-4">Date</th><th>Description</th><th>Type</th><th>Amount</th></tr>
              </thead>
              <tbody>
                {visibleEntries.map((entry) => (
                  <tr className="border-t" key={entry.id}>
                    <td className="p-4">{new Date(entry.createdAt).toLocaleDateString()}</td>
                    <td>{entry.description}</td>
                    <td><Badge tone={statusTone(entry.type) as never}>{entry.type.replaceAll('_', ' ')}</Badge></td>
                    <td className={Number(entry.amount) < 0 ? 'text-red-700' : 'text-emerald-700'}>
                      {entry.amount} {entry.currency}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div><TablePagination page={page} pageSize={10} total={filteredEntries.length} onPageChange={setPage}/></>
        ) : (
          <EmptyState title="No wallet transactions" text="A ledger credit is created only when a verified commission completes its payout hold period." />
        )}
      </div>
    </>
  );
}

export function Financial({ kind }: { kind: 'commissions' | 'wallet' | 'withdrawals' | 'installed-apps' }) {
  if (kind === 'installed-apps') return <InstalledApps />;
  if (kind === 'wallet') return <Wallet />;
  const title = kind === 'commissions' ? 'Commissions' : 'Withdrawals';
  return (
    <>
      <PageHeader title={title} />
      <div className="card">
        <EmptyState title={`No ${title.toLowerCase()} yet`} text="Only verified synchronized records are displayed." />
      </div>
    </>
  );
}

