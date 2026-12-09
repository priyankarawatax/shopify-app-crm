import { describe, expect, it } from 'vitest';
import { ApiError, body, requireSameOrigin } from '../netlify/functions/_shared/http';

describe('HTTP security boundaries', () => {
  it('allows same-origin browser mutations', () => {
    const request = new Request('https://crm.example.com/api/test', { method: 'POST', headers: { origin: 'https://crm.example.com', 'sec-fetch-site': 'same-origin' } });
    expect(() => requireSameOrigin(request)).not.toThrow();
  });

  it('rejects cross-site browser mutations', () => {
    const request = new Request('https://crm.example.com/api/test', { method: 'POST', headers: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' } });
    expect(() => requireSameOrigin(request)).toThrowError(ApiError);
    try { requireSameOrigin(request); } catch (error) { expect((error as ApiError).code).toBe('ORIGIN_FORBIDDEN'); }
  });

  it('rejects oversized JSON bodies before parsing', async () => {
    const request = new Request('https://crm.example.com/api/test', { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': String(300 * 1024) }, body: '{}' });
    await expect(body(request)).rejects.toMatchObject({ status: 413, code: 'PAYLOAD_TOO_LARGE' });
  });
});
