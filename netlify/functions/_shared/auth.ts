import argon2 from 'argon2';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { parse, serialize } from 'cookie';
import type { UserRole } from '@prisma/client';
import { prisma } from './db';
import { ApiError } from './http';

const COOKIE = process.env.SESSION_COOKIE_NAME || 'referral_crm_session';
const hash = (v: string) => createHash('sha256').update(v).digest('hex');
export const hashPassword = (password: string) => argon2.hash(password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
export const verifyPassword = (hashValue: string, password: string) => argon2.verify(hashValue, password);
export const sessionCookie = (token: string, expires: Date) => serialize(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', expires });
export const clearSessionCookie = () => serialize(COOKIE, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', maxAge: 0 });
export async function createSession(userId: bigint, request: Request) {
  const token = randomBytes(32).toString('base64url');
  const csrfToken = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + Number(process.env.SESSION_TTL_HOURS || 168) * 3600000);
  await prisma.session.deleteMany({ where: { OR: [{ expiresAt: { lte: new Date() } }, { userId, user: { status: 'INACTIVE' } }] } });
  const existing = await prisma.session.findMany({ where: { userId }, select: { id: true }, orderBy: { lastSeenAt: 'desc' }, skip: 9 });
  if (existing.length) await prisma.session.deleteMany({ where: { id: { in: existing.map(session => session.id) } } });
  await prisma.session.create({ data: { tokenHash: hash(token), csrfTokenHash: hash(csrfToken), userId, expiresAt: expires, userAgent: request.headers.get('user-agent')?.slice(0, 500), ipAddress: request.headers.get('x-nf-client-connection-ip')?.slice(0, 64) } });
  return { token, csrfToken, expires };
}
export async function getAuth(request: Request, roles?: UserRole[]) {
  const token = parse(request.headers.get('cookie') || '')[COOKIE];
  if (!token) throw new ApiError(401, 'Please sign in to continue.', 'UNAUTHENTICATED');
  const session = await prisma.session.findUnique({ where: { tokenHash: hash(token) }, include: { user: { include: { developerProfile: true } } } });
  if (!session || session.expiresAt <= new Date() || session.user.status !== 'ACTIVE') {
    if (session) await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    throw new ApiError(401, 'Your session has expired. Please sign in again.', 'SESSION_EXPIRED');
  }
  if (roles && !roles.includes(session.user.role)) throw new ApiError(403, 'You do not have permission to perform this action.', 'FORBIDDEN');
  return { session, user: session.user };
}
export async function requireCsrf(request: Request, csrfTokenHash: string) {
  const provided = request.headers.get('x-csrf-token');
  if (!provided) throw new ApiError(403, 'Security token is missing. Refresh and try again.', 'CSRF_INVALID');
  const a = Buffer.from(hash(provided)); const b = Buffer.from(csrfTokenHash);
  if (a.length !== b.length || !timingSafeEqual(a, b)) throw new ApiError(403, 'Security token is invalid. Refresh and try again.', 'CSRF_INVALID');
}
export async function rotateCsrf(sessionId: bigint) {
  const csrfToken = randomBytes(32).toString('base64url');
  await prisma.session.update({ where: { id: sessionId }, data: { csrfTokenHash: hash(csrfToken), lastSeenAt: new Date() } });
  return csrfToken;
}
export async function audit(actorUserId: bigint | null, action: string, entityType: string, entityId: bigint | string | null, request: Request, metadata?: object) {
  const safeMetadata = metadata ? JSON.parse(JSON.stringify(metadata, (_key, value) => typeof value === 'bigint' ? value.toString() : value)) : undefined;
  await prisma.auditLog.create({ data: { actorUserId, action, entityType, entityId: entityId === null ? null : String(entityId), ipAddress: request.headers.get('x-nf-client-connection-ip')?.slice(0, 64), metadata: safeMetadata } });
}
