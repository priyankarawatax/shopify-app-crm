import { ZodError } from 'zod';

const MAX_JSON_BODY_BYTES = 256 * 1024;

export class ApiError extends Error {
  constructor(public status: number, message: string, public code = 'REQUEST_ERROR', public details?: unknown) { super(message); }
}
const jsonSafe = (data: unknown) => JSON.parse(JSON.stringify(data, (_key, value) => typeof value === 'bigint' ? value.toString() : value));
export const json = (data: unknown, status = 200, headers: HeadersInit = {}) => Response.json(jsonSafe(data), { status, headers: { 'Cache-Control': 'no-store, max-age=0', 'X-Content-Type-Options': 'nosniff', ...headers } });
export async function body<T>(request: Request): Promise<T> {
  const declaredLength = Number(request.headers.get('content-length') || 0);
  if (declaredLength > MAX_JSON_BODY_BYTES) throw new ApiError(413, 'Request body is too large.', 'PAYLOAD_TOO_LARGE');
  const raw = await request.text();
  if (Buffer.byteLength(raw, 'utf8') > MAX_JSON_BODY_BYTES) throw new ApiError(413, 'Request body is too large.', 'PAYLOAD_TOO_LARGE');
  try { return JSON.parse(raw) as T; } catch { throw new ApiError(400, 'A valid JSON body is required.', 'INVALID_JSON'); }
}
export function requireSameOrigin(request: Request) {
  const fetchSite = request.headers.get('sec-fetch-site');
  if (fetchSite === 'cross-site') throw new ApiError(403, 'Cross-site requests are not allowed.', 'ORIGIN_FORBIDDEN');
  const origin = request.headers.get('origin');
  if (!origin) return;
  let originUrl: URL;
  try { originUrl = new URL(origin); } catch { throw new ApiError(403, 'Request origin is invalid.', 'ORIGIN_FORBIDDEN'); }
  const requestUrl = new URL(request.url);
  const configuredOrigin = process.env.APP_URL ? new URL(process.env.APP_URL).origin : requestUrl.origin;
  if (originUrl.origin !== requestUrl.origin && originUrl.origin !== configuredOrigin) throw new ApiError(403, 'Cross-site requests are not allowed.', 'ORIGIN_FORBIDDEN');
}
export function handleError(error: unknown) {
  if (error instanceof ApiError) return json({ error: { code: error.code, message: error.message, details: error.details } }, error.status);
  if (error instanceof ZodError) return json({ error: { code: 'VALIDATION_ERROR', message: 'Please correct the highlighted fields.', details: error.flatten().fieldErrors } }, 422);
  if (typeof error === 'object' && error && 'code' in error && error.code === 'P2002') return json({ error: { code: 'CONFLICT', message: 'A record with those details already exists.' } }, 409);
  console.error(error);
  return json({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' } }, 500);
}
