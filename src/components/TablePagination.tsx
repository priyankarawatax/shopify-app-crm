export function TablePagination({ page, pageSize, total, onPageChange }: { page: number; pageSize: number; total: number; onPageChange: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (!total) return null;
  return <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3 text-sm"><span className="text-slate-500">Showing {(page-1)*pageSize+1}–{Math.min(page*pageSize,total)} of {total}</span><div className="flex items-center gap-2"><button className="btn-secondary" disabled={page<=1} onClick={()=>onPageChange(page-1)}>Previous</button><span className="min-w-24 text-center">Page {page} of {pages}</span><button className="btn-secondary" disabled={page>=pages} onClick={()=>onPageChange(page+1)}>Next</button></div></div>;
}
