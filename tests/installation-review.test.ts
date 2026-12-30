import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../netlify/functions/_shared/db';
import { reviewInstallation } from '../netlify/functions/_shared/installation-review';
import { releaseHeldCommissions } from '../netlify/functions/_shared/reconciliation';

vi.mock('../netlify/functions/_shared/reconciliation', () => ({ releaseHeldCommissions: vi.fn() }));

const payment = { amount: '9.99', currency: 'USD', paidAt: '2025-12-29', planName: 'Pro' };
const review = (status: string, fields: object = {}) => reviewInstallation(new Request('https://example.test', {
  method: 'PATCH', body: JSON.stringify({ status, ...fields }),
}), 42n, 1n);

const installation = {
  id: 42n, status: 'PENDING', updatedAt: new Date(), appId: 5n, storeDomain: 'shop.myshopify.com',
  store: { developerId: 7n, referral: { status: 'APPROVED' } },
  app: { isActive: true, defaultCommissionPercentage: new Prisma.Decimal(20), payoutHoldDays: 30 },
};
const tx = {
  appInstallation: { findUnique: vi.fn(), update: vi.fn() },
  appSubscription: { upsert: vi.fn() },
  billingTransaction: { findFirst: vi.fn(), create: vi.fn(), findMany: vi.fn() },
  commission: { create: vi.fn() },
  auditLog: { create: vi.fn() },
};

describe('manual payment confirmation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.resetAllMocks();
    vi.spyOn(prisma, '$transaction').mockImplementation(async callback => callback(tx as never));
    tx.appInstallation.findUnique.mockResolvedValue(installation);
    tx.appInstallation.update.mockResolvedValue(installation);
    tx.appSubscription.upsert.mockResolvedValue({ id: 10n });
    tx.commission.create.mockResolvedValue({ id: 31n });
    tx.billingTransaction.findMany.mockResolvedValue([]);
    tx.billingTransaction.create.mockImplementation(({ data }) => ({ ...data, id: 22n }));
  });

  it.each(['APPROVED', 'RECORD_PAYMENT'])('calculates a $2 commission for %s', async status => {
    if (status === 'RECORD_PAYMENT') {
      tx.appInstallation.findUnique.mockResolvedValue({ ...installation, status: 'ACTIVE', reviewedAt: new Date() });
    }
    const response = await review(status, { payment });
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { maxWait: 5000, timeout: 20000 });
    if (status === 'RECORD_PAYMENT') expect(tx.billingTransaction.findMany).not.toHaveBeenCalled();
    expect((await response.json()).backfilledCommissions).toBe(1);
    expect(tx.appSubscription.upsert.mock.calls[0][0].create.status).toBe('ACTIVE_PAID');
    expect(tx.billingTransaction.create.mock.calls[0][0].data).toMatchObject({
      verificationSource: 'ADMIN_MANUAL', verificationStatus: 'VERIFIED', externalTransactionId: 'manual:42:2025-12',
    });
    const commission = tx.commission.create.mock.calls[0][0].data;
    expect(commission.amount.toFixed(2)).toBe('2.00');
    expect(commission).toMatchObject({
      developerId: 7n, billingTransactionId: 22n, status: 'VERIFIED',
      holdUntil: new Date('2026-01-28'), commissionMonth: new Date('2025-12-01'),
    });
    expect(releaseHeldCommissions).toHaveBeenCalledWith(expect.any(Date), [31n]);
  });

  it('reports the saved payment when wallet release fails after commit', async () => {
    vi.mocked(releaseHeldCommissions).mockRejectedValueOnce(new Error('Wallet unavailable'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const response = await review('APPROVED', { payment });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ backfilledCommissions: 1, releasePending: true });
    expect(tx.billingTransaction.create).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it('uses a previously verified payment without duplicating the transaction', async () => {
    tx.billingTransaction.findMany.mockResolvedValue([{
      id: 22n, paidAt: new Date(payment.paidAt), eligibleAmount: new Prisma.Decimal('9.99'), currency: 'USD',
    }]);
    await review('APPROVED');
    expect(tx.billingTransaction.create).not.toHaveBeenCalled();
    expect(tx.commission.create).toHaveBeenCalledOnce();
  });

  it('reports a closed transaction and never releases a commission from a failed save', async () => {
    tx.appInstallation.findUnique.mockResolvedValue({ ...installation, status: 'ACTIVE', reviewedAt: new Date() });
    tx.billingTransaction.create.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError('Transaction already closed', {
      code: 'P2028', clientVersion: '6.19.0',
    }));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(review('RECORD_PAYMENT', { payment })).rejects.toMatchObject({ status: 503, code: 'P2028' });
    expect(tx.commission.create).not.toHaveBeenCalled();
    expect(releaseHeldCommissions).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it('rejects duplicate and invalid payments and keeps rejection free of billing records', async () => {
    tx.billingTransaction.findFirst.mockResolvedValue({ id: 22n });
    await expect(review('APPROVED', { payment })).rejects.toMatchObject({ code: 'DUPLICATE_PAYMENT' });
    await expect(review('APPROVED', { payment: { ...payment, amount: '0' } })).rejects.toThrow();
    await review('REJECTED', { rejectionReason: 'No confirmed payment' });
    expect(tx.billingTransaction.create).not.toHaveBeenCalled();
    expect(tx.commission.create).not.toHaveBeenCalled();
  });
});
