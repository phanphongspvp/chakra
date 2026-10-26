import { mkdir, readdir, stat, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// File âm thanh chỉ tồn tại trong lúc gọi STT. Tên ngẫu nhiên, không chứa người dùng hay nội dung.
const STALE_MS = 5 * 60 * 1000;

export type AudioTempStore = {
  readonly dir: string;
  write(audio: Buffer): Promise<string>;
  remove(file: string): Promise<void>;
  // Xóa file còn sót sau sự cố tiến trình. Chỉ xóa file cũ hơn STALE_MS để không đụng lần đang xử lý.
  sweep(now?: number): Promise<number>;
};

export function createAudioTempStore(dir = join(tmpdir(), 'chakra-stt')): AudioTempStore {
  return {
    dir,
    async write(audio) {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const file = join(dir, `${randomUUID()}.audio`);
      await writeFile(file, audio, { mode: 0o600 });
      return file;
    },
    async remove(file) {
      await unlink(file).catch(() => undefined);
    },
    async sweep(now = Date.now()) {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      let removed = 0;
      for (const name of await readdir(dir)) {
        const file = join(dir, name);
        const info = await stat(file).catch(() => undefined);
        if (info?.isFile() && now - info.mtimeMs > STALE_MS) {
          await unlink(file).catch(() => undefined);
          removed++;
        }
      }
      return removed;
    },
  };
}
