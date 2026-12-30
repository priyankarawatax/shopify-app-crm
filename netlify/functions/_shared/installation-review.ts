import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { calculateCommission, manualPaymentId, money } from './commission';
import { prisma } from './db';
import { ApiError, body, json } from './http';
import { releaseHeldCommissions } from './reconciliation';

const paymentSchema = z.object({
  amount: z.string().trim().regex(/^\d{1,16}(\.\d{1,2})?$/).refine(value => Number(value) > 0),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
  paidAt: z.string().date().refine(value => value <= new Date().toISOString().slice(0, 10), 'Payment date cannot be in the future.'),
  planName: z.string().trim().max(120).optional(),
});

const reviewSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('REJECTED'), rejectionReason: z.string().trim().min(1).max(500) }),
  z.object({ status: z.literal('APPROVED'), payment: paymentSchema.optional() }),
  z.object({ status: z.literal('RECORD_PAYMENT'), payment: paymentSchema }),
]);

type Payment = z.infer<typeof paymentSchema>;
type Installation = Prisma.AppInstallationGetPayload<{ include: { app: true; store: true } }>;

async function recordPayment(tx: Prisma.TransactionClient, item: Installation, payment: Payment, now: Date) {
  const paidAt = new Date(payment.paidAt);
  const month = new Date(Date.UTC(paidAt.getUTCFullYear(), paidAt.getUTCMonth(), 1));
  const nextMonth = new Date(Date.UTC(paidAt.getUTCFullYear(), paidAt.getUTCMonth() + 1, 1));
  const existing = await tx.billingTransaction.findFirst({
    where: { appId: item.appId, storeDomain: item.storeDomain, paidAt: { gte: month, lt: nextMonth } },
    select: { id: true },
  });
  if (existing) throw new ApiError(409, 'A payment already exists for this installation and month. Check Commissions.', 'DUPLICATE_PAYMENT');

  const externalSubscriptionId = `manual:${item.id}`;
  const amount = money(payment.amount);
  const subscription = await tx.appSubscription.upsert({
    where: { externalSubscriptionId },
    create: {
      installationId: item.id, externalSubscriptionId, status: 'ACTIVE_PAID',
      planName: payment.planName || 'Paid plan', billingAmount: amount,
      currency: payment.currency, activatedAt: paidAt, lastVerifiedAt: now,
    },
    update: {
      status: 'ACTIVE_PAID', billingAmount: amount, currency: payment.currency,
      planName: payment.planName || undefined, lastVerifiedAt: now,
    },
  });
  return tx.billingTransaction.create({
    data: {
      appId: item.appId, storeDomain: item.storeDomain, subscriptionId: subscription.id,
      externalTransactionId: manualPaymentId(item.id, paidAt),
      amount, eligibleAmount: amount, currency: payment.currency, paidAt,
      verificationSource: 'ADMIN_MANUAL', verificationStatus: 'VERIFIED', verifiedAt: now,
    },
  });
}

