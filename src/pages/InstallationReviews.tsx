import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { api, ApiClientError } from '../lib/api';
import { Badge, EmptyState, PageHeader, statusTone } from '../components/UI';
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
  app: { id:string; name:string; slug:string };
  store: { id:string; shopDomain:string; displayName?:string|null; developer:{user:{fullName:string;username:string;email:string}} };
};

export function InstallationReviews() {
  const [items,setItems]=useState<Installation[]>([]);
  const [loading,setLoading]=useState(true);
  const [busyId,setBusyId]=useState<string|null>(null);
  const [status,setStatus]=useState('PENDING');
  const [search,setSearch]=useState('');
  const [page,setPage]=useState(1);
  const load=useCallback(async()=>{setLoading(true);try{const response=await api<{items:Installation[]}>('/admin/installations');setItems(response.items)}catch(error){toast.error(error instanceof ApiClientError?error.message:'Unable to load installation claims')}finally{setLoading(false)}},[]);
  useEffect(()=>{void load()},[load]);

  const review=async(item:Installation,target:'APPROVED'|'REJECTED')=>{
    const rejectionReason=target==='REJECTED'?window.prompt('Reason for rejection:')?.trim():undefined;
    if(target==='REJECTED'&&!rejectionReason)return;
    setBusyId(item.id);
    try{await api(`/admin/installations/${item.id}`,{method:'PATCH',body:JSON.stringify({status:target,rejectionReason})});toast.success(target==='APPROVED'?'Installation approved':'Installation rejected');await load()}catch(error){toast.error(error instanceof ApiClientError?error.message:'Unable to review installation')}finally{setBusyId(null)}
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
        <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="p-4">App</th><th>Store</th><th>Developer</th><th>Submitted</th><th>Status</th><th>Evidence</th><th /></tr></thead>
        <tbody>{rows.map(item=><tr className="border-t align-top" key={item.id}>
          <td className="p-4"><p className="font-semibold">{item.app.name}</p><p className="text-xs text-slate-500">{item.app.slug}</p></td>
          <td className="py-4 pr-4"><p className="font-medium">{item.store.displayName||item.store.shopDomain}</p>{item.store.displayName&&<p className="text-xs text-slate-500">{item.store.shopDomain}</p>}</td>
          <td className="py-4 pr-4"><p>{item.store.developer.user.fullName}</p><p className="text-xs text-slate-500">@{item.store.developer.user.username}</p></td>
          <td className="py-4 pr-4">{new Date(item.createdAt).toLocaleString()}</td>
          <td className="py-4 pr-4"><Badge tone={statusTone(item.status) as never}>{item.status}</Badge>{item.rejectionReason&&<p className="mt-2 max-w-48 text-xs text-red-700">{item.rejectionReason}</p>}</td>
          <td className="py-4 pr-4 text-xs text-slate-500">{item.lastVerifiedAt?<><p>Backend verified</p><p>{new Date(item.lastVerifiedAt).toLocaleString()}</p></>:<span>No synchronized evidence</span>}</td>
          <td className="space-x-2 py-4 pr-4 text-right">{item.status==='PENDING'&&<><button className="btn-primary" disabled={busyId===item.id} onClick={()=>void review(item,'APPROVED')}>Approve</button><button className="btn-secondary" disabled={busyId===item.id} onClick={()=>void review(item,'REJECTED')}>Reject</button></>}</td>
        </tr>)}</tbody>
      </table></div><TablePagination page={page} pageSize={10} total={filtered.length} onPageChange={setPage}/></>:<EmptyState title="No installation claims" text="Developer-submitted app installation claims will appear here for review." />}
    </div>
  </>;
}
