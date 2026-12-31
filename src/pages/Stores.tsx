import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Pencil } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { api, ApiClientError } from '../lib/api';
import { Badge, EmptyState, Modal, PageHeader, statusTone } from '../components/UI';
import { ExcelButton } from '../components/ExcelButton';
import { dateValue, downloadExcel } from '../lib/excel';

type StoreItem = {
  id: string;
  shopDomain: string;
  displayName?: string;
  notes?: string;
  createdAt: string;
  referral?: { status: string; rejectionReason?: string };
  developer?: { user: { fullName: string; username: string } };
  installations?: {
    id: string;
    status: string;
    lastVerifiedAt?: string;
    app: { name: string; integrationStatus?: string };
    subscriptions?: {
      status: string;
      planName?: string;
      billingAmount?: string;
      currency?: string;
      billingInterval?: string;
      lastVerifiedAt?: string;
    }[];
  }[];
  _count?: { installations: number };
};

type Pagination = { page: number; pageSize: number; total: number; pages: number };
type StoreResponse = { items: StoreItem[]; pagination: Pagination };

export function Stores() {
  const { user } = useAuth();
  const admin = user?.role === 'ADMIN';
  const [items, setItems] = useState<StoreItem[]>([]);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [pagination, setPagination] = useState<Pagination>({ page: 1, pageSize: 10, total: 0, pages: 0 });
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');
  const [editingStore, setEditingStore] = useState<StoreItem | null>(null);
  const [savingDomain, setSavingDomain] = useState(false);
  const [domainError, setDomainError] = useState('');
  const [form, setForm] = useState({ shopDomain: '', displayName: '', notes: '' });

  const load = async (targetPage = page) => {
    setLoading(true);
    try {
      const path = admin ? '/admin/stores' : '/developer/stores';
      const response = await api<StoreResponse>(`${path}?page=${targetPage}&pageSize=${pageSize}&search=${encodeURIComponent(search)}`);
      setItems(response.items);
      setPagination(response.pagination);
      if (response.pagination.pages > 0 && targetPage > response.pagination.pages) {
        setPage(response.pagination.pages);
      }
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : 'Unable to load stores');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // load changes whenever the selected page, size, or portal role changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [admin, page, pageSize, search]);

  const updateDomain = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingStore || savingDomain) return;
    const shopDomain = String(new FormData(event.currentTarget).get('shopDomain')).trim();
    setDomainError('');
    setSavingDomain(true);
    try {
      const updated = await api<{ shopDomain: string }>(`/admin/stores/${editingStore.id}/domain`, {
        method: 'PATCH',
        body: JSON.stringify({ currentDomain: editingStore.shopDomain, shopDomain }),
      });
      setEditingStore(null);
      toast.success(`Store domain updated to ${updated.shopDomain}`);
      await load();
    } catch (error) {
      setDomainError(error instanceof ApiClientError
        ? error.details?.shopDomain?.[0] || error.message
        : 'Unable to update the store domain.');
    } finally {
      setSavingDomain(false);
    }
  };

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    if (adding) return;
    setAddError('');
    setAdding(true);
    try {
      await api('/developer/stores', { method: 'POST', body: JSON.stringify(form) });
      toast.success('Store added and referral approved');
      setOpen(false);
      setForm({ shopDomain: '', displayName: '', notes: '' });
      setPage(1);
      await load(1);
    } catch (error) {
      setAddError(error instanceof ApiClientError
        ? error.details?.shopDomain?.[0] || error.message
        : 'Unable to add store. Please try again.');
    } finally {
      setAdding(false);
    }
  };
  const download=async()=>{const all:StoreItem[]=[];for(let current=1;;current++){const response=await api<StoreResponse>(`/admin/stores?page=${current}&pageSize=50&search=${encodeURIComponent(search)}`);all.push(...response.items);if(current>=response.pagination.pages)break;}downloadExcel('shopify-stores','Shopify Stores',all.map(store=>({ID:store.id,'Store Name':store.displayName||'',Domain:store.shopDomain,Developer:store.developer?.user.fullName||'',Username:store.developer?.user.username||'',Submitted:dateValue(store.createdAt),'Referral Status':store.referral?.status||'UNKNOWN','Installed Apps':store.installations?.map(item=>item.app.name).join(', ')||'','Installation Count':store._count?.installations||0,Notes:store.notes||''})))};

  return (
    <>
      <PageHeader
        title={admin ? 'Shopify Stores' : 'My Stores'}
        description={admin ? 'All developer-submitted Shopify stores.' : 'Register client stores for automatic referral attribution.'}
        action={admin?<ExcelButton onDownload={download}/>:<button className="btn-primary" onClick={() => setOpen(true)}>Add store</button>}
      />
      <div className="card">
        <div className="border-b p-4"><input className="field max-w-sm" placeholder={admin ? 'Search store or developer...' : 'Search store name or domain...'} value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }}/></div>
        {loading ? (
          <div className="space-y-3 p-5" aria-label="Loading stores">
            {[1, 2, 3].map((row) => <div className="h-14 animate-pulse rounded-lg bg-slate-100" key={row} />)}
          </div>
        ) : items.length ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="p-4">Store</th>
                    {admin && <th>Developer</th>}
                    <th>Submitted</th>
                    {!admin && <th>Referral</th>}
                    <th>Apps &amp; active plans</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((store) => (
                    <tr className="border-t" key={store.id}>
                      <td className="p-4">
                        <p className="font-semibold">{store.displayName || store.shopDomain}</p>
                        {store.displayName && <p className="text-xs text-slate-500">{store.shopDomain}</p>}
                        {admin && (
                          <button
                            type="button"
                            className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline"
                            aria-label={`Edit domain for ${store.shopDomain}`}
                            onClick={() => {
                              setDomainError('');
                              setEditingStore(store);
                            }}
                          >
                            <Pencil size={13} aria-hidden="true" /> Edit domain
                          </button>
                        )}
                      </td>
                      {admin && (
                        <td>
                          {store.developer?.user.fullName}
                          <p className="text-xs text-slate-500">@{store.developer?.user.username}</p>
                        </td>
                      )}
                      <td>{new Date(store.createdAt).toLocaleDateString()}</td>
                      {!admin && (
                        <td>
                          <Badge tone={statusTone(store.referral?.status || 'UNKNOWN') as never}>
                            {store.referral?.status || 'UNKNOWN'}
                          </Badge>
                        </td>
                      )}
                      <td className="min-w-56">
                        {store.installations?.length ? store.installations.map((installation) => {
                          const subscription = installation.subscriptions?.[0];
                          const active = subscription?.status === 'ACTIVE_PAID'
                            || subscription?.status === 'FREE'
                            || subscription?.status === 'TRIAL';
                          return (
                            <div className="mb-1" key={installation.id}>
                              <span className="font-medium">{installation.app.name}</span>
                              {' · '}
                              {active
                                ? (subscription?.planName || subscription?.status)
                                : installation.status === 'UNINSTALLED'
                                  ? 'Uninstalled'
                                  : installation.status === 'SYNC_FAILED'
                                    ? 'Sync failed'
                                    : 'Plan unknown'}
                              {subscription?.status === 'ACTIVE_PAID' && subscription.billingAmount && (
                                <> · {subscription.billingAmount} {subscription.currency}/{subscription.billingInterval || 'period'}</>
                              )}
                              {subscription?.lastVerifiedAt && (
                                <span className="block text-xs text-slate-500">
                                  Verified {new Date(subscription.lastVerifiedAt).toLocaleString()}
                                </span>
                              )}
                            </div>
                          );
                        }) : <span className="text-sm text-slate-500">No verified app plans yet</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm">
              <p className="text-slate-500">
                Showing {(pagination.page - 1) * pagination.pageSize + 1}–{Math.min(pagination.page * pagination.pageSize, pagination.total)} of {pagination.total} stores
              </p>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-slate-500">
                  Per page
                  <select
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-slate-700"
                    value={pageSize}
                    onChange={(event) => { setPageSize(Number(event.target.value)); setPage(1); }}
                  >
                    <option value={10}>10</option>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                  </select>
                </label>
                <button className="btn-secondary" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>
                  Previous
                </button>
                <span className="min-w-24 text-center font-medium">
                  Page {pagination.page} of {Math.max(1, pagination.pages)}
                </span>
                <button
                  className="btn-secondary"
                  disabled={page >= pagination.pages}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        ) : (
          <EmptyState
            title="No stores registered"
            text={admin ? 'Developer store submissions will appear here.' : 'Add a client’s Shopify domain to create an approved referral.'}
          />
        )}
      </div>

      {admin && editingStore && (
        <Modal title="Edit store domain" onClose={() => !savingDomain && setEditingStore(null)}>
          <form className="space-y-4" onSubmit={updateDomain}>
            <div className="text-sm text-slate-600">
              <p>{editingStore.developer?.user.fullName}</p>
              <p className="break-all">Current domain: <strong>{editingStore.shopDomain}</strong></p>
            </div>
            <label className="block">
              <span className="label">New Shopify domain</span>
              <input
                autoFocus
                name="shopDomain"
                className="field"
                placeholder="your-store.myshopify.com"
                autoComplete="off"
                disabled={savingDomain}
                maxLength={300}
                required
                onChange={() => setDomainError('')}
              />
              <span className="mt-1 block text-xs text-slate-500">
                Enter the permanent .myshopify.com domain for this same store.
                Its referral, installations and billing records will follow the new domain.
              </span>
            </label>
            {domainError && <p role="alert" className="text-sm text-red-700">{domainError}</p>}
            <div className="flex justify-end gap-3">
              <button type="button" className="btn-secondary" disabled={savingDomain}
                onClick={() => setEditingStore(null)}>Cancel</button>
              <button className="btn-primary" disabled={savingDomain}>
                {savingDomain ? 'Saving…' : 'Save domain'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {open && (
        <Modal title="Register Shopify store" onClose={() => {
          if (adding) return;
          setAddError('');
          setOpen(false);
        }}>
          <form className="space-y-4" onSubmit={create}>
            <label className="block">
              <span className="label">Shopify store domain</span>
              <input
                className="field"
                placeholder="your-store.myshopify.com"
                value={form.shopDomain}
                disabled={adding}
                aria-describedby={addError ? 'add-store-error' : undefined}
                onChange={(event) => {
                  setAddError('');
                  setForm({ ...form, shopDomain: event.target.value });
                }}
                required
              />
              {addError && <span id="add-store-error" role="alert" className="mt-2 block text-sm text-red-700">{addError}</span>}
              <span className="mt-1 block text-xs text-slate-500">Enter the permanent Shopify domain ending in <strong>.myshopify.com</strong>. Do not enter a custom storefront domain.</span>
            </label>
            <label className="block">
              <span className="label">Display name (optional)</span>
              <input className="field" value={form.displayName} onChange={(event) => setForm({ ...form, displayName: event.target.value })} />
            </label>
            <label className="block">
              <span className="label">Notes (optional)</span>
              <textarea className="field min-h-24" value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
            </label>
            <div className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">
              The store is automatically attributed to your developer account. The same .myshopify.com domain cannot be claimed by another developer. Installation and subscription status are verified separately.
            </div>
            <button className="btn-primary w-full" disabled={adding}>{adding ? 'Adding store…' : 'Submit store'}</button>
          </form>
        </Modal>
      )}
    </>
  );
}
