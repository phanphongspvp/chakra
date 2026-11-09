/*
 * Service worker của AI Speaking Companion.
 *
 * File nguồn này được chép nguyên vào dist; `vite.config.ts` thay các chỗ giữ chỗ
 * bằng danh sách precache và mã phiên bản của từng bản build.
 * Chỉ đăng ký ở bản production (xem `src/pwa/usePwaUpdate.ts`).
 *
 * Quy tắc riêng tư: không cache request `/api` hay request khác origin. Cache
 * chỉ chứa khung giao diện tĩnh, font và biểu tượng.
 */
const CACHE_PREFIX = 'companion-shell-';
const CACHE_VERSION = '__CHAKRA_PWA_VERSION__';
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;
// eslint-disable-next-line no-undef -- build thay bằng danh sách URL thật (xem vite.config.ts).
const PRECACHE_URLS = __CHAKRA_PWA_PRECACHE__;
const APP_SHELL_URL = '/';
const OFFLINE_DOCUMENT = '<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>AI Speaking Companion</title></head><body><p>Ứng dụng chưa có bản lưu ngoại tuyến. Hãy kết nối mạng rồi mở lại. · The app has no offline copy yet. Connect to the internet and open it again.</p></body></html>';

/** Chỉ request GET cùng origin, ngoài `/api`, mới được đụng tới cache. */
function isCacheable(request) {
  if (request.method !== 'GET') return false;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;
  return url.pathname !== '/api' && !url.pathname.startsWith('/api/');
}

async function precache() {
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(PRECACHE_URLS.map((url) => new Request(url, { cache: 'reload' })));
}

async function cleanupOldCaches() {
  const names = await caches.keys();
  await Promise.all(names
    .filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
    .map((name) => caches.delete(name)));
  await self.clients.claim();
}

async function handleNavigation(request) {
  try {
    return await fetch(request);
  } catch {
    const cache = await caches.open(CACHE_NAME);
    // Bỏ qua `Vary` (Vite/Cloudflare có thể thêm `Vary: Origin`) để bản precache
    // vẫn khớp với request điều hướng thật.
    const shell = await cache.match(APP_SHELL_URL, { ignoreVary: true });
    return shell ?? new Response(OFFLINE_DOCUMENT, {
      status: 503,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }
}

async function handleStatic(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, { ignoreVary: true });
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') await cache.put(request, response.clone());
    return response;
  } catch {
    return new Response('', { status: 504 });
  }
}

// Không gọi skipWaiting ở đây: bản mới chờ người dùng bấm "Tải lại" để tránh
// đổi mã giữa lúc đang ghi âm hoặc đang gửi một lượt.
self.addEventListener('install', (event) => {
  event.waitUntil(precache());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(cleanupOldCaches());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') void self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (!isCacheable(request)) return;
  event.respondWith(request.mode === 'navigate' ? handleNavigation(request) : handleStatic(request));
});
