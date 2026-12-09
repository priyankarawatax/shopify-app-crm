import { randomUUID } from 'node:crypto'; import type { ReferralCrmConnector } from './client';
export const queueInstalled = (crm: ReferralCrmConnector, shopDomain: string, installationId: string) => crm.queue({ eventId:randomUUID(), eventType:'APP_INSTALLED', shopDomain, installationId, data:{status:'ACTIVE'} });
export const queueUninstalled = (crm: ReferralCrmConnector, shopDomain: string, installationId?: string) => crm.queue({ eventId:randomUUID(), eventType:'APP_UNINSTALLED', shopDomain, installationId, data:{status:'UNINSTALLED'} });
