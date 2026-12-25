/**
 * Provider-neutral external notification adapter boundary (Prompt 09 Phase 3).
 *
 * Truthfulness contract:
 * - IN_APP notifications remain the reliable, active delivery channel.
 * - External SMS / email / push providers are DISABLED until real approved
 *   credentials and endpoints are configured via environment variables.
 * - Never claims SENT_TO_PROVIDER or DELIVERED without real provider confirmation!
 */

export type NotificationChannel = 'IN_APP' | 'SMS' | 'EMAIL' | 'PUSH';

export type DeliveryStatus =
  | 'QUEUED'
  | 'PROCESSING'
  | 'SENT_TO_PROVIDER'
  | 'DELIVERED'
  | 'FAILED'
  | 'RETRY_PENDING'
  | 'UNAVAILABLE';

export interface ExternalNotificationPayload {
  recipientRef: string; // Masked/internal reference — never unnecessary patient PII
  channel: Exclude<NotificationChannel, 'IN_APP'>;
  title: string;
  body: string;
  idempotencyKey: string;
}

export interface ProviderDeliveryResult {
  status: DeliveryStatus;
  providerName: string;
  providerMessageRef?: string;
  error?: string;
}

export interface ExternalNotificationProvider {
  readonly name: string;
  readonly isConfigured: boolean;
  send(payload: ExternalNotificationPayload): Promise<ProviderDeliveryResult>;
}

export const disabledExternalNotificationProvider: ExternalNotificationProvider = {
  name: 'NONE_CONFIGURED',
  isConfigured: false,
  async send(_payload) {
    return {
      status: 'UNAVAILABLE',
      providerName: 'NONE_CONFIGURED',
      error:
        'External notification provider is not configured. Using reliable IN_APP delivery only.',
    };
  },
};

export function getExternalNotificationProvider(): ExternalNotificationProvider {
  // Future activation requires explicit provider selection & approved credentials
  // (e.g. NOTIFICATION_PROVIDER + API keys). Kept disabled by default.
  return disabledExternalNotificationProvider;
}
