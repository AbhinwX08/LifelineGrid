# Real-Time SSE & Polling Fallback

`frontend/src/hooks/useMissionSse.ts` connects to the existing authenticated `GET /api/v1/missions/:missionId/stream` SSE endpoint with bounded exponential backoff, event ID deduplication, and cleanup on unmount/switch.
`MissionOperationsPanel` displays honest states (`LIVE CONNECTION`, `RECONNECTING`, `POLLING FALLBACK`, `CONNECTION UNAVAILABLE`) and automatically relaxes polling to `120s` during healthy SSE or resumes `30s` polling fallback when disconnected.
