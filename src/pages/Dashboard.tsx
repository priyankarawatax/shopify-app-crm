import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { PageHeader, StatCard } from '../components/UI';
import { ExcelButton } from '../components/ExcelButton';
import { downloadExcel } from '../lib/excel';

export function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState<Record<string, number | string>>({});
  useEffect(() => { void api<Record<string, number | string>>('/dashboard').then(setData); }, []);
  const admin = user?.role === 'ADMIN';
  const cards = admin
    ? [['Apps Connected', 'totalAppsConnected'], ['Verified Installations', 'verifiedInstallations'], ['Active Paid Subscriptions', 'activePaidSubscriptions'], ['On Hold', 'onHoldCommissions'], ['Ready to Withdraw', 'readyToWithdraw'], ['Withdrawal in Process', 'withdrawalInProcess'], ['Total Amount Still Payable', 'totalAmountPayable'], ['Withdrawal Requests', 'withdrawalRequests']]
    : [['Registered Stores', 'totalStores'], ['Verified Installations', 'activeInstallations'], ['Active Paid', 'activePaidSubscriptions'], ['Free Subscriptions', 'freeSubscriptions'], ['Trials', 'trialSubscriptions'], ['Pending Commission', 'pendingCommission'], ['Available Balance', 'availableCommission'], ['Lifetime Earnings', 'totalEarnings'], ['Total Withdrawn', 'totalWithdrawn']];
  return <><PageHeader title={admin ? 'Admin dashboard' : `Welcome, ${user?.fullName.split(' ')[0]}`} description={admin ? 'Verified integration, billing, and payout activity.' : 'Your referral activity and verified earnings at a glance.'} action={admin ? <ExcelButton onDownload={() => downloadExcel('admin-dashboard', 'Dashboard', cards.map(([label, key]) => ({ Metric: label, Value: data[key] ?? 0 })))} /> : undefined}/><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{cards.map(([label, key]) => <StatCard key={key} label={label} value={admin?data[key]??'—':(key.toLowerCase().includes('commission')||['totalEarnings','totalWithdrawn'].includes(key))?`$${Number(data[key]||0).toFixed(2)}`:data[key]??'—'} hint={admin?key==='onHoldCommissions'?'Verified commission not yet withdrawable':key==='readyToWithdraw'?'Developer can request this amount now':key==='withdrawalInProcess'?'Requested but not marked paid yet':key==='totalAmountPayable'?'Ready balance plus withdrawals in process':undefined:key.toLowerCase().includes('commission')?'Verified records only':undefined}/>)}</div><div className="card mt-6 p-6"><h2 className="font-bold">Payable amount policy</h2><p className="mt-2 text-sm text-slate-500">Total Amount Still Payable is calculated from the wallet ledger. It includes the amount developers can request now plus withdrawal requests that have not been marked paid.</p></div></>;
}
