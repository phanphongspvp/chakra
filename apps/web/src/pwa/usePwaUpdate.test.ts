import { describe, expect, it, vi } from 'vitest';
import { watchServiceWorkerUpdates, type PwaContainer, type PwaRegistration, type PwaWorker } from './usePwaUpdate';

class FakeEvents {
  private listeners = new Map<string, Set<() => void>>();

  addEventListener(type: string, listener: () => void) {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: () => void) {
    this.listeners.get(type)?.delete(listener);
  }

  emit(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
}

class FakeWorker extends FakeEvents implements PwaWorker {
  state = 'installing';
  posted: unknown[] = [];

  postMessage(message: unknown) {
    this.posted.push(message);
  }
}

class FakeRegistration extends FakeEvents implements PwaRegistration {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  update = vi.fn(async () => undefined);
}

class FakeContainer extends FakeEvents implements PwaContainer {
  controller: PwaWorker | null = null;
  registration = new FakeRegistration();
  register = vi.fn(async () => this.registration);
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function start(container: FakeContainer, onUpdateAvailable = vi.fn(), reload = vi.fn()) {
  const watch = watchServiceWorkerUpdates({
    container,
    document,
    onUpdateAvailable,
    reload,
    reloadFallbackMs: 3000,
  });
  return { watch, onUpdateAvailable, reload };
}

describe('cập nhật service worker', () => {
  it('không nhắc cập nhật ở lần cài đặt đầu tiên', async () => {
    const container = new FakeContainer();
    const { watch, onUpdateAvailable } = start(container);
    await tick();

    const installed = new FakeWorker();
    container.registration.installing = installed;
    container.registration.waiting = installed;
    container.registration.emit('updatefound');
    installed.state = 'installed';
    installed.emit('statechange');

    expect(onUpdateAvailable).not.toHaveBeenCalled();
    watch.stop();
  });

  it('phát hiện bản mới sau khi lần cài đặt đầu đã nhận quyền điều khiển', async () => {
    const container = new FakeContainer();
    const { watch, onUpdateAvailable } = start(container);
    await tick();
    // Lần cài đầu chưa có controller, sau đó service worker `claim` trang.
    container.controller = new FakeWorker();

    const waiting = new FakeWorker();
    container.registration.installing = waiting;
    container.registration.waiting = waiting;
    container.registration.emit('updatefound');
    waiting.state = 'installed';
    waiting.emit('statechange');

    expect(onUpdateAvailable).toHaveBeenCalledWith(waiting);
    watch.stop();
  });

  it('phát hiện bản mới, chỉ kích hoạt khi người dùng đồng ý rồi tải lại', async () => {
    const container = new FakeContainer();
    container.controller = new FakeWorker();
    const { watch, onUpdateAvailable, reload } = start(container);
    await tick();

    const waiting = new FakeWorker();
    container.registration.installing = waiting;
    container.registration.waiting = waiting;
    container.registration.emit('updatefound');
    waiting.state = 'installed';
    waiting.emit('statechange');

    expect(onUpdateAvailable).toHaveBeenCalledWith(waiting);
    expect(reload).not.toHaveBeenCalled();

    watch.applyUpdate();
    expect(waiting.posted).toEqual([{ type: 'SKIP_WAITING' }]);
    container.emit('controllerchange');
    expect(reload).toHaveBeenCalledTimes(1);
    watch.stop();
  });

  it('tải lại dự phòng nếu trình duyệt không bắn controllerchange', async () => {
    vi.useFakeTimers();
    const container = new FakeContainer();
    container.controller = new FakeWorker();
    const { watch, reload } = start(container);
    await vi.runAllTicks();
    const waiting = new FakeWorker();
    container.registration.waiting = waiting;
    watch.applyUpdate();

    vi.advanceTimersByTime(2999);
    expect(reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(reload).toHaveBeenCalledTimes(1);
    watch.stop();
    vi.useRealTimers();
  });

  it('không có bản chờ thì tải lại ngay khi bấm Tải lại', async () => {
    const container = new FakeContainer();
    container.controller = new FakeWorker();
    const { watch, reload } = start(container);
    await tick();
    watch.applyUpdate();
    expect(reload).toHaveBeenCalledTimes(1);
    watch.stop();
  });

  it('ngừng theo dõi thì không tải lại và không kiểm tra bản mới nữa', async () => {
    const container = new FakeContainer();
    container.controller = new FakeWorker();
    const { watch, reload } = start(container);
    await tick();
    watch.stop();

    container.emit('controllerchange');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(reload).not.toHaveBeenCalled();
    expect(container.registration.update).not.toHaveBeenCalled();
  });

  it('kiểm tra bản mới khi ứng dụng hiện lại', async () => {
    const container = new FakeContainer();
    container.controller = new FakeWorker();
    const { watch } = start(container);
    await tick();

    document.dispatchEvent(new Event('visibilitychange'));
    expect(container.registration.update).toHaveBeenCalledTimes(1);
    watch.stop();
  });
});
