import type { IntegrationEventInput } from './integration-types';
import { processIntegrationEvent } from './integration-processor';
import { normalizeShopDomain } from './validation';
import { prisma } from './db';

const PAGE_SIZE = 100;
const MAX_PAGES = 250;

export const HISTORICAL_EVENTS_QUERY = `
  query HistoricalEvents($filter: EventFilterInput, $cursor: String) {
    events(filter: $filter, orderBy: OCCURRED_AT_ASC, first: 100, after: $cursor) {
      pageInfo { hasNextPage endCursor }
      edges {
        node {
          id
          occurredAt
          eventType
          shop { id myshopifyDomain }
          subject { ... on AppReference { id name apiKey } }
          ... on Relationship { relationshipState: state }
          ... on Charge {
            billingChargeId: chargeId
            chargeType
            amount { amount currencyCode }
            planHandle
            description
          }
          ... on Earning {
            earningChargeId: chargeId
            earningType
            grossAmount { amount currencyCode }
            description
          }
        }
      }
    }
  }
`;

type Money = { amount: string; currencyCode: string };
export type PartnerEvent = {
  id: string;
  occurredAt: string;
  eventType: string;
  shop?: { id: string; myshopifyDomain: string } | null;
  subject?: { id: string; name: string; apiKey: string } | null;
  relationshipState?: string;
  billingChargeId?: string;
  chargeType?: string;
  amount?: Money;
  planHandle?: string | null;
  earningChargeId?: string | null;
  earningType?: string;
  grossAmount?: Money;
};

type PartnerResponse = {
  data?: { events?: { pageInfo: { hasNextPage: boolean; endCursor?: string | null }; edges: Array<{ node: PartnerEvent }> } };
  errors?: Array<{ message?: string }>;
};

function configuration() {
  const partnerId = process.env.SHOPIFY_PARTNER_ID?.trim();
  const token = process.env.SHOPIFY_PARTNER_API_TOKEN?.trim();
  const version = process.env.SHOPIFY_PARTNER_API_VERSION?.trim() || '2026-07';
  if (!partnerId || !token) throw new Error('SHOPIFY_PARTNER_ID and SHOPIFY_PARTNER_API_TOKEN must be configured.');
  if (!/^\d+$/.test(partnerId)) throw new Error('SHOPIFY_PARTNER_ID must be the numeric ID from the Partner Dashboard URL.');
  if (!/^\d{4}-\d{2}$/.test(version)) throw new Error('SHOPIFY_PARTNER_API_VERSION must use YYYY-MM format.');
  return { endpoint: `https://partners.shopify.com/${partnerId}/api/${version}/graphql.json`, token };
}

function syncStartDate() {
  const configured = process.env.SHOPIFY_PARTNER_SYNC_START_DATE?.trim() || '2026-11-01T00:00:00.000Z';
  const parsed = new Date(configured);
  if (Number.isNaN(parsed.getTime())) throw new Error('SHOPIFY_PARTNER_SYNC_START_DATE must be a valid ISO date.');
  return parsed.toISOString();
}

async function partnerRequest(cursor: string | null, occurredAtMin: string, occurredAtMax: string) {
  const { endpoint, token } = configuration();
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-shopify-access-token': token },
    body: JSON.stringify({
      query: HISTORICAL_EVENTS_QUERY,
      variables: {
        cursor,
        filter: {
          subjectType: 'APP',
          occurredAtMin,
          occurredAtMax,
          eventTypes: [
            'RELATIONSHIP_UNINSTALLED', 'RELATIONSHIP_DEACTIVATED',
            'CHARGE_RECURRING', 'EARNING_REFUND', 'EARNING_ADJUSTMENT',
          ],
        },
      },
    }),
  });
  if (!response.ok) throw new Error(`Shopify Partner API returned HTTP ${response.status}.`);
  const payload = await response.json() as PartnerResponse;
  if (payload.errors?.length) throw new Error(`Shopify Partner API: ${payload.errors.map(error => error.message || 'Unknown GraphQL error').join('; ')}`);
  if (!payload.data?.events) throw new Error('Shopify Partner API returned no events data.');
  return payload.data.events;
}

