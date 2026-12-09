export type CrmEventType = 'APP_INSTALLED'|'APP_UNINSTALLED'|'SUBSCRIPTION_ACTIVATED'|'SUBSCRIPTION_UPDATED'|'SUBSCRIPTION_CANCELLED'|'SUBSCRIPTION_EXPIRED'|'BILLING_PAYMENT_CONFIRMED'|'BILLING_PAYMENT_REFUNDED'|'INSTALLATION_RECONCILED'|'SUBSCRIPTION_RECONCILED';
export interface CrmEvent { eventId: string; eventType: CrmEventType; appId: string; shopDomain: string; installationId?: string; eventTimestamp: string; data: Record<string, unknown> }
export interface OutboxRecord { id: string; payload: CrmEvent; attempts: number; availableAt: Date }
export interface OutboxAdapter { enqueue(payload: CrmEvent): Promise<void>; next(limit: number): Promise<OutboxRecord[]>; markSent(id: string): Promise<void>; markFailed(id: string, error: string, retryAt: Date): Promise<void> }
export interface ConnectorConfig { crmBaseUrl: string; appId: string; keyId: string; secret: string; fetch?: typeof globalThis.fetch }
