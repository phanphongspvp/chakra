import { useEffect, useRef, useState } from 'react';
import type { TranslationKey } from '../i18n/dictionary';
import { isOnline } from '../lib/network';
import { PreferencesRequestError, updateUserPreferences } from '../lib/preferences';

type Args = {
  /** Giá trị đã lưu của người dùng (từ phiên đăng nhập); bỏ trống thì bật như mặc định backend. */
  initial?: boolean | undefined;
  /** Gọi sau khi backend xác nhận để phiên đăng nhập và các màn hình khác thấy giá trị mới. */
  onSaved: (value: boolean) => void;
  setMessageKey: (key: TranslationKey | null) => void;
};

/**
 * Công tắc tự điều chỉnh độ khó (CHAKRA-131). Chỉ ghi một tùy chọn cấp người dùng,
 * không gọi LLM/TTS và không đổi dữ liệu buổi học.
 */
export function useAutoDifficultyPreference({ initial, onSaved, setMessageKey }: Args) {
  const [enabled, setEnabled] = useState(initial ?? true);
  const [saving, setSaving] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const inFlight = useRef(false);

  useEffect(() => { setEnabled(initial ?? true); }, [initial]);
  useEffect(() => () => { controller.current?.abort(); }, []);

  function change(next: boolean) {
    if (inFlight.current || next === enabled) return;
    inFlight.current = true;
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    setSaving(true);
    setMessageKey(null);
    void updateUserPreferences(next, active.signal).then((saved) => {
      if (active.signal.aborted) return;
      setEnabled(saved.autoDifficulty);
      onSaved(saved.autoDifficulty);
    }).catch((error: unknown) => {
      if (active.signal.aborted) return;
      if (error instanceof PreferencesRequestError && error.status === 401) {
        setMessageKey('auth.sessionExpired');
      } else {
        setMessageKey(isOnline() ? 'practice.autoDifficultySaveFailed' : 'practice.offline');
      }
    }).finally(() => {
      if (controller.current === active) {
        inFlight.current = false;
        setSaving(false);
        controller.current = null;
      }
    });
  }

  return { enabled, saving, change };
}
