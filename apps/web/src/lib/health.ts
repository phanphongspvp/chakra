import { healthResponseSchema, type HealthResponse } from '@companion/shared';
import { apiUrl } from './api';

export async function fetchHealth(signal: AbortSignal): Promise<HealthResponse> {
  const response = await fetch(apiUrl('/health'), { signal });
  if (!response.ok) throw new Error(`Health request failed: HTTP ${response.status}`);
  const body: unknown = await response.json();
  return healthResponseSchema.parse(body);
}
