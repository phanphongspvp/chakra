import { sessionResponseSchema } from '@companion/shared';
import { apiUrl } from './api';

export class AuthError extends Error {
  constructor(public status: number) { super('Không thể xác thực.'); }
}

export async function authRequest(path: string, init: RequestInit = {}) {
  const response = await fetch(apiUrl(`/auth/${path}`), {
    credentials: 'include', cache: 'no-store',
    ...init,
    signal: init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(5000)]) : AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new AuthError(response.status);
  return response;
}

export async function currentSession(signal: AbortSignal) {
  const response = await authRequest('me', { signal });
  return sessionResponseSchema.parse(await response.json());
}
