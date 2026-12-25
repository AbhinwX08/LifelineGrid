export interface ApiMeta {
  requestId: string;
  timestamp: string;
  version: string;
}

export interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
  meta: ApiMeta;
}

export interface ApiErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Array<{ field?: string; message: string }>;
  };
  meta: ApiMeta;
}

export interface ReadinessData {
  status: 'ready' | 'degraded' | 'foundation_only';
  service: string;
  phase: string;
  database: {
    status: 'not_configured' | 'connected' | 'disconnected';
    engine?: 'none' | 'postgres' | 'pglite';
    postgisAvailable: boolean;
    schemaMigrationsCount?: number;
    latencyMs?: number;
    message: string;
  };
  integrations: {
    mapProvider: string;
    routingProvider: string;
    trafficProvider: string;
    telemetryMode: string;
  };
  disclaimer: string;
}

export interface ModuleRegistryItem {
  key: string;
  basePath: string;
  plannedPrompt: string;
  status: 'implemented' | 'planned';
  summary: string;
}
