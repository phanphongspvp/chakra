import { mkdtemp, readdir, rm, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createAudioTempStore } from './temp-store.js';

const dirs: string[] = [];
const makeStore = async () => {
  const dir = await mkdtemp(join(tmpdir(), 'chakra-stt-test-'));
  dirs.push(dir);
  return { dir, store: createAudioTempStore(dir) };
};

afterEach(async () => { await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))); });

describe('kho tệp âm thanh tạm', () => {
  it('ghi rồi xóa đúng tệp', async () => {
    const { dir, store } = await makeStore();
    const file = await store.write(Buffer.from('fake-audio'));
    expect(file.startsWith(dir)).toBe(true);
    expect(await readdir(dir)).toHaveLength(1);
    await store.remove(file);
    expect(await readdir(dir)).toEqual([]);
    // Xóa lần hai không lỗi (đường lỗi/hủy vẫn gọi remove).
    await store.remove(file);
  });
  it('quét file sót cũ nhưng giữ file mới', async () => {
    const { dir, store } = await makeStore();
    const old = await store.write(Buffer.from('old'));
    const fresh = await store.write(Buffer.from('fresh'));
    await utimes(old, new Date(0), new Date(0));
    expect(await store.sweep()).toBe(1);
    expect(await readdir(dir)).toEqual([fresh.split('/').at(-1)]);
    await store.remove(fresh);
  });
});
