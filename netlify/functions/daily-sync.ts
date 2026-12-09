import type { Config } from '@netlify/functions'; import { runReconciliation } from './_shared/reconciliation';
export default async () => Response.json(await runReconciliation('DAILY_RECONCILIATION'));
export const config: Config = { schedule: '15 2 * * *' };
