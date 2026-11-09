import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { loadEnv, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const webRoot = fileURLToPath(new URL('.', import.meta.url));
const distDir = resolve(webRoot, 'dist');

function listFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = resolve(directory, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}

/**
 * Thay danh sách precache và mã phiên bản trong `dist/sw.js` sau khi Vite đã
 * chép thư mục `public`. Nhờ vậy file nguồn `public/sw.js` vẫn đọc được và
 * mỗi bản build có cache riêng để dọn bản cũ khi service worker kích hoạt.
 */
function pwaServiceWorker(): Plugin {
  return {
    name: 'companion-pwa-service-worker',
    apply: 'build',
    closeBundle() {
      const swPath = resolve(distDir, 'sw.js');
      if (!existsSync(swPath)) throw new Error('Không tìm thấy dist/sw.js để tạo precache.');
      const entries = listFiles(distDir)
        .filter((file) => file !== swPath && !file.endsWith(`${sep}_headers`))
        .map((file) => {
          const path = relative(distDir, file).split(sep).join('/');
          return {
            url: path === 'index.html' ? '/' : `/${path}`,
            hash: createHash('sha256').update(readFileSync(file)).digest('hex'),
          };
        })
        .sort((a, b) => a.url.localeCompare(b.url));
      const version = createHash('sha256')
        .update(entries.map((entry) => `${entry.url}:${entry.hash}`).join('\n'))
        .digest('hex')
        .slice(0, 12);
      const urls = entries.map((entry) => entry.url);
      const source = readFileSync(swPath, 'utf8')
        .replace('const PRECACHE_URLS = __CHAKRA_PWA_PRECACHE__;', `const PRECACHE_URLS = ${JSON.stringify(urls)};`)
        .replace("'__CHAKRA_PWA_VERSION__'", JSON.stringify(version));
      if (source.includes('__CHAKRA_PWA_')) throw new Error('Chưa thay hết chỗ giữ chỗ trong dist/sw.js.');
      writeFileSync(swPath, source);
    },
  };
}

export default defineConfig(({ mode }) => {
  const envDir = fileURLToPath(new URL('../../', import.meta.url));
  const env = { ...loadEnv(mode, envDir, ''), ...process.env };
  const port = Number(env.WEB_PORT ?? 5173);
  const apiPort = Number(env.API_PORT ?? 3000);
  for (const [name, value] of [['WEB_PORT', port], ['API_PORT', apiPort]] as const) {
    if (!Number.isInteger(value) || value < 1 || value > 65535) {
      throw new Error(`${name} must be an integer between 1 and 65535.`);
    }
  }

  return {
    envDir,
    plugins: [react(), pwaServiceWorker()],
    server: {
      host: '127.0.0.1',
      port,
      strictPort: true,
      proxy: {
        '/api': {
          target: `http://127.0.0.1:${apiPort}`,
          rewrite: (path) => path.replace(/^\/api(?=\/|$)/, ''),
        },
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      clearMocks: true,
      // Bộ kiểm thử web chạy song song với API khi dùng lệnh ở thư mục gốc;
      // máy chậm có thể vượt mốc 5 giây mặc định dù kiểm thử vẫn đúng.
      testTimeout: 10000,
    },
  };
});
