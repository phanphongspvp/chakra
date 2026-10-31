import type { SessionController } from '../hooks/useSession';
import { useApiHealth, type ApiState } from '../hooks/useApiHealth';

const statusLabels: Record<ApiState, string> = {
  loading: 'Đang kiểm tra API…',
  ready: 'API đã kết nối',
  unavailable: 'API không khả dụng',
};

const statusDetails: Record<ApiState, string> = {
  ready: 'Web và API đang liên lạc bình thường.',
  unavailable: 'Không kết nối được API. Kiểm tra API đang chạy rồi thử lại.',
  loading: 'Đang gọi endpoint kiểm tra hoạt động trên máy.',
};

export function ApiStatus() {
  const { state, checkAgain } = useApiHealth();

  return (
    <section className="card api-card" aria-labelledby="api-title">
      <h2 id="api-title">Kết nối API</h2>
      <p className="status-line" role="status" aria-live="polite">
        <span className={`status-dot ${state}`} aria-hidden="true" />
        {statusLabels[state]}
      </p>
      <p className="meta">{statusDetails[state]}</p>
      <button type="button" className="button button-secondary button-compact" disabled={state === 'loading'} onClick={checkAgain}>
        {state === 'loading' ? 'Đang kiểm tra…' : 'Kiểm tra lại'}
      </button>
    </section>
  );
}

type ProfileScreenProps = {
  session: SessionController;
};

export function ProfileScreen({ session }: ProfileScreenProps) {
  const user = session.session?.user;
  if (!user) return null;

  return (
    <div className="screen">
      <section className="screen-heading">
        <p className="eyebrow">Hồ sơ</p>
        <h1>Tài khoản của bạn</h1>
        <p className="lede">Thông tin đăng nhập và trạng thái kết nối của ứng dụng.</p>
      </section>

      <section className="card profile-card" aria-labelledby="profile-title">
        <span className="avatar avatar-large" role="img" aria-label={`Tài khoản ${user.username}`}>
          {user.username.slice(0, 1).toUpperCase()}
        </span>
        <div>
          <h2 id="profile-title">{user.username}</h2>
          <p className="meta">Tài khoản được cấp bởi chủ hệ thống.</p>
        </div>
        <button type="button" className="button button-secondary" disabled={session.busy} onClick={() => { void session.logout(); }}>
          {session.busy ? 'Đang xử lý…' : 'Đăng xuất'}
        </button>
        {session.message && <p className="form-alert" role="alert">{session.message}</p>}
      </section>

      <ApiStatus />

      <p className="privacy-note">
        Chỉ nhập nội dung luyện tập giả cho tới khi điều kiện sao lưu dữ liệu được xác nhận.
        Không nhập thông tin cá nhân.
      </p>
    </div>
  );
}
