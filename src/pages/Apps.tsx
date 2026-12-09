import { useEffect, useState } from 'react';
import { Copy, KeyRound, Pencil, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiClientError } from '../lib/api';
import { Badge, EmptyState, Modal, PageHeader } from '../components/UI';
import { ExcelButton } from '../components/ExcelButton';
import { dateValue, downloadExcel } from '../lib/excel';

type App = {
  id: string;
  name: string;
  slug: string;
  clientId?: string | null;
  appStoreUrl?: string | null;
  connectorBaseUrl?: string | null;
  defaultCommissionPercentage: string;
  isActive: boolean;
  integrationStatus: string;
  lastSyncedAt?: string | null;
  lastIntegrationError?: string | null;
  _count: { installations: number; integrationEvents: number };
  installations: { id: string }[];
  integrationCredentials: { keyId: string; validFrom: string; expiresAt?: string | null }[];
  syncJobs: { status: string; lastError?: string | null }[];
};

type GeneratedCredential = { appId:string; appName:string; keyId:string; secret:string; warning:string };

const initial = {
  name: '',
  slug: '',
  clientId: '',
  appStoreUrl: '',
  connectorBaseUrl: '',
  defaultCommissionPercentage: 20,
  isActive: true,
};

type AppForm = typeof initial;
type Field = keyof AppForm;

const fields: { label: string; key: Field; type?: string; required?: boolean }[] = [
  { label: 'App name', key: 'name', required: true },
  { label: 'App slug', key: 'slug', required: true },
  { label: 'Shopify app client ID (optional)', key: 'clientId' },
  { label: 'App Store URL (optional)', key: 'appStoreUrl', type: 'url' },
  { label: 'Connector base URL (optional)', key: 'connectorBaseUrl', type: 'url' },
];

