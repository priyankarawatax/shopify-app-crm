import { z } from 'zod';

export const eventTypes = ['APP_INSTALLED','APP_UNINSTALLED','SUBSCRIPTION_ACTIVATED','SUBSCRIPTION_UPDATED','SUBSCRIPTION_CANCELLED','SUBSCRIPTION_EXPIRED','BILLING_PAYMENT_CONFIRMED','BILLING_PAYMENT_REFUNDED','INSTALLATION_RECONCILED','SUBSCRIPTION_RECONCILED'] as const;
export const acceptedStoredEventTypes = ['APP_UNINSTALLED','BILLING_PAYMENT_CONFIRMED','BILLING_PAYMENT_REFUNDED'] as const;
export function isAcceptedStoredEventType(value: string): value is typeof acceptedStoredEventTypes[number] { return (acceptedStoredEventTypes as readonly string[]).includes(value); }

const optionalValue = <T extends z.ZodTypeAny>(schema: T) => schema.nullish().transform((value) => value ?? undefined);
const optionalText = (max: number) => optionalValue(z.string().max(max));
const optionalDate = optionalValue(z.string().datetime());
const optionalMoney = optionalValue(z.union([z.string(), z.number()]));

export const integrationEventSchema = z.object({
  eventId: z.string().min(1).max(191),
  eventType: z.enum(eventTypes),
  appId: z.string().min(1).max(30),
  shopDomain: z.string().min(1).max(191),
  installationId: optionalText(191),
  eventTimestamp: z.string().datetime(),
  data: z.object({
    status: optionalText(100), subscriptionId: optionalText(191), planName: optionalText(120), billingInterval: optionalText(30),
    planPrice: optionalMoney, currency: optionalValue(z.string().length(3)),
    trialStartedAt: optionalDate, trialEndsAt: optionalDate, activatedAt: optionalDate, cancelledAt: optionalDate,
    currentPeriodStart: optionalDate, currentPeriodEnd: optionalDate,
    transactionId: optionalText(191), amount: optionalMoney, eligibleAmount: optionalMoney, refundedAmount: optionalMoney,
    paidAt: optionalDate, verificationSource: optionalText(100),
  }).passthrough().default({}),
});

export type IntegrationEventInput = z.infer<typeof integrationEventSchema>;
