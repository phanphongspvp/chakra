import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Âm thanh đầu ra chỉ là bản tạm để phát lại; tên file ngẫu nhiên, không chứa người dùng hay nội dung.
const FILE_NAME = /^[0-9a-f-]{36}\.wav$/;

export type SpeechStore = {
  readonly dir: string;
  write(audio: Buffer): Promise<string>;
  read(fileName: string): Promise<Buffer>;
  remove(fileName: string): Promise<void>;
  // Xóa file quá thời hạn giữ; chỉ xóa theo tuổi file nên không đụng lần đang phát.
  sweep(now?: number): Promise<number>;
};

export function createSpeechStore(dir = join(tmpdir(), 'chakra-tts'), retentionMs = 24 * 60 * 60 * 1000): SpeechStore {
  return {
    dir,
    async write(audio) {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const fileName = `${randomUUID()}.wav`;
      await writeFile(join(dir, fileName), audio, { mode: 0o600 });
      return fileName;
    },
    async read(fileName) {
      // Chỉ nhận tên do store sinh ra: chặn đường dẫn lạ nếu giá trị trong cơ sở dữ liệu bị sửa.
      if (!FILE_NAME.test(fileName)) throw new Error('Tên file âm thanh không hợp lệ.');
      return readFile(join(dir, fileName));
    },
    async remove(fileName) {
      if (!FILE_NAME.test(fileName)) return;
      await unlink(join(dir, fileName)).catch(() => undefined);
    },
    async sweep(now = Date.now()) {
      await mkdir(dir, { recursive: true, mode: 0o700 });
      let removed = 0;
      for (const name of await readdir(dir)) {
        if (!FILE_NAME.test(name)) continue;
        const info = await stat(join(dir, name)).catch(() => undefined);
        if (info?.isFile() && now - info.mtimeMs > retentionMs) {
          await unlink(join(dir, name)).catch(() => undefined);
          removed++;
        }
      }
      return removed;
    },
  };
}
