import type { ModuleRegistryItem, ReadinessData } from '../types/api';
import { apiGet } from './http-client';

export async function fetchReadiness(signal?: AbortSignal): Promise<ReadinessData> {
  const envelope = await apiGet<ReadinessData>('/health/ready', signal);
  return envelope.data;
}

export async function fetchModuleCatalog(signal?: AbortSignal): Promise<ModuleRegistryItem[]> {
  const envelope = await apiGet<{ modules: ModuleRegistryItem[] }>('/modules', signal);
  return envelope.data.modules;
}
