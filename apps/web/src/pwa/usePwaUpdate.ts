import { useEffect, useRef, useState } from 'react';

/** Phần tối thiểu của ServiceWorker dùng cho luồng cập nhật, tách để kiểm thử được. */
export type PwaWorker = {
  state?: string;
  postMessage(message: unknown): void;
  addEventListener(type: 'statechange', listener: () => void): void;
};

export type PwaRegistration = {
  installing: PwaWorker | null;
  waiting: PwaWorker | null;
  update(): Promise<unknown>;
  addEventListener(type: 'updatefound', listener: () => void): void;
};

export type PwaContainer = {
  controller: PwaWorker | null;
  register(scriptUrl: string, options?: { scope?: string; updateViaCache?: 'none' }): Promise<PwaRegistration>;
  addEventListener(type: 'controllerchange', listener: () => void): void;
  removeEventListener(type: 'controllerchange', listener: () => void): void;
};

type VisibilityDocument = {
  visibilityState: DocumentVisibilityState;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
};

export type ServiceWorkerWatch = {
  /** Gửi yêu cầu kích hoạt bản đang chờ rồi tải lại trang. */
  applyUpdate(): void;
  stop(): void;
};

type WatchOptions = {
  container: PwaContainer;
  document: VisibilityDocument;
  onUpdateAvailable: (worker: PwaWorker) => void;
  reload: () => void;
  /** Dự phòng khi trình duyệt không bắn `controllerchange` sau khi kích hoạt. */
  reloadFallbackMs?: number;
};

/**
 * Đăng ký service worker và phát hiện bản mới. Bản mới chỉ được kích hoạt khi
 * người dùng gọi `applyUpdate`, nên không tự tải lại giữa lúc đang luyện tập.
 * Lần cài đặt đầu tiên không hiện nhắc cập nhật vì chưa có bản cũ để thay.
 */
export function watchServiceWorkerUpdates({
  container, document: pageDocument, onUpdateAvailable, reload, reloadFallbackMs = 3000,
}: WatchOptions): ServiceWorkerWatch {
  const hasController = () => container.controller !== null;
  let registration: PwaRegistration | null = null;
  let applying = false;
  let stopped = false;
  let fallback: ReturnType<typeof setTimeout> | null = null;

  const clearFallback = () => {
    if (fallback !== null) {
      clearTimeout(fallback);
      fallback = null;
    }
  };

  const onControllerChange = () => {
    if (!applying) return;
    applying = false;
    clearFallback();
    reload();
  };

  const offerUpdate = () => {
    if (stopped || !hasController()) return;
    const waiting = registration?.waiting;
    if (waiting) onUpdateAvailable(waiting);
  };

  const onUpdateFound = () => {
    const installing = registration?.installing;
    if (!installing) return;
    installing.addEventListener('statechange', () => {
      if (installing.state === 'installed') offerUpdate();
    });
  };

  const onVisibilityChange = () => {
    if (pageDocument.visibilityState === 'visible') void registration?.update().catch(() => undefined);
  };

  container.addEventListener('controllerchange', onControllerChange);
  pageDocument.addEventListener('visibilitychange', onVisibilityChange);
  void container.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then((value) => {
    if (stopped) return;
    registration = value;
    offerUpdate();
    value.addEventListener('updatefound', onUpdateFound);
  }).catch(() => {
    // PWA là phần tăng thêm: đăng ký lỗi không được chặn ứng dụng.
  });

  return {
    applyUpdate() {
      if (stopped || applying) return;
      const waiting = registration?.waiting;
      if (!waiting) {
        reload();
        return;
      }
      applying = true;
      fallback = setTimeout(() => {
        applying = false;
        reload();
      }, reloadFallbackMs);
      waiting.postMessage({ type: 'SKIP_WAITING' });
    },
    stop() {
      stopped = true;
      clearFallback();
      container.removeEventListener('controllerchange', onControllerChange);
      pageDocument.removeEventListener('visibilitychange', onVisibilityChange);
    },
  };
}

/** Chỉ đăng ký service worker ở bản build production và trả trạng thái cập nhật cho giao diện. */
export function usePwaUpdate() {
  const [waiting, setWaiting] = useState<PwaWorker | null>(null);
  const watch = useRef<ServiceWorkerWatch | null>(null);

  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    watch.current = watchServiceWorkerUpdates({
      container: navigator.serviceWorker as unknown as PwaContainer,
      document,
      onUpdateAvailable: setWaiting,
      reload: () => window.location.reload(),
    });
    return () => {
      watch.current?.stop();
      watch.current = null;
      setWaiting(null);
    };
  }, []);

  return {
    updateAvailable: waiting !== null,
    applyUpdate: () => watch.current?.applyUpdate(),
  };
}
