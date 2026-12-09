import type { Config } from '@netlify/functions'; import { runReconciliation } from './_shared/reconciliation';
export default async () => Response.json(await runReconciliation('MONTHLY_RECONCILIATION'));
export const config: Config = { schedule: '30 3 1 * *' };
