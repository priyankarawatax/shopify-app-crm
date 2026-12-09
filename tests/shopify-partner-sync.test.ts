import { describe, expect, it } from 'vitest';
import { mapPartnerEvent, type PartnerEvent } from '../netlify/functions/_shared/shopify-partner-sync';

const base: PartnerEvent = {
  id: 'gid://shopify/PartnerEvent/1',
  occurredAt: '2026-11-10T00:00:00.000Z',
  eventType: 'RELATIONSHIP_INSTALLED',
  shop: { id: 'gid://shopify/Shop/1', myshopifyDomain: 'demo.myshopify.com' },
  subject: { id: 'gid://shopify/App/1', name: 'Demo', apiKey: 'client-id' },
};

describe('Shopify Partner event mapping', () => {
  it('maps a recurring charge to verified gross billing evidence', () => {
    const event = mapPartnerEvent({
      ...base,
      eventType: 'CHARGE_RECURRING',
      billingChargeId: 'gid://shopify/AppSubscription/10',
      amount: { amount: '29.00', currencyCode: 'USD' },
      planHandle: 'pro',
    }, 'crm-app');
    expect(event?.eventType).toBe('BILLING_PAYMENT_CONFIRMED');
    expect(event?.data.eligibleAmount).toBe('29.00');
    expect(event?.data.verificationSource).toBe('SHOPIFY_PARTNER_API');
  });

  it('maps refunds and ignores positive earning adjustments', () => {
    const refund = mapPartnerEvent({
      ...base,
      eventType: 'EARNING_REFUND',
      earningChargeId: 'gid://shopify/AppSubscription/10',
      grossAmount: { amount: '-10.00', currencyCode: 'USD' },
    }, 'crm-app');
    expect(refund?.eventType).toBe('BILLING_PAYMENT_REFUNDED');
    expect(refund?.data.refundedAmount).toBe('10');

    const positiveAdjustment = mapPartnerEvent({
      ...base,
      eventType: 'EARNING_ADJUSTMENT',
      earningChargeId: 'gid://shopify/AppSubscription/10',
      grossAmount: { amount: '5.00', currencyCode: 'USD' },
    }, 'crm-app');
    expect(positiveAdjustment).toBeNull();
  });

  it('maps Shopify uninstall and deactivation events automatically', () => {
    for (const eventType of ['RELATIONSHIP_UNINSTALLED', 'RELATIONSHIP_DEACTIVATED']) {
      const event = mapPartnerEvent({ ...base, eventType }, 'crm-app');
      expect(event?.eventType).toBe('APP_UNINSTALLED');
      expect(event?.data.status).toBe('UNINSTALLED');
    }
  });

  it('ignores install and subscription-status events so approval stays manual', () => {
    expect(mapPartnerEvent(base, 'crm-app')).toBeNull();
    expect(mapPartnerEvent({ ...base, eventType: 'SUBSCRIPTION_CREATED' }, 'crm-app')).toBeNull();
    expect(mapPartnerEvent({ ...base, eventType: 'SUBSCRIPTION_CANCELLED' }, 'crm-app')).toBeNull();
  });
});
