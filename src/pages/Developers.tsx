import { useEffect, useState } from 'react';
import { Copy, EllipsisVertical, Eye, EyeOff, KeyRound, Power, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { api, ApiClientError } from '../lib/api';
import { Badge, EmptyState, Modal, PageHeader, statusTone } from '../components/UI';
import { ExcelButton } from '../components/ExcelButton';
import { dateValue, downloadExcel } from '../lib/excel';
import { TablePagination } from '../components/TablePagination';

type Dev = {
  id: string;
  companyName?: string;
  phone?: string;
  linkedinProfileUrl?: string;
  user: {
    id: string;
    fullName: string;
    username: string;
    email: string;
    status: 'ACTIVE' | 'INACTIVE';
    lastLoginAt?: string;
    createdAt: string;
  };
  _count: { stores: number };
};

const blank = {
  fullName: '',
  username: '',
  email: '',
  companyName: '',
  phone: '',
  linkedinProfileUrl: '',
  temporaryPassword: '',
  status: 'ACTIVE',
};

const labels: {
  label: string;
  key: keyof typeof blank;
  type?: string;
  required?: boolean;
}[] = [
  { label: 'Full name', key: 'fullName', required: true },
  { label: 'Username', key: 'username', required: true },
  { label: 'Email', key: 'email', type: 'email', required: true },
  { label: 'Company (optional)', key: 'companyName' },
  { label: 'Phone (optional)', key: 'phone', type: 'tel' },
  { label: 'LinkedIn profile (optional)', key: 'linkedinProfileUrl', type: 'url' },
  { label: 'Temporary password', key: 'temporaryPassword', type: 'password', required: true },
];

export function Developers() {
  const [items, setItems] = useState<Dev[]>([]);
  const [search, setSearch] = useState('');
  const [page,setPage]=useState(1);
  const [pagination,setPagination]=useState({page:1,pageSize:10,total:0,pages:0});
  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Dev | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [resetTarget,setResetTarget]=useState<Dev|null>(null);
  const [temporaryPassword,setTemporaryPassword]=useState('');
  const [showPassword,setShowPassword]=useState(false);
  const [resetting,setResetting]=useState(false);
  const [actionMenu,setActionMenu]=useState<{developerId:string;top:number;right:number}|null>(null);
  const [form, setForm] = useState({ ...blank });
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState('');

  const load = () => api<{ items: Dev[];pagination:typeof pagination }>(`/admin/developers?page=${page}&pageSize=10&search=${encodeURIComponent(search)}`)
    .then((response) => {setItems(response.items);setPagination(response.pagination)});

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search,page]);

  useEffect(() => {
    if (!actionMenu) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest('[data-developer-actions]')) setActionMenu(null);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActionMenu(null);
    };
    const closeMenu = () => setActionMenu(null);
    document.addEventListener('mousedown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('scroll', closeMenu, true);
    return () => {
      document.removeEventListener('mousedown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('resize', closeMenu);
      window.removeEventListener('scroll', closeMenu, true);
    };
  }, [actionMenu]);

  const toggleActionMenu = (event: React.MouseEvent<HTMLButtonElement>, developerId: string) => {
    if (actionMenu?.developerId === developerId) {
      setActionMenu(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const menuHeight = 132;
    const top = rect.bottom + menuHeight <= window.innerHeight - 8
      ? rect.bottom + 6
      : Math.max(8, rect.top - menuHeight - 6);
    setActionMenu({ developerId, top, right: Math.max(8, window.innerWidth - rect.right) });
  };

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setErrors({});
    setFormError('');
    try {
      await api('/admin/developers', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          companyName: form.companyName || null,
          phone: form.phone || null,
          linkedinProfileUrl: form.linkedinProfileUrl || null,
        }),
      });
      toast.success('Developer account created');
      setOpen(false);
      setForm({ ...blank });
      void load();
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
        const message = 'Unable to create account. Check the API response and server logs.';
        setFormError(message);
        toast.error(message);
      }
    }
  };

  const toggle = async (developer: Dev) => {
    try {
      await api(`/admin/developers/${developer.user.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: developer.user.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }),
      });
      toast.success('Account status updated');
      void load();
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : 'Unable to update account');
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api(`/admin/developers/${deleteTarget.user.id}`, { method: 'DELETE' });
      toast.success('Developer permanently deleted');
      setDeleteTarget(null);
      await load();
    } catch (error) {
      toast.error(error instanceof ApiClientError ? error.message : 'Unable to delete developer');
    } finally {
      setDeleting(false);
    }
  };

  const generatePassword=()=>{const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';const values=crypto.getRandomValues(new Uint32Array(18));const generated=Array.from(values,value=>alphabet[value%alphabet.length]).join('');setTemporaryPassword(`Aa1!${generated}`)};
  const resetPassword=async(event:React.FormEvent)=>{event.preventDefault();if(!resetTarget)return;setResetting(true);try{await api(`/admin/developers/${resetTarget.user.id}/reset-password`,{method:'POST',body:JSON.stringify({temporaryPassword})});toast.success('Temporary password set; existing sessions revoked');setResetTarget(null);setTemporaryPassword('');setShowPassword(false)}catch(error){toast.error(error instanceof ApiClientError?error.message:'Unable to reset password')}finally{setResetting(false)}};
  const copyPassword=async()=>{await navigator.clipboard.writeText(temporaryPassword);toast.success('Temporary password copied')};
  const download=async()=>{const all:Dev[]=[];for(let page=1;;page++){const response=await api<{items:Dev[];pagination:{pages:number}}>(`/admin/developers?page=${page}&pageSize=50&search=${encodeURIComponent(search)}`);all.push(...response.items);if(page>=response.pagination.pages)break;}downloadExcel('developers','Developers',all.map(developer=>({ID:developer.id,Name:developer.user.fullName,Username:developer.user.username,Email:developer.user.email,Company:developer.companyName||'',Phone:developer.phone||'',LinkedIn:developer.linkedinProfileUrl||'',Stores:developer._count.stores,Status:developer.user.status,'Last Login':dateValue(developer.user.lastLoginAt),Joined:dateValue(developer.user.createdAt)})))};

  return (
    <>
      <PageHeader
        title="Developers"
        description="Create accounts and manage referral partners."
        action={(<div className="flex flex-wrap gap-2"><ExcelButton onDownload={download}/><button className="btn-primary" onClick={() => {
            setErrors({});
            setFormError('');
            setOpen(true);
          }}>
            Add developer
          </button></div>)}
      />
      <div className="card">
        <div className="border-b p-4">
          <input
            className="field max-w-sm"
            placeholder="Search name, username, email…"
            value={search}
            onChange={(event) => {setSearch(event.target.value);setPage(1)}}
          />
        </div>
        {items.length ? (
          <><div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="p-4">Developer</th>
                  <th>Company</th>
                  <th>LinkedIn</th>
                  <th>Stores</th>
                  <th>Status</th>
                  <th>Joined</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {items.map((developer) => (
                  <tr className="border-t" key={developer.id}>
                    <td className="p-4">
                      <p className="font-semibold">{developer.user.fullName}</p>
                      <p className="text-xs text-slate-500">
                        @{developer.user.username} · {developer.user.email}
                      </p>
                    </td>
                    <td>{developer.companyName || '—'}</td>
                    <td>
                      {developer.linkedinProfileUrl ? (
                        <a
                          className="text-brand-600 hover:underline"
                          href={developer.linkedinProfileUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Profile
                        </a>
                      ) : '—'}
                    </td>
                    <td>{developer._count.stores}</td>
                    <td><Badge tone={statusTone(developer.user.status) as never}>{developer.user.status}</Badge></td>
                    <td>{new Date(developer.user.createdAt).toLocaleDateString()}</td>
                    <td className="pr-4 text-right">
                      <div className="flex justify-end" data-developer-actions>
                        <button
                          type="button"
                          className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                          aria-label={`Actions for ${developer.user.fullName}`}
                          aria-haspopup="menu"
                          aria-expanded={actionMenu?.developerId === developer.id}
                          onClick={(event) => toggleActionMenu(event, developer.id)}
                        >
                          <EllipsisVertical size={18} />
                        </button>
                        {actionMenu?.developerId === developer.id && (
                          <div
                            role="menu"
                            aria-label={`Actions for ${developer.user.fullName}`}
                            className="fixed z-50 w-48 overflow-hidden rounded-lg border border-slate-200 bg-white p-1 text-left shadow-lg"
                            style={{ top: actionMenu.top, right: actionMenu.right }}
                          >
                            <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-50" onClick={()=>{setActionMenu(null);void toggle(developer)}}>
                              <Power size={15}/>{developer.user.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                            </button>
                            <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-slate-700 hover:bg-slate-50" onClick={()=>{setActionMenu(null);setResetTarget(developer);setTemporaryPassword('');setShowPassword(false)}}>
                              <KeyRound size={15}/>Reset password
                            </button>
                            <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm text-red-700 hover:bg-red-50" onClick={()=>{setActionMenu(null);setDeleteTarget(developer)}}>
                              <Trash2 size={15}/>Delete
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div><TablePagination page={page} pageSize={10} total={pagination.total} onPageChange={setPage}/></>
        ) : (
          <EmptyState title="No developers found" text="Create the first developer account or change your search." />
        )}
      </div>

      {open && (
        <Modal title="Add developer" onClose={() => setOpen(false)}>
          <form onSubmit={create} className="space-y-4">
            {formError && (
              <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                {formError}
              </div>
            )}
            {labels.map(({ label, key, type, required }) => (
              <label key={key} className="block">
                <span className="label">{label}</span>
                <input
                  className={`field ${errors[key] ? 'border-red-500 focus:border-red-500 focus:ring-red-500/20' : ''}`}
                  type={type || 'text'}
                  value={form[key]}
                  onChange={(event) => {
                    setForm({ ...form, [key]: event.target.value });
                    if (errors[key]) setErrors({ ...errors, [key]: [] });
                  }}
                  required={required}
                />
                {errors[key] && <span className="mt-1 block text-xs text-red-600">{errors[key][0]}</span>}
              </label>
            ))}
            <p className="text-xs text-slate-500">
              Share the temporary password through an approved secure channel. It will never be displayed again.
            </p>
            <button className="btn-primary w-full">Create account</button>
          </form>
        </Modal>
      )}

      {deleteTarget && (
        <Modal title="Delete developer?" onClose={() => !deleting && setDeleteTarget(null)}>
          <div className="space-y-5">
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <p className="font-semibold">This action cannot be undone.</p>
              <p className="mt-1">
                <strong>{deleteTarget.user.fullName}</strong> and all associated stores, referrals,
                commissions, wallet entries, withdrawals, and login sessions will be permanently deleted.
              </p>
            </div>
            <div className="flex justify-end gap-3">
              <button className="btn-secondary" disabled={deleting} onClick={() => setDeleteTarget(null)}>
                Cancel
              </button>
              <button
                className="rounded-lg bg-red-600 px-4 py-2 font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={deleting}
                onClick={() => void remove()}
              >
                {deleting ? 'Deleting…' : 'Delete permanently'}
              </button>
            </div>
          </div>
        </Modal>
      )}
      {resetTarget&&<Modal title={`Reset password — ${resetTarget.user.fullName}`} onClose={()=>!resetting&&setResetTarget(null)}><form className="space-y-4" onSubmit={resetPassword}>
        <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Existing password cannot be viewed because it is securely hashed. Set a new temporary password here. All existing sessions will be signed out.</div>
        <label className="block"><span className="label">New temporary password</span><div className="flex gap-2"><div className="relative flex-1"><input className="field pr-10 font-mono" type={showPassword?'text':'password'} value={temporaryPassword} onChange={event=>setTemporaryPassword(event.target.value)} minLength={5} autoComplete="new-password" required/><button className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500" type="button" onClick={()=>setShowPassword(!showPassword)} aria-label={showPassword?'Hide password':'Show password'}>{showPassword?<EyeOff size={17}/>:<Eye size={17}/>}</button></div><button className="btn-secondary" type="button" disabled={!temporaryPassword} onClick={()=>void copyPassword()} aria-label="Copy temporary password"><Copy size={16}/></button></div></label>
        <p className="text-xs text-slate-500">Use at least 5 characters. Share it through a secure channel. The developer must change it after login.</p>
        <button className="btn-secondary w-full" type="button" onClick={generatePassword}>Generate strong password</button>
        <button className="btn-primary w-full" disabled={resetting}>{resetting?'Resetting...':'Reset password'}</button>
      </form></Modal>}
    </>
  );
}
