import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../netlify/functions/api';
import { prisma } from '../netlify/functions/_shared/db';

const currentDomain = 'old-name.myshopify.com';
const newDomain = '40hvvr-j5.myshopify.com';
const updateStore = vi.fn();
const writeAudit = vi.fn();
const patch = (shopDomain = newDomain) => handler(new Request('https://example.test/api/admin/stores/42/domain', {
  method: 'PATCH',
  headers: { cookie: 'referral_crm_session=test', 'x-csrf-token': 'test-token' },
  body: JSON.stringify({ currentDomain, shopDomain }),
}));

const session = (role: string) => ({
  expiresAt: new Date(Date.now() + 60000),
  csrfTokenHash: createHash('sha256').update('test-token').digest('hex'),
  user: { id: 1n, role, status: 'ACTIVE' },
});

describe('developer store registration', () => {
  const submit = () => handler(new Request('https://example.test/api/developer/stores', {
    method: 'POST',
    headers: { cookie: 'referral_crm_session=test', 'x-csrf-token': 'test-token' },
    body: JSON.stringify({ shopDomain: 'https://40HVVR-J5.myshopify.com/admin' }),
  }));

  beforeEach(() => {
    vi.restoreAllMocks();
    const developer = session('DEVELOPER');
    vi.spyOn(prisma.session, 'findUnique').mockResolvedValue({
      ...developer, user: { ...developer.user, developerProfile: { id: 7n } },
    } as never);
    vi.spyOn(prisma.shopifyStore, 'create').mockRejectedValue(new Prisma.PrismaClientKnownRequestError('Unique constraint', {
      code: 'P2002', clientVersion: '6.19.0',
    }));
    vi.spyOn(prisma.auditLog, 'create').mockResolvedValue({} as never);
  });

  it('blocks a domain registered to another developer without exposing their identity', async () => {
    const lookup = vi.spyOn(prisma.shopifyStore, 'findUnique').mockResolvedValue({ id: 42n, developerId: 9n } as never);
    const response = await submit();
    expect(response.status).toBe(409);
    expect((await response.json()).error.message).toContain('Another developer');
    expect(lookup).toHaveBeenCalledWith(expect.objectContaining({ where: { shopDomain: newDomain } }));
    expect(prisma.shopifyStore.create).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).toHaveBeenCalledOnce();
  });

  it('points the developer to My Stores when they already own the domain', async () => {
    vi.spyOn(prisma.shopifyStore, 'findUnique').mockResolvedValue({ id: 42n, developerId: 7n } as never);
    const response = await submit();
    expect(response.status).toBe(409);
    expect((await response.json()).error.message).toContain('My Stores');
    expect(prisma.shopifyStore.create).not.toHaveBeenCalled();
  });

  it('reports the same conflict if a concurrent submission wins the unique domain', async () => {
    vi.spyOn(prisma.shopifyStore, 'findUnique').mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 42n, developerId: 9n } as never);
    const response = await submit();
    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('STORE_ALREADY_CLAIMED');
  });
});

describe('admin store domain correction', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.spyOn(prisma.session, 'findUnique').mockResolvedValue(session('ADMIN') as never);
    updateStore.mockResolvedValue({ count: 1 });
    vi.spyOn(prisma, '$transaction').mockImplementation(async callback =>
      callback({ shopifyStore: { updateMany: updateStore }, auditLog: { create: writeAudit } } as never));
  });

  it('updates only the selected store and records both domains', async () => {
    const response = await patch('https://40HVVR-J5.myshopify.com/admin');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ shopDomain: newDomain });
    expect(updateStore).toHaveBeenCalledWith({
      where: { id: 42n, shopDomain: currentDomain }, data: { shopDomain: newDomain },
    });
    expect(writeAudit).toHaveBeenCalledWith({ data: expect.objectContaining({
      actorUserId: 1n, metadata: { previousDomain: currentDomain, shopDomain: newDomain },
    }) });
  });

  it('blocks developers before any store or audit changes', async () => {
    vi.mocked(prisma.session.findUnique).mockResolvedValue(session('DEVELOPER') as never);
    expect((await patch()).status).toBe(403);
    expect(updateStore).not.toHaveBeenCalled();
    expect(writeAudit).not.toHaveBeenCalled();
  });

  it('rejects a storefront URL and an unchanged domain', async () => {
    expect((await patch('example.com')).status).toBe(422);
    expect((await patch(currentDomain)).status).toBe(422);
    expect(updateStore).not.toHaveBeenCalled();
  });

  it('rejects stale edits and duplicate domains without logging a successful change', async () => {
    updateStore.mockResolvedValueOnce({ count: 0 });
    expect((await patch()).status).toBe(409);
    updateStore.mockRejectedValueOnce(new Prisma.PrismaClientKnownRequestError('Unique constraint', {
      code: 'P2002', clientVersion: '6.19.0',
    }));
    const duplicate = await patch();
    expect(duplicate.status).toBe(409);
    expect((await duplicate.json()).error.code).toBe('STORE_ALREADY_CLAIMED');
    expect(writeAudit).not.toHaveBeenCalled();
  });
});
