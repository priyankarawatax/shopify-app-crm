import { describe, expect, it } from 'vitest';
import { parseReconciliationPage } from '../netlify/functions/_shared/reconciliation';

describe('reconciliation pagination', () => {
  it('accepts a final page without pagination fields', () => {
    expect(parseReconciliationPage({ events: [] })).toEqual({ events: [], hasMore: false });
  });

  it('accepts a page with an opaque next cursor', () => {
    const page = parseReconciliationPage({ events: [{ eventId: 'evt-1' }], hasMore: true, nextCursor: 'opaque-2' });
    expect(page.hasMore).toBe(true);
    expect(page.nextCursor).toBe('opaque-2');
  });

  it('rejects hasMore when the connector omits nextCursor', () => {
    expect(() => parseReconciliationPage({ events: [], hasMore: true })).toThrow(/nextCursor/);
  });

  it('rejects oversized connector pages', () => {
    expect(() => parseReconciliationPage({ events: Array.from({ length: 251 }, (_, index) => ({ index })) })).toThrow();
  });
});