export function mapPartnerEvent(event: PartnerEvent, appId: string): IntegrationEventInput | null {
  if (!event.shop?.myshopifyDomain) return null;
  const shopDomain = normalizeShopDomain(event.shop.myshopifyDomain);
  const installationId = `shopify:${event.subject?.id || appId}:${event.shop.id}`;
  const subscriptionId = `shopify-subscription:${appId}:${event.shop.id}`;
  const base = { eventId: `partner:${event.id}`, appId, shopDomain, installationId, eventTimestamp: event.occurredAt };

  if (['RELATIONSHIP_UNINSTALLED', 'RELATIONSHIP_DEACTIVATED'].includes(event.eventType)) return { ...base, eventType: 'APP_UNINSTALLED', data: { status: 'UNINSTALLED' } };
  if (event.eventType === 'CHARGE_RECURRING' && event.billingChargeId && event.amount) {
    return {
      ...base,
      eventType: 'BILLING_PAYMENT_CONFIRMED',
      data: {
        subscriptionId,
        status: 'ACTIVE_PAID',
        planName: event.planHandle || 'Paid plan',
        billingInterval: event.chargeType,
        transactionId: `shopify-charge:${event.billingChargeId}`,
        amount: event.amount.amount,
        eligibleAmount: event.amount.amount,
        currency: event.amount.currencyCode,
        paidAt: event.occurredAt,
        verificationSource: 'SHOPIFY_PARTNER_API',
      },
    };
  }
  if (['EARNING_REFUND', 'EARNING_ADJUSTMENT'].includes(event.eventType) && event.earningChargeId && event.grossAmount) {
    const rawAmount = Number(event.grossAmount.amount);
    if (event.eventType === 'EARNING_ADJUSTMENT' && rawAmount >= 0) return null;
    const refundedAmount = Math.abs(rawAmount);
    if (!Number.isFinite(refundedAmount) || refundedAmount <= 0) return null;
    return {
      ...base,
      eventType: 'BILLING_PAYMENT_REFUNDED',
      data: {
        subscriptionId,
        transactionId: `shopify-charge:${event.earningChargeId}`,
        refundedAmount: String(refundedAmount),
        currency: event.grossAmount.currencyCode,
        verificationSource: 'SHOPIFY_PARTNER_API',
      },
    };
  }
  return null;
}

export async function runShopifyPartnerSync(appId?: string) {
  const numericAppId = appId ? BigInt(appId) : undefined;
  const [apps, stores] = await Promise.all([
    prisma.shopifyApp.findMany({
      where: { isActive: true, clientId: { not: null }, ...(numericAppId ? { id: numericAppId } : {}) },
      select: { id: true, clientId: true },
    }),
    prisma.shopifyStore.findMany({ select: { shopDomain: true } }),
  ]);
  const appsByApiKey = new Map(apps.map(app => [app.clientId!.trim(), app.id.toString()]));
  const registeredDomains = new Set(stores.map(store => normalizeShopDomain(store.shopDomain)));
  if (!appsByApiKey.size) throw new Error('Add the Shopify app client ID before synchronizing Partner API data.');

  const occurredAtMin = syncStartDate();
  const occurredAtMax = new Date().toISOString();
  let cursor: string | null = null;
  let processed = 0;
  let ignored = 0;
  const seenCursors = new Set<string>();

  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await partnerRequest(cursor, occurredAtMin, occurredAtMax);
    for (const edge of result.edges) {
      const event = edge.node;
      const eventDomain = event.shop?.myshopifyDomain ? normalizeShopDomain(event.shop.myshopifyDomain) : null;
      if (!eventDomain || !registeredDomains.has(eventDomain)) { ignored++; continue; }
      const mappedAppId = event.subject?.apiKey ? appsByApiKey.get(event.subject.apiKey) : undefined;
      if (!mappedAppId) { ignored++; continue; }
      const mapped = mapPartnerEvent(event, mappedAppId);
      if (!mapped) { ignored++; continue; }
      await processIntegrationEvent(mapped, event);
      processed++;
    }
    if (!result.pageInfo.hasNextPage) return { processed, ignored };
    const next = result.pageInfo.endCursor;
    if (!next || seenCursors.has(next)) throw new Error('Shopify Partner API returned an invalid or repeated cursor.');
    seenCursors.add(next);
    cursor = next;
  }
  throw new Error(`Shopify Partner API exceeded the ${MAX_PAGES * PAGE_SIZE} event safety limit.`);
}
