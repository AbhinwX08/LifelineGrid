# External Notification Provider Integration Boundary

`backend/src/modules/notifications/notification-provider.ts` defines a provider-neutral adapter interface with delivery states `QUEUED`, `PROCESSING`, `SENT_TO_PROVIDER`, `DELIVERED`, `FAILED`, `RETRY_PENDING`, and `UNAVAILABLE`.
Currently `IN_APP` is the only active delivery channel (`NONE_CONFIGURED` returns `UNAVAILABLE`). Activating external SMS/email/push requires approved vendor credentials and env configuration — no messages are fabricated.
