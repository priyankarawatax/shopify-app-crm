import { createHmac } from 'node:crypto';
export function signEvent(secret: string, timestamp: string, rawBody: string) { return createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('base64url'); }
