import { beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../netlify/functions/_shared/db';
import { getAuth } from '../netlify/functions/_shared/auth';
import { handlePhase2 } from '../netlify/functions/_shared/phase2-routes';

const path = '/admin/withdrawals/42/proof';
const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64');

describe('withdrawal payment proof', () => {
  const session = {
    expiresAt: new Date(Date.now() + 60000),
    user: { id: 1n, role: 'ADMIN', status: 'ACTIVE' },
  };
  const request = (method: 'GET' | 'POST', bytes = image) => new Request('https://example.test' + path, {
    method,
    headers: { cookie: 'referral_crm_session=test', 'content-type': 'image/png' },
    body: method === 'POST' ? new Uint8Array(bytes) : undefined,
  });
  const call = async (req: Request) => handlePhase2(req, path, req.method, await getAuth(req));

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(prisma.session, 'findUnique').mockResolvedValue(session as never);
    vi.spyOn(prisma.withdrawal, 'findUnique').mockResolvedValue({ status: 'PAID' } as never);
    vi.spyOn(prisma.withdrawalProof, 'create').mockResolvedValue({ uploadedAt: new Date() } as never);
    vi.spyOn(prisma.withdrawalProof, 'findUnique').mockResolvedValue({ mimeType: 'image/png', image } as never);
    vi.spyOn(prisma.auditLog, 'create').mockResolvedValue({} as never);
  });

  it('blocks developer reads and writes before accessing the proof', async () => {
    vi.mocked(prisma.session.findUnique).mockResolvedValue({
      ...session, user: { ...session.user, role: 'DEVELOPER' },
    } as never);
    for (const method of ['GET', 'POST'] as const) {
      await expect(call(request(method))).rejects.toMatchObject({ status: 403 });
    }
    expect(prisma.withdrawalProof.findUnique).not.toHaveBeenCalled();
    expect(prisma.withdrawalProof.create).not.toHaveBeenCalled();
  });

  it('stores a paid receipt and returns a private, non-cacheable preview', async () => {
    const uploaded = await call(request('POST'));
    expect(uploaded?.status).toBe(201);
    expect(prisma.withdrawalProof.create).toHaveBeenCalledWith(expect.objectContaining({
      data: { withdrawalId: 42n, mimeType: 'image/png', image },
    }));
    const preview = await call(request('GET'));
    expect(preview?.headers.get('cache-control')).toContain('no-store');
    expect(await preview?.json()).toEqual({ image: 'data:image/png;base64,' + image.toString('base64') });
  });

  it('rejects invalid images, oversized files and unpaid withdrawals', async () => {
    await expect(call(request('POST', Buffer.from('invalid')))).rejects.toMatchObject({ status: 422 });
    await expect(call(request('POST', Buffer.alloc(2097153)))).rejects.toMatchObject({ status: 413 });
    vi.mocked(prisma.withdrawal.findUnique).mockResolvedValue({ status: 'PROCESSING' } as never);
    await expect(call(request('POST'))).rejects.toMatchObject({ status: 409 });
    expect(prisma.withdrawalProof.create).not.toHaveBeenCalled();
  });
});