export async function reviewInstallation(request: Request, id: bigint, actorUserId: bigint) {
  const input = reviewSchema.parse(await body(request));
  const now = new Date();
  const recording = input.status === 'RECORD_PAYMENT';
  const rejected = input.status === 'REJECTED';
  const result = await prisma.$transaction(async tx => {
    const existing = await tx.appInstallation.findUnique({
      where: { id }, include: { app: true, store: { include: { referral: true } } },
    });
    if (!existing) throw new ApiError(404, 'Installation claim was not found.', 'NOT_FOUND');
    if (recording ? existing.status !== 'ACTIVE' || !existing.reviewedAt : existing.status !== 'PENDING') {
      throw new ApiError(409, 'Installation status changed. Refresh the list and try again.', 'INVALID_INSTALLATION_STATUS');
    }
    if (!rejected && (!existing.app.isActive || existing.store.referral?.status !== 'APPROVED')) {
      throw new ApiError(409, 'An active app and approved store referral are required.', 'INELIGIBLE_INSTALLATION');
    }
    // The review already loaded the app and store. Avoid fetching both relations again.
    const updated = await tx.appInstallation.update({
      where: { id, status: existing.status, updatedAt: existing.updatedAt },
      data: recording ? { lastVerifiedAt: now } : {
        status: rejected ? 'REJECTED' : 'ACTIVE', reviewedAt: now, reviewedByUserId: actorUserId,
        rejectionReason: rejected ? input.rejectionReason : null,
        installedAt: rejected ? existing.installedAt : existing.installedAt ?? now,
        lastVerifiedAt: rejected ? existing.lastVerifiedAt : now, syncError: null,
      },
    });
    const item = { ...updated, app: existing.app, store: existing.store };
    const commissionIds: bigint[] = [];
    let paymentId: bigint | undefined;
    if (!rejected) {
      // Only a first approval needs to backfill previously verified charges.
      const transactions = recording ? [] : await tx.billingTransaction.findMany({
        where: {
          storeDomain: item.storeDomain, appId: item.appId, verificationStatus: 'VERIFIED',
          paidAt: { not: null },
        },
        include: { commission: { select: { id: true } } },
      });
      if (input.payment) {
        const payment = await recordPayment(tx, item, input.payment, now);
        paymentId = payment.id;
        transactions.push({ ...payment, commission: null });
      }
      if (!transactions.length) throw new ApiError(422, 'Enter the confirmed payment amount and date to approve.', 'PAYMENT_REQUIRED');
      for (const transaction of transactions) {
        if (transaction.commission || !transaction.paidAt) continue;
        const paidAt = transaction.paidAt;
        const commission = await tx.commission.create({
          select: { id: true },
          data: {
            developerId: item.store.developerId, billingTransactionId: transaction.id,
            eligibleAmount: transaction.eligibleAmount, percentage: item.app.defaultCommissionPercentage,
            amount: calculateCommission(transaction.eligibleAmount, item.app.defaultCommissionPercentage),
            currency: transaction.currency, status: 'VERIFIED',
            commissionMonth: new Date(Date.UTC(paidAt.getUTCFullYear(), paidAt.getUTCMonth(), 1)),
            holdUntil: new Date(paidAt.getTime() + item.app.payoutHoldDays * 86400000),
          },
        });
        commissionIds.push(commission.id);
      }
    }
    await tx.auditLog.create({
      data: {
        actorUserId, action: recording ? 'INSTALLATION_PAYMENT_RECORDED' : `INSTALLATION_${input.status}`,
        entityType: 'AppInstallation', entityId: id.toString(),
        ipAddress: request.headers.get('x-nf-client-connection-ip')?.slice(0, 64),
        metadata: {
          storeDomain: item.storeDomain, appId: item.appId.toString(), backfilledCommissions: commissionIds.length,
          ...(rejected ? { rejectionReason: input.rejectionReason } : {}),
          ...(!rejected && input.payment ? { paymentId: paymentId?.toString(), payment: input.payment } : {}),
        },
      },
    });
    return { item, commissionIds };
  }, { maxWait: 5000, timeout: 20000 }).catch(error => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2025', 'P2034'].includes(error.code)) {
      throw new ApiError(409, 'This review or payment has already changed. Refresh the list before retrying.', 'REVIEW_CONFLICT');
    }
    if (error instanceof ApiError) throw error;
    const code = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : 'REVIEW_FAILED';
    console.error('Installation review failed', { installationId: id.toString(), code, error });
    if (code === 'P2028') {
      throw new ApiError(503, 'The database transaction closed before the payment could be confirmed. Check Latest payment before retrying.', code);
    }
    throw new ApiError(503, `Unable to confirm the save (${code}). Refresh Installation Reviews and check Latest payment before retrying.`, code);
  });
  let releasePending = false;
  if (result.commissionIds.length) {
    try {
      await releaseHeldCommissions(now, result.commissionIds);
    } catch (error) {
      // The payment is committed. Scheduled reconciliation can retry the wallet credit.
      console.error('Commission release failed after installation review', { installationId: id.toString(), error });
      releasePending = true;
    }
  }
  return json({ item: result.item, backfilledCommissions: result.commissionIds.length, releasePending });
}
