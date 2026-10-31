import { healthResponseSchema, type HealthResponse } from '@companion/shared';

export async function fetchHealth(signal: AbortSignal): Promise<HealthResponse> {
  const response = await fetch('/api/health', { signal });
  if (!response.ok) throw new Error(`Health request failed: HTTP ${response.status}`);
  const body: unknown = await response.json();
  return healthResponseSchema.parse(body);
}
