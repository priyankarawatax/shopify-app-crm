import { Prisma, type IntegrationEventStatus, type SubscriptionStatus } from '@prisma/client';
import { prisma } from './db'; import { ApiError } from './http'; import { calculateCommission, calculateRefundAdjustment, manualPaymentId, money } from './commission'; import { normalizeShopDomain } from './validation'; import type { IntegrationEventInput } from './integration-types';

const date = (v?: string) => v ? new Date(v) : undefined;
const subscriptionStatus = (eventType: string, raw?: string): SubscriptionStatus => {
  if (eventType === 'SUBSCRIPTION_CANCELLED') return 'CANCELLED'; if (eventType === 'SUBSCRIPTION_EXPIRED') return 'EXPIRED';
  const allowed: SubscriptionStatus[] = ['UNKNOWN','FREE','TRIAL','ACTIVE_PAID','CANCELLED','EXPIRED']; return allowed.includes(raw as SubscriptionStatus) ? raw as SubscriptionStatus : 'UNKNOWN';
};
export async function processIntegrationEvent(input: IntegrationEventInput, rawPayload: object) {
  const appId = BigInt(input.appId);
  const app = await prisma.shopifyApp.findUnique({ where: { id: appId } }); if (!app || !app.isActive) throw new ApiError(404, 'Configured Shopify app was not found.', 'APP_NOT_FOUND');
  const shopDomain = normalizeShopDomain(input.shopDomain); const eventTimestamp = new Date(input.eventTimestamp);
  const store = await prisma.shopifyStore.findUnique({ where: { shopDomain }, include: { referral: true } });
  if (!store) return { accepted: true, matched: false, eventId: null };
  const existing = await prisma.integrationEvent.findUnique({ where: { appId_sourceEventId: { appId: app.id, sourceEventId: input.eventId } } });
  if (existing?.status === 'PROCESSED') return { duplicate: true, eventId: existing.id };
  const event = existing ?? await prisma.integrationEvent.create({ data: { appId: app.id, sourceEventId: input.eventId, eventType: input.eventType, shopDomain, eventTimestamp, payload: rawPayload as Prisma.InputJsonValue } });
  try {
    const currentInstallation=await prisma.appInstallation.findUnique({where:{storeDomain_appId:{storeDomain:shopDomain,appId:app.id}}});
    await prisma.$transaction(async tx => {
      const reconciledUninstalled=input.eventType==='INSTALLATION_RECONCILED'&&input.data.status==='UNINSTALLED';
      const awaitingManualReview=currentInstallation?.status==='PENDING'||currentInstallation?.status==='REJECTED';
      const installation = await tx.appInstallation.upsert({ where: { storeDomain_appId: { storeDomain: shopDomain, appId: app.id } }, create: { storeDomain: shopDomain, appId: app.id, externalInstallationId: input.installationId, status: input.eventType === 'APP_UNINSTALLED'||reconciledUninstalled ? 'UNINSTALLED' : 'UNKNOWN', installedAt: input.eventType === 'APP_INSTALLED' ? eventTimestamp : undefined, uninstalledAt: input.eventType === 'APP_UNINSTALLED'||reconciledUninstalled ? eventTimestamp : undefined, lastSyncedAt: eventTimestamp, lastVerifiedAt: eventTimestamp }, update: { externalInstallationId: input.installationId, status: awaitingManualReview?undefined:input.eventType === 'APP_UNINSTALLED'||reconciledUninstalled ? 'UNINSTALLED' : undefined, installedAt: input.eventType === 'APP_INSTALLED' ? eventTimestamp : undefined, uninstalledAt: input.eventType === 'APP_UNINSTALLED'||reconciledUninstalled ? eventTimestamp : undefined, lastSyncedAt: eventTimestamp, lastVerifiedAt: eventTimestamp, syncError: null } });
      if (input.eventType.startsWith('SUBSCRIPTION_') || input.eventType === 'SUBSCRIPTION_RECONCILED' || input.eventType.startsWith('BILLING_')) {
        if (!input.data.subscriptionId) throw new ApiError(422, 'subscriptionId is required for subscription and billing events.', 'INVALID_EVENT');
        if (input.eventType === 'BILLING_PAYMENT_CONFIRMED' && input.data.paidAt) {
          const paidAt = new Date(input.data.paidAt);
          const manualId = manualPaymentId(installation.id, paidAt);
          const manual = await tx.billingTransaction.findUnique({ where: { externalTransactionId: manualId } });
          if (manual) {
            throw new ApiError(409, 'A manually confirmed payment already exists for this installation and month. Review the charge before importing it.', 'MANUAL_PAYMENT_EXISTS');
          }
        }
        const eventSubscriptionStatus=subscriptionStatus(input.eventType,input.data.status);const updatesSubscriptionStatus=input.eventType.startsWith('SUBSCRIPTION_');
        const sub = await tx.appSubscription.upsert({ where: { externalSubscriptionId: input.data.subscriptionId }, create: { installationId: installation.id, externalSubscriptionId: input.data.subscriptionId, status: eventSubscriptionStatus, planName: input.data.planName, billingInterval: input.data.billingInterval, billingAmount: input.data.planPrice !== undefined ? money(input.data.planPrice) : undefined, currency: input.data.currency?.toUpperCase(), trialStartedAt: date(input.data.trialStartedAt), trialEndsAt: date(input.data.trialEndsAt), activatedAt: date(input.data.activatedAt), cancelledAt: date(input.data.cancelledAt), currentPeriodStart: date(input.data.currentPeriodStart), currentPeriodEnd: date(input.data.currentPeriodEnd), lastSyncedAt: eventTimestamp, lastVerifiedAt: eventTimestamp }, update: { status: updatesSubscriptionStatus?eventSubscriptionStatus:undefined, planName: input.data.planName, billingInterval: input.data.billingInterval, billingAmount: input.data.planPrice !== undefined ? money(input.data.planPrice) : undefined, currency: input.data.currency?.toUpperCase(), trialStartedAt: date(input.data.trialStartedAt), trialEndsAt: date(input.data.trialEndsAt), activatedAt: date(input.data.activatedAt), cancelledAt: date(input.data.cancelledAt), currentPeriodStart: date(input.data.currentPeriodStart), currentPeriodEnd: date(input.data.currentPeriodEnd), lastSyncedAt: eventTimestamp, lastVerifiedAt: eventTimestamp } });
        if (input.eventType === 'BILLING_PAYMENT_CONFIRMED') {
          if (!input.data.transactionId || input.data.amount === undefined || !input.data.currency || !input.data.paidAt || !input.data.verificationSource) throw new ApiError(422, 'Verified billing details are incomplete.', 'INVALID_BILLING_EVENT');
          const transaction = await tx.billingTransaction.upsert({ where: { externalTransactionId: input.data.transactionId }, create: { subscriptionId: sub.id, appId: app.id, storeDomain: shopDomain, externalTransactionId: input.data.transactionId, amount: money(input.data.amount), eligibleAmount: money(input.data.eligibleAmount ?? input.data.amount), currency: input.data.currency.toUpperCase(), paidAt: date(input.data.paidAt), billingPeriodStart: date(input.data.currentPeriodStart), billingPeriodEnd: date(input.data.currentPeriodEnd), verificationSource: input.data.verificationSource, verificationStatus: 'VERIFIED', verifiedAt: eventTimestamp }, update: { verificationStatus: 'VERIFIED', verifiedAt: eventTimestamp } });
          if (installation.status === 'ACTIVE' && installation.reviewedAt && store.referral?.status === 'APPROVED' && transaction.paidAt) {
            const amount = calculateCommission(transaction.eligibleAmount, app.defaultCommissionPercentage); const holdUntil = new Date(transaction.paidAt.getTime() + app.payoutHoldDays * 86400000);
            await tx.commission.upsert({ where: { billingTransactionId: transaction.id }, create: { developerId: store.developerId, billingTransactionId: transaction.id, eligibleAmount: transaction.eligibleAmount, percentage: app.defaultCommissionPercentage, amount, currency: transaction.currency, status: 'VERIFIED', commissionMonth: new Date(Date.UTC(transaction.paidAt.getUTCFullYear(), transaction.paidAt.getUTCMonth(), 1)), holdUntil }, update: {} });
          }
        }
        if (input.eventType === 'BILLING_PAYMENT_REFUNDED') {
          if (!input.data.transactionId || input.data.refundedAmount === undefined) throw new ApiError(422, 'transactionId and refundedAmount are required.', 'INVALID_REFUND_EVENT');
          const transaction = await tx.billingTransaction.findUnique({ where: { externalTransactionId: input.data.transactionId }, include: { commission: true } }); if (!transaction) throw new ApiError(404, 'Original billing transaction was not found.', 'TRANSACTION_NOT_FOUND');
          const refunded = money(input.data.refundedAmount); const totalRefunded = money(transaction.refundedAmount.add(refunded)); await tx.billingTransaction.update({ where: { id: transaction.id }, data: { refundedAmount: totalRefunded, verificationStatus: totalRefunded.gte(transaction.eligibleAmount) ? 'REFUNDED' : 'PARTIALLY_REFUNDED' } });
          if (transaction.commission) { const adjustment = calculateRefundAdjustment(transaction.eligibleAmount, transaction.commission.amount, refunded); if(['AVAILABLE','PAID','ADJUSTED'].includes(transaction.commission.status))await tx.walletLedger.create({ data: { developerId: transaction.commission.developerId, commissionId: transaction.commission.id, type: 'COMMISSION_REVERSAL', amount: adjustment, currency: transaction.currency, description: `Refund adjustment for ${transaction.externalTransactionId}`, idempotencyKey: `refund:${input.eventId}` } }); await tx.commission.update({ where: { id: transaction.commission.id }, data: { amount:Prisma.Decimal.max(0,transaction.commission.amount.add(adjustment)),status: totalRefunded.gte(transaction.eligibleAmount) ? 'REVERSED' : 'ADJUSTED', adjustmentReason: 'Verified billing refund' } }); }
        }
      }
      await tx.integrationEvent.update({ where: { id: event.id }, data: { status: 'PROCESSED', processedAt: new Date(), errorMessage: null, attemptCount: { increment: 1 } } });
      await tx.shopifyApp.update({ where: { id: app.id }, data: { integrationStatus: 'CONNECTED', lastSyncedAt: eventTimestamp, lastIntegrationError: null } });
    });
    return { accepted: true, matched: true, eventId: event.id };
  } catch (error) { const message = error instanceof Error ? error.message : 'Event processing failed.'; await prisma.integrationEvent.update({ where: { id: event.id }, data: { status: 'FAILED' as IntegrationEventStatus, errorMessage: message, attemptCount: { increment: 1 } } }); await prisma.shopifyApp.update({ where: { id: app.id }, data: { integrationStatus: 'ERROR', lastIntegrationError: message } }); throw error; }
}
