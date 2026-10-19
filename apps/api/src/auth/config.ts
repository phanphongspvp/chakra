export function authConfig(env: NodeJS.ProcessEnv = process.env) {
  const value = env.APP_ORIGIN ?? (env.NODE_ENV === 'production' ? '' : 'http://localhost:5173');
  try {
    const url = new URL(value);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.origin !== value || url.username || url.password ||
        (url.protocol !== 'https:' && !(env.NODE_ENV !== 'production' && local && url.protocol === 'http:'))) {
      throw new Error();
    }
    const secure = url.protocol === 'https:';
    return { origin: url.origin, secure, cookieName: secure ? '__Host-chakra-session' : 'chakra-session' };
  } catch {
    throw new Error('APP_ORIGIN phải là nguồn HTTPS; HTTP chỉ dành cho localhost ngoài production.');
  }
}
export type AuthConfig = ReturnType<typeof authConfig>;