export function Apps() {
  const [items, setItems] = useState<App[]>([]);
  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<AppForm>(initial);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [credential,setCredential]=useState<GeneratedCredential|null>(null);
  const [generatingId,setGeneratingId]=useState<string|null>(null);
  const [syncingId,setSyncingId]=useState<string|null>(null);

  const load = () => api<{ items: App[] }>('/admin/apps').then((response) => setItems(response.items));

  const copyAppId = async (appId: string) => {
    await navigator.clipboard.writeText(appId);
    toast.success('CRM App ID copied');
  };

  const copy=async(value:string,label:string)=>{await navigator.clipboard.writeText(value);toast.success(`${label} copied`)};
  const generateCredential=async(app:App)=>{if(app.integrationCredentials.length&&!window.confirm('Generate a new credential? Existing active credentials will continue to work until revoked.'))return;setGeneratingId(app.id);try{const response=await api<Omit<GeneratedCredential,'appName'>>(`/admin/integrations/${app.id}/credentials`,{method:'POST',body:JSON.stringify({})});setCredential({...response,appName:app.name});toast.success('Integration credential generated');await load()}catch(error){toast.error(error instanceof ApiClientError?error.message:'Unable to generate credential')}finally{setGeneratingId(null)}};
  const sync=async(appId:string)=>{setSyncingId(appId);try{await api('/admin/integrations/sync',{method:'POST',body:JSON.stringify({appId})});toast.success('Synchronization completed');await load()}catch(error){toast.error(error instanceof ApiClientError?error.message:'Unable to synchronize app')}finally{setSyncingId(null)}};

  useEffect(() => {
    void load();
  }, []);

  const resetDialog = () => {
    setOpen(false);
    setEditingId(null);
    setForm(initial);
    setErrors({});
    setFormError('');
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(initial);
    setErrors({});
    setFormError('');
    setOpen(true);
  };

  const openEdit = (app: App) => {
    setEditingId(app.id);
    setForm({
      name: app.name,
      slug: app.slug,
      clientId: app.clientId ?? '',
      appStoreUrl: app.appStoreUrl ?? '',
      connectorBaseUrl: app.connectorBaseUrl ?? '',
      defaultCommissionPercentage: Number(app.defaultCommissionPercentage),
      isActive: app.isActive,
    });
    setErrors({});
    setFormError('');
    setOpen(true);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrors({});
    setFormError('');
    setSaving(true);

    try {
      const editing = Boolean(editingId);
      await api(editing ? `/admin/apps/${editingId}` : '/admin/apps', {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify({
          ...form,
          clientId: form.clientId || null,
          appStoreUrl: form.appStoreUrl || null,
          connectorBaseUrl: form.connectorBaseUrl || null,
        }),
      });
      toast.success(editing ? 'Shopify app updated' : 'Shopify app added');
      resetDialog();
      await load();
    } catch (error) {
      if (error instanceof ApiClientError) {
        const details = error.details || {};
        const fieldErrors = Object.fromEntries(
          Object.entries(details).filter(([, messages]) => Array.isArray(messages)),
        ) as Record<string, string[]>;
        setErrors(fieldErrors);
        const message = Object.keys(fieldErrors).length
          ? 'Please review the highlighted fields.'
          : error.message;
        setFormError(message);
        toast.error(message);
      } else {
        const message = editingId
          ? 'Unable to update app. Please try again.'
          : 'Unable to add app. Please try again.';
        setFormError(message);
        toast.error(message);
      }
    } finally {
      setSaving(false);
    }
  };
  const download=()=>downloadExcel('shopify-apps','Shopify Apps',items.map(app=>({'App ID':app.id,Name:app.name,Slug:app.slug,'Shopify Client ID':app.clientId||'','App Store URL':app.appStoreUrl||'','Connector URL':app.connectorBaseUrl||'','Commission %':Number(app.defaultCommissionPercentage),Active:app.isActive,'Integration Status':app.integrationStatus,'Active Installs':app.installations.length,Events:app._count.integrationEvents,'Active Key ID':app.integrationCredentials[0]?.keyId||'','Last Sync':dateValue(app.lastSyncedAt),'Last Error':app.lastIntegrationError||''})));

  return (
    <>
      <PageHeader
        title="Shopify Apps"
        description="Manage app catalog, credentials, connector health, and referral rates."
        action={<div className="flex flex-wrap gap-2"><ExcelButton onDownload={download}/><button className="btn-primary" onClick={openCreate}>Add app</button></div>}
      />
      <div className="card">
        {items.length ? (
          <div className="grid gap-4 p-4 xl:grid-cols-2">
            {items.map((app) => (
              <div className="rounded-xl border p-5" key={app.id}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold">{app.name}</h3>
                    <p className="mt-1 text-xs text-slate-500">{app.slug}</p>
                  </div>
                  <Badge tone={app.isActive ? 'green' : 'red'}>
                    {app.isActive ? 'ACTIVE' : 'INACTIVE'}
                  </Badge>
                </div>
                <p className="mt-5 text-2xl font-bold">
                  {Number(app.defaultCommissionPercentage).toFixed(2)}%
                </p>
                <p className="text-xs text-slate-500">Default recurring commission</p>
                <div className="mt-4 grid grid-cols-3 gap-3 rounded-lg border p-3 text-sm">
                  <div><p className="text-xs text-slate-500">Connection</p><Badge tone={app.integrationStatus==='CONNECTED'?'green':app.integrationStatus==='ERROR'?'red':'slate'}>{app.integrationStatus.replaceAll('_',' ')}</Badge></div>
                  <div><p className="text-xs text-slate-500">Active installs</p><p className="mt-1 font-bold">{app.installations.length}</p></div>
                  <div><p className="text-xs text-slate-500">Events</p><p className="mt-1 font-bold">{app._count.integrationEvents}</p></div>
                </div>
                <div className="mt-3 text-xs text-slate-500">
                  <p>{app.integrationCredentials.length?`Active key: ${app.integrationCredentials[0].keyId}`:'No integration credential'}</p>
                  <p className="mt-1">Last sync: {app.lastSyncedAt?new Date(app.lastSyncedAt).toLocaleString():'Never'}</p>
                  <p className="mt-1 truncate" title={app.clientId||undefined}>Shopify client ID: {app.clientId||'Not configured'}</p>
                </div>
                {app.lastIntegrationError&&<p className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">{app.lastIntegrationError}</p>}
                <div className="mt-4 rounded-lg bg-slate-50 p-3">
                  <p className="text-xs font-medium text-slate-500">CRM App ID</p>
                  <div className="mt-1 flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate text-xs text-slate-700" title={app.id}>{app.id}</code>
                    <button className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800" type="button" onClick={() => void copyAppId(app.id)} aria-label={`Copy ${app.name} CRM App ID`} title="Copy App ID">
                      <Copy size={15} />
                    </button>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button className="btn-primary inline-flex items-center gap-2" disabled={generatingId===app.id} onClick={()=>void generateCredential(app)}><KeyRound size={15}/>{generatingId===app.id?'Generating...':app.integrationCredentials.length?'New credential':'Generate credentials'}</button>
                  <button className="btn-secondary inline-flex items-center gap-2" disabled={syncingId===app.id||!app.clientId} onClick={()=>void sync(app.id)} title={!app.clientId?'Configure the Shopify app client ID first':undefined}><RefreshCw size={15}/>{syncingId===app.id?'Syncing...':'Sync Shopify'}</button>
                  <button className="btn-secondary inline-flex items-center gap-2" onClick={() => openEdit(app)}><Pencil size={15} /> Edit app</button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            title="No apps configured"
            text="Add your Shopify apps to the catalog. App names are never hardcoded."
          />
        )}
      </div>

      {open && (
        <Modal title={editingId ? 'Edit Shopify app' : 'Add Shopify app'} onClose={resetDialog}>
          <form className="space-y-4" onSubmit={save}>
            {formError && (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                {formError}
              </div>
            )}
            {fields.map(({ label, key, type, required }) => (
              <label className="block" key={key}>
                <span className="label">{label}</span>
                <input
                  className={`field ${errors[key] ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20' : ''}`}
                  type={type || 'text'}
                  value={String(form[key])}
                  onChange={(event) => {
                    setForm({ ...form, [key]: event.target.value });
                    if (errors[key]) setErrors({ ...errors, [key]: [] });
                  }}
                  required={required}
                />
                {errors[key] && <span className="mt-1 block text-xs text-red-600">{errors[key][0]}</span>}
              </label>
            ))}
            <label className="block">
              <span className="label">Default commission percentage</span>
              <input
                className={`field ${errors.defaultCommissionPercentage ? 'border-red-500' : ''}`}
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={form.defaultCommissionPercentage}
                onChange={(event) => setForm({ ...form, defaultCommissionPercentage: Number(event.target.value) })}
              />
              {errors.defaultCommissionPercentage && (
                <span className="mt-1 block text-xs text-red-600">{errors.defaultCommissionPercentage[0]}</span>
              )}
            </label>
            <label className="flex items-center gap-3 rounded-lg border p-3 text-sm font-medium">
              <input
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                type="checkbox"
                checked={form.isActive}
                onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
              />
              App is active
            </label>
            <button className="btn-primary w-full" disabled={saving}>
              {saving ? 'Saving...' : editingId ? 'Save changes' : 'Add app'}
            </button>
          </form>
        </Modal>
      )}
      {credential&&<Modal title={`${credential.appName} credentials`} onClose={()=>setCredential(null)}><div className="space-y-4">
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Copy and store this secret now. It will not be shown again after this window is closed.</div>
        <label className="block"><span className="label">CRM App ID</span><div className="flex gap-2"><input className="field font-mono text-xs" value={credential.appId} readOnly/><button className="btn-secondary" onClick={()=>void copy(credential.appId,'App ID')} aria-label="Copy App ID"><Copy size={16}/></button></div></label>
        <label className="block"><span className="label">Key ID</span><div className="flex gap-2"><input className="field font-mono text-xs" value={credential.keyId} readOnly/><button className="btn-secondary" onClick={()=>void copy(credential.keyId,'Key ID')} aria-label="Copy Key ID"><Copy size={16}/></button></div></label>
        <label className="block"><span className="label">Secret</span><div className="flex gap-2"><input className="field font-mono text-xs" value={credential.secret} readOnly/><button className="btn-secondary" onClick={()=>void copy(credential.secret,'Secret')} aria-label="Copy secret"><Copy size={16}/></button></div></label>
        <div className="rounded-lg bg-slate-950 p-3 text-xs text-slate-100"><pre className="overflow-x-auto whitespace-pre-wrap">{`REFERRAL_CRM_APP_ID="${credential.appId}"\nREFERRAL_CRM_KEY_ID="${credential.keyId}"\nREFERRAL_CRM_SECRET="${credential.secret}"`}</pre></div>
        <button className="btn-primary inline-flex w-full items-center justify-center gap-2" onClick={()=>void copy(`REFERRAL_CRM_APP_ID="${credential.appId}"\nREFERRAL_CRM_KEY_ID="${credential.keyId}"\nREFERRAL_CRM_SECRET="${credential.secret}"`,'Environment variables')}><Copy size={16}/>Copy environment variables</button>
      </div></Modal>}
    </>
  );
}
