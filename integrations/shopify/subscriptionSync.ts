import { randomUUID } from 'node:crypto'; import type { ReferralCrmConnector } from './client';
export const CURRENT_APP_SUBSCRIPTION_QUERY = `#graphql
  query CurrentAppSubscriptions {
    currentAppInstallation {
      id
      activeSubscriptions {
        id
        name
        status
        currentPeriodEnd
        trialDays
      }
    }
  }
`;
export async function reconcileSubscriptions(input:{crm:ReferralCrmConnector;shopDomain:string;adminGraphql:<T>(query:string)=>Promise<T>;mapSubscription:(value:unknown)=>Record<string,unknown>}) { const result = await input.adminGraphql<unknown>(CURRENT_APP_SUBSCRIPTION_QUERY); await input.crm.queue({eventId:randomUUID(),eventType:'SUBSCRIPTION_RECONCILED',shopDomain:input.shopDomain,data:input.mapSubscription(result)}); }
