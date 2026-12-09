import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { ApiError } from './http';

const MAX_SKEW_SECONDS = 300;
function masterKey() {
  const value = process.env.INTEGRATION_ENCRYPTION_KEY;
  if (!value) throw new Error('INTEGRATION_ENCRYPTION_KEY is not configured.');
  const key = Buffer.from(value, 'base64');
  if (key.length !== 32) throw new Error('INTEGRATION_ENCRYPTION_KEY must be a base64-encoded 32-byte key.');
  return key;
}
export function encryptSecret(secret: string) {
  const iv = randomBytes(12); const cipher = createCipheriv('aes-256-gcm', masterKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return `${iv.toString('base64url')}.${cipher.getAuthTag().toString('base64url')}.${encrypted.toString('base64url')}`;
}
export function decryptSecret(value: string) {
  const [iv, tag, encrypted] = value.split('.').map(v => Buffer.from(v, 'base64url'));
  if (!iv || !tag || !encrypted) throw new Error('Invalid encrypted credential.');
  const decipher = createDecipheriv('aes-256-gcm', masterKey(), iv); decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}
export function signIntegrationPayload(secret: string, timestamp: string, rawBody: string) {
  return createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('base64url');
}
export function verifyIntegrationSignature(secret: string, timestamp: string, rawBody: string, provided: string, now = Date.now()) {
  const timestampMs = Number(timestamp) * 1000;
  if (!Number.isFinite(timestampMs) || Math.abs(now - timestampMs) > MAX_SKEW_SECONDS * 1000) throw new ApiError(401, 'Signature timestamp is expired.', 'SIGNATURE_EXPIRED');
  const expected = Buffer.from(signIntegrationPayload(secret, timestamp, rawBody)); const actual = Buffer.from(provided || '');
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) throw new ApiError(401, 'Integration signature is invalid.', 'INVALID_SIGNATURE');
}
