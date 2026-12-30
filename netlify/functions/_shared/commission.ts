import { Prisma } from '@prisma/client';

export const money = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
export const manualPaymentId = (installationId: bigint, paidAt: Date) =>
  `manual:${installationId}:${paidAt.toISOString().slice(0, 7)}`;
export function calculateCommission(eligibleAmount: Prisma.Decimal.Value, percentage: Prisma.Decimal.Value) {
  return money(new Prisma.Decimal(eligibleAmount).mul(percentage).div(100));
}
export function calculateRefundAdjustment(originalEligible: Prisma.Decimal.Value, originalCommission: Prisma.Decimal.Value, refundedAmount: Prisma.Decimal.Value) {
  const eligible = new Prisma.Decimal(originalEligible); if (eligible.isZero()) return money(0);
  const capped = Prisma.Decimal.min(new Prisma.Decimal(refundedAmount), eligible);
  return money(new Prisma.Decimal(originalCommission).mul(capped).div(eligible).neg());
}
