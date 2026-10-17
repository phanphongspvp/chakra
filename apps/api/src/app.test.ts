import { afterEach, describe, expect, it } from 'vitest';
import { healthResponseSchema } from '@companion/shared';
import { buildApp } from './app.js';

describe('GET /health', () => {
  const app = buildApp();

  afterEach(async () => {
    await app.close();
  });

  it('returns HTTP 200 and the shared healthy response without a listening port', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.json()).toEqual({ status: 'ok' });
    expect(healthResponseSchema.parse(response.json())).toEqual({ status: 'ok' });
  });
});
