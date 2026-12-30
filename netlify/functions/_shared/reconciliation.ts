import { z } from 'zod';
import { prisma } from './db';
import { integrationEventSchema } from './integration-types';
import { processIntegrationEvent } from './integration-processor';
import { runShopifyPartnerSync } from './shopify-partner-sync';

const PAGE_SIZE = 100;
const MAX_PAGES_PER_APP = 100;
const MAX_EVENTS_PER_APP = 10_000;

const reconciliationPageSchema = z.object({
  events: z.array(z.unknown()).max(250).default([]),
  hasMore: z.boolean().default(false),
  nextCursor: z.string().min(1).max(1000).nullable().optional(),
});

export function parseReconciliationPage(value: unknown) {
  const page = reconciliationPageSchema.parse(value);
  if (page.hasMore && !page.nextCursor) throw new Error('Connector returned hasMore without a nextCursor.');
  return page;
}

export async function releaseHeldCommissions(now = new Date(), commissionIds?: bigint[]) {
  const eligible = await prisma.commission.findMany({
    where: {
      ...(commissionIds ? { id: { in: commissionIds } } : {}),
      status: 'VERIFIED', holdUntil: { lte: now }, billingTransaction: { verificationStatus: 'VERIFIED' },
    },
    take: 200,
  });
  let released = 0;
  for (const commission of eligible) {
    await prisma.$transaction(async tx => {
      const current = await tx.commission.findUnique({ where: { id: commission.id } });
      if (!current || current.status !== 'VERIFIED') return;
      await tx.walletLedger.create({ data: { developerId: current.developerId, commissionId: current.id, type: 'COMMISSION_CREDIT', amount: current.amount, currency: current.currency, description: `Verified commission ${current.id}`, idempotencyKey: `commission:${current.id}:credit` } });
      await tx.commission.update({ where: { id: current.id }, data: { status: 'AVAILABLE', availableAt: now } });
      released++;
    }).catch(error => {
      if (!(typeof error === 'object' && error && 'code' in error && error.code === 'P2002')) throw error;
    });
  }
  return released;
}

export async function runReconciliation(type: 'DAILY_RECONCILIATION'|'MONTHLY_RECONCILIATION'|'MANUAL', appId?: string) {
  const numericAppId = appId ? BigInt(appId) : undefined;
  const day = new Date().toISOString().slice(0, 10);
  const lockKey = type === 'MANUAL' ? `${type}:${appId ?? 'all'}:${Date.now()}` : `${type}:${appId ?? 'all'}:${day}`;
  const existing = await prisma.syncJob.findUnique({ where: { lockKey } });
  if (existing && ['RUNNING', 'COMPLETED'].includes(existing.status)) return existing;
  const job = existing
    ? await prisma.syncJob.update({ where: { id: existing.id }, data: { status: 'RUNNING', startedAt: new Date() } })
    : await prisma.syncJob.create({ data: { type, appId: numericAppId, lockKey, status: 'RUNNING', startedAt: new Date() } });

  try {
    if (process.env.SHOPIFY_PARTNER_ID && process.env.SHOPIFY_PARTNER_API_TOKEN) {
      try {
        const result = await runShopifyPartnerSync(appId);
        const released = type === 'MONTHLY_RECONCILIATION' || type === 'DAILY_RECONCILIATION' ? await releaseHeldCommissions() : 0;
        return await prisma.syncJob.update({ where: { id: job.id }, data: { status: 'COMPLETED', processedCount: result.processed + released, failureCount: 0, completedAt: new Date(), lastError: null } });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Shopify Partner API sync failed';
        if (numericAppId) await prisma.shopifyApp.update({ where: { id: numericAppId }, data: { integrationStatus: 'ERROR', lastIntegrationError: message } }).catch(() => undefined);
        return await prisma.syncJob.update({ where: { id: job.id }, data: { status: 'FAILED', failureCount: 1, lastError: message, completedAt: new Date() } });
      }
    }
    const apps = await prisma.shopifyApp.findMany({
      where: { isActive: true, ...(numericAppId ? { id: numericAppId } : {}) },
      select: { id: true, connectorBaseUrl: true },
    });
    let processed = 0;
    let failures = 0;

    for (const app of apps) {
      if (!app.connectorBaseUrl) continue;
      try {
        const token = process.env.CONNECTOR_RECONCILIATION_TOKEN;
        if (!token) throw new Error('CONNECTOR_RECONCILIATION_TOKEN is not configured.');
        const endpoint = `${app.connectorBaseUrl.replace(/\/$/, '')}/internal/referral-crm/reconcile`;
        const seenCursors = new Set<string>();
        let cursor: string | null = null;
        let appEventCount = 0;

        for (let pageNumber = 1; pageNumber <= MAX_PAGES_PER_APP; pageNumber++) {
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
            body: JSON.stringify({ appId: app.id.toString(), type, cursor, pageSize: PAGE_SIZE }),
          });
          if (!response.ok) throw new Error(`Connector returned HTTP ${response.status}`);
          const page = parseReconciliationPage(await response.json());

          for (const rawEvent of page.events) {
            const event = integrationEventSchema.parse(rawEvent);
            if (event.appId !== app.id.toString()) throw new Error('Connector returned an event for a different app.');
            await processIntegrationEvent(event, rawEvent as object);
            appEventCount++;
            processed++;
            if (appEventCount > MAX_EVENTS_PER_APP) throw new Error(`Connector exceeded the ${MAX_EVENTS_PER_APP} event reconciliation limit.`);
          }

          if (!page.hasMore) break;
          const nextCursor = page.nextCursor!;
          if (seenCursors.has(nextCursor)) throw new Error('Connector returned a repeated reconciliation cursor.');
          seenCursors.add(nextCursor);
          cursor = nextCursor;
          if (pageNumber === MAX_PAGES_PER_APP) throw new Error(`Connector exceeded the ${MAX_PAGES_PER_APP} page reconciliation limit.`);
        }
      } catch (error) {
        failures++;
        await prisma.shopifyApp.update({
          where: { id: app.id },
          data: { integrationStatus: 'ERROR', lastIntegrationError: error instanceof Error ? error.message : 'Reconciliation failed' },
        });
      }
    }

    if (type === 'MONTHLY_RECONCILIATION' || type === 'DAILY_RECONCILIATION') processed += await releaseHeldCommissions();
    return await prisma.syncJob.update({
      where: { id: job.id },
      data: { status: failures ? 'FAILED' : 'COMPLETED', processedCount: processed, failureCount: failures, completedAt: new Date(), lastError: failures ? `${failures} connector(s) failed` : null },
    });
  } catch (error) {
    return prisma.syncJob.update({
      where: { id: job.id },
      data: { status: 'FAILED', lastError: error instanceof Error ? error.message : 'Job failed', completedAt: new Date() },
    });
  }
}
