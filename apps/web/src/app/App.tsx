import { useEffect, useState } from 'react';
import { AppHeader } from '../components/AppHeader';
import { BottomNav } from '../components/BottomNav';
import { HomeScreen } from '../screens/HomeScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { PracticeScreen } from '../screens/PracticeScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { useSession } from '../hooks/useSession';
import type { Screen } from './navigation';

export function App() {
  const session = useSession();
  const [screen, setScreen] = useState<Screen>('home');
  const [conversationId, setConversationId] = useState<string | null>(null);

  // Đăng xuất hoặc phiên hết hạn: lần đăng nhập sau bắt đầu từ Trang chủ.
  // Bỏ qua lúc đang kiểm tra lại phiên để không đổi màn hình khi quay lại tab.
  useEffect(() => {
    if (!session.checking && !session.session) {
      setScreen('home');
      setConversationId(null);
    }
  }, [session.checking, session.session]);

  if (session.checking) {
    return (
      <div className="app-loading" role="status">
        Đang kiểm tra phiên…
      </div>
    );
  }

  if (!session.session) {
    return (
      <LoginScreen
        busy={session.busy}
        message={session.message}
        logoutFailed={session.logoutFailed}
        onLogin={session.login}
        onRetryLogout={session.logout}
      />
    );
  }

  const openPractice = (id: string | null) => {
    setConversationId(id);
    setScreen('practice');
  };

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Bỏ qua tới nội dung</a>
      <AppHeader current={screen} username={session.session.user.username} />
      <main id="main-content" className="app-main" tabIndex={-1}>
        {screen === 'home' && (
          <HomeScreen
            username={session.session.user.username}
            onStartPractice={() => openPractice(null)}
            onOpenSession={openPractice}
          />
        )}
        {screen === 'practice' && <PracticeScreen initialConversationId={conversationId} />}
        {screen === 'history' && (
          <HistoryScreen
            onOpenSession={openPractice}
            onStartPractice={() => openPractice(null)}
          />
        )}
        {screen === 'profile' && <ProfileScreen session={session} />}
      </main>
      <BottomNav
        current={screen}
        onNavigate={(next) => {
          // Mục Luyện tập luôn mở buổi gần nhất; Lịch sử mới mở buổi cụ thể.
          if (next === 'practice') setConversationId(null);
          setScreen(next);
        }}
      />
    </div>
  );
}
