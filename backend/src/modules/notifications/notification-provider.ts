/**
 * Provider-neutral external notification adapter boundary (Prompt 09 Phase 3, Prompt 8 SEC-06).
 *
 * Truthfulness contract:
 * - IN_APP notifications remain the reliable, active delivery channel.
 * - External SMS / email / push providers stay UNAVAILABLE until explicitly configured
 *   via environment variables (`NOTIFICATION_PROVIDER_MODE=email_webhook`).
 * - Never claims SENT_TO_PROVIDER or DELIVERED without an HTTP 2xx provider response.
 * - Never logs API keys, webhook secrets, or raw authentication tokens.
 */

import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';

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

export interface EmailWebhookConfig {
  webhookUrl: string;
  apiKey?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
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

/**
 * Provider-neutral HTTPS email/notification webhook adapter.
 * Uses bounded timeout, never logs secrets/tokens, and returns SENT_TO_PROVIDER
 * strictly upon receiving HTTP 2xx from the configured provider endpoint.
 * Does NOT claim DELIVERED merely because a request was queued.
 */
export function createEmailWebhookProvider(
  config: EmailWebhookConfig
): ExternalNotificationProvider {
  const timeoutMs = config.timeoutMs ?? 5_000;
  const fetchFn = config.fetchImpl ?? globalThis.fetch;

  return {
    name: 'EMAIL_WEBHOOK',
    isConfigured: true,
    async send(payload) {
      if (payload.channel !== 'EMAIL') {
        return {
          status: 'UNAVAILABLE',
          providerName: 'EMAIL_WEBHOOK',
          error: `Channel ${payload.channel} is not configured on EMAIL_WEBHOOK adapter.`,
        };
      }

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'Idempotency-Key': payload.idempotencyKey,
        };
        if (config.apiKey) {
          headers['Authorization'] = `Bearer ${config.apiKey}`;
        }

        const response = await fetchFn(config.webhookUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            recipientRef: payload.recipientRef,
            channel: payload.channel,
            title: payload.title,
            body: payload.body,
            idempotencyKey: payload.idempotencyKey,
          }),
          signal: controller.signal,
        });

        if (!response.ok) {
          logger.warn(
            { provider: 'EMAIL_WEBHOOK', statusCode: response.status, channel: payload.channel },
            'External email webhook returned non-2xx status'
          );
          return {
            status: 'FAILED',
            providerName: 'EMAIL_WEBHOOK',
            error: `Email provider rejected request with HTTP ${response.status}.`,
          };
        }

        let providerMessageRef: string | undefined;
        try {
          const json = (await response.json()) as { messageId?: unknown; id?: unknown };
          if (typeof json.messageId === 'string' && json.messageId.trim()) {
            providerMessageRef = json.messageId.trim();
          } else if (typeof json.id === 'string' && json.id.trim()) {
            providerMessageRef = json.id.trim();
          }
        } catch {
          // Plain 202/204 acceptance with no JSON body is valid.
        }

        return {
          status: 'SENT_TO_PROVIDER',
          providerName: 'EMAIL_WEBHOOK',
          ...(providerMessageRef ? { providerMessageRef } : {}),
        };
      } catch (err) {
        const isTimeout = err instanceof Error && err.name === 'AbortError';
        logger.warn(
          { provider: 'EMAIL_WEBHOOK', reason: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR' },
          'External email webhook delivery failed'
        );
        return {
          status: 'FAILED',
          providerName: 'EMAIL_WEBHOOK',
          error: isTimeout
            ? 'Email provider request timed out.'
            : 'Unable to reach configured email provider.',
        };
      } finally {
        clearTimeout(timeoutId);
      }
    },
  };
}

export function getExternalNotificationProvider(): ExternalNotificationProvider {
  const mode = process.env['NOTIFICATION_PROVIDER_MODE'] ?? env.NOTIFICATION_PROVIDER_MODE;
  const webhookUrl = (process.env['NOTIFICATION_WEBHOOK_URL'] ?? env.NOTIFICATION_WEBHOOK_URL ?? '').trim();
  const apiKey = process.env['NOTIFICATION_API_KEY'] ?? env.NOTIFICATION_API_KEY ?? '';
  const timeoutMs = Number(process.env['NOTIFICATION_TIMEOUT_MS'] ?? env.NOTIFICATION_TIMEOUT_MS);

  if (mode === 'email_webhook' && webhookUrl) {
    return createEmailWebhookProvider({
      webhookUrl,
      apiKey: apiKey || undefined,
      timeoutMs: Number.isFinite(timeoutMs) && timeoutMs >= 500 ? timeoutMs : 5_000,
    });
  }

  return disabledExternalNotificationProvider;
}
