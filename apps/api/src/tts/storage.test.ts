import { mkdtemp, readdir, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createSpeechStore } from './storage.js';

const dirs: string[] = [];
const makeStore = async (retentionMs = 1000) => {
  const dir = await mkdtemp(join(tmpdir(), 'chakra-tts-test-'));
  dirs.push(dir);
  return { dir, store: createSpeechStore(dir, retentionMs) };
};

afterEach(async () => { await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))); });

describe('kho âm thanh đầu ra', () => {
  it('ghi, đọc và xóa đúng tệp', async () => {
    const { store } = await makeStore();
    const fileName = await store.write(Buffer.from('fake-wav'));
    expect(fileName).toMatch(/^[0-9a-f-]{36}\.wav$/);
    expect((await store.read(fileName)).toString()).toBe('fake-wav');
    await store.remove(fileName);
    await expect(store.read(fileName)).rejects.toThrow();
    // Xóa lần hai không lỗi.
    await store.remove(fileName);
  });

  it('từ chối tên file ngoài kho', async () => {
    const { store } = await makeStore();
    for (const name of ['../../etc/passwd', 'evil.wav', '00000000-0000-4000-8000-000000000000.wav/../x']) {
      await expect(store.read(name)).rejects.toThrow('Tên file âm thanh không hợp lệ.');
      await store.remove(name);
    }
  });

  it('quét file quá thời hạn giữ nhưng giữ file mới', async () => {
    const { dir, store } = await makeStore(60 * 1000);
    const old = await store.write(Buffer.from('old'));
    const fresh = await store.write(Buffer.from('fresh'));
    await utimes(join(dir, old), new Date(0), new Date(0));
    expect(await store.sweep()).toBe(1);
    expect(await readdir(dir)).toEqual([fresh]);
    await store.remove(fresh);
  });
});
