import { Download } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

export function ExcelButton({ onDownload, disabled = false }: { onDownload: () => void | Promise<void>; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try { await onDownload(); }
    catch (error) { toast.error(error instanceof Error ? error.message : 'Unable to download Excel file'); }
    finally { setBusy(false); }
  };
  return <button className="btn-secondary inline-flex items-center gap-2" type="button" disabled={disabled || busy} onClick={() => void run()}><Download size={16}/>{busy ? 'Preparing...' : 'Download Excel'}</button>;
}
