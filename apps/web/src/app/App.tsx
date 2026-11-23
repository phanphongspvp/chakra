import { useEffect, useRef, useState } from 'react';
import { defaultConversationDurationMinutes, type ConversationDurationMinutes } from '@companion/shared';
import { AppHeader } from '../components/AppHeader';
import { AppNotices } from '../components/AppNotices';
import { AppRail } from '../components/AppRail';
import { BottomNav } from '../components/BottomNav';
import { HomeScreen } from '../screens/HomeScreen';
import { HistoryScreen } from '../screens/HistoryScreen';
import { LoginScreen } from '../screens/LoginScreen';
import { PracticeScreen } from '../screens/PracticeScreen';
import { ProfileScreen } from '../screens/ProfileScreen';
import { useIsDesktopLayout } from '../hooks/useIsDesktopLayout';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useSession } from '../hooks/useSession';
import { useTopicSuggestion } from '../hooks/useTopicSuggestion';
import { createConversation } from '../lib/conversations';
import { usePwaUpdate } from '../pwa/usePwaUpdate';
import { I18nProvider } from '../i18n/I18nProvider';
import { useI18n } from '../i18n/useI18n';
import { pathForScreen, screenFromPath, type Screen } from './navigation';

/** Màn Luyện tập có băng ngoại tuyến riêng; nơi khác dùng thông báo chung của ứng dụng. */
function isPracticeVisible(checking: boolean, hasSession: boolean, screen: Screen) {
  return !checking && hasSession && screen === 'practice';
}

export function App() {
  return (
    <I18nProvider>
      <AppContent />
    </I18nProvider>
  );
}

function AppContent() {
  const { t } = useI18n();
  const session = useSession();
  const online = useOnlineStatus();
  const pwa = usePwaUpdate();
  const isDesktop = useIsDesktopLayout();
  const [screen, setScreen] = useState<Screen>(() => screenFromPath(window.location.pathname));
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversationNumber, setConversationNumber] = useState<number | null>(null);
  // Thời lượng chọn ở Trang chủ; buổi mới tạo từ màn Luyện tập dùng lại lựa chọn gần nhất.
  const [durationMinutes, setDurationMinutes] = useState<ConversationDurationMinutes>(defaultConversationDurationMinutes);
  const mainRef = useRef<HTMLElement | null>(null);
  const shownScreen = useRef<Screen>(screen);
  const topics = useTopicSuggestion(!session.checking && session.session !== null);
  const practiceVisible = isPracticeVisible(session.checking, session.session !== null, screen);
  const notices = (
    <AppNotices online={online} showOffline={!practiceVisible}
      updateAvailable={pwa.updateAvailable} onReload={pwa.applyUpdate} />
  );

  // Đồng bộ URL với màn hình đang mở để tải lại trang hoặc mở trực tiếp vẫn đúng màn hình.
  // Lần đồng bộ đầu dùng replace để URL lạ không thêm một mục lịch sử; các lần sau dùng push.
  const urlSynced = useRef(false);
  useEffect(() => {
    const path = pathForScreen(screen);
    const current = window.location.pathname;
    if (current === path) {
      urlSynced.current = true;
      return;
    }
    // Chỉ khác dấu / ở cuối thì sửa tại chỗ để back không quay lại URL chưa chuẩn hoá.
    const normalized = current.replace(/\/+$/, '') || '/';
    if (normalized === path) window.history.replaceState(null, '', path);
    else window.history[urlSynced.current ? 'pushState' : 'replaceState'](null, '', path);
    urlSynced.current = true;
  }, [screen]);

  // Back/forward của trình duyệt đổi URL trước, sau đó màn hình đi theo URL.
  useEffect(() => {
    const onPopState = () => {
      const next = screenFromPath(window.location.pathname);
      const path = pathForScreen(next);
      if (window.location.pathname !== path) window.history.replaceState(null, '', path);
      setScreen(next);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Đổi màn hình bằng state nên trình duyệt không tự chuyển focus như khi mở trang mới.
  // Đưa focus vào vùng nội dung để bàn phím và trình đọc màn hình bắt đầu từ trang mới.
  // Bỏ qua lần tải đầu để không cướp focus khi người dùng chưa điều hướng.
  useEffect(() => {
    if (shownScreen.current === screen) return;
    shownScreen.current = screen;
    mainRef.current?.focus();
  }, [screen]);

  // Đăng xuất hoặc phiên hết hạn: lần đăng nhập sau bắt đầu từ Trang chủ.
  // Bỏ qua lúc đang kiểm tra lại phiên để không đổi màn hình khi quay lại tab.
  // Chưa từng đăng nhập thì giữ URL mở trực tiếp để vào đúng màn hình ngay sau khi đăng nhập.
  const wasSignedIn = useRef(false);
  useEffect(() => {
    if (session.checking) return;
    if (session.session) {
      wasSignedIn.current = true;
      return;
    }
    if (!wasSignedIn.current) return;
    wasSignedIn.current = false;
    // Thay URL thay vì thêm mục lịch sử: back sau khi đăng xuất không mở lại màn hình cũ.
    window.history.replaceState(null, '', pathForScreen('home'));
    setScreen('home');
    setConversationId(null);
    setConversationNumber(null);
  }, [session.checking, session.session]);

  if (session.checking) {
    return (
      <>
        {notices}
        <div className="app-loading" role="status">
          {t('app.checkingSession')}
        </div>
      </>
    );
  }

  if (!session.session) {
    return (
      <>
        {notices}
        <LoginScreen
          busy={session.busy}
          message={session.message}
          logoutFailed={session.logoutFailed}
          onLogin={session.login}
          onRegister={session.register}
          onResend={session.resendVerification}
          onVerify={session.verifyEmail}
          onComplete={session.completeRegistration}
          onRetryLogout={session.logout}
        />
      </>
    );
  }

  const openPractice = (id: string | null, number: number | null = null) => {
    setConversationId(id);
    setConversationNumber(number);
    setScreen('practice');
  };

  // Bắt đầu buổi mới với chủ đề và thời lượng đang chọn; lỗi được màn hình Trang chủ báo và cho thử lại.
  const startPractice = async (topicId: string, duration: ConversationDurationMinutes) => {
    const created = await createConversation(new AbortController().signal, topicId, duration);
    setConversationId(created.id);
    setConversationNumber(null);
    setScreen('practice');
  };

  const navigate = (next: Screen) => {
    // Mục Luyện nói luôn mở buổi gần nhất; Lịch sử mới mở buổi cụ thể.
    if (next === 'practice') {
      setConversationId(null);
      setConversationNumber(null);
    }
    setScreen(next);
  };

  return (
    <div className={screen === 'practice' ? 'app-shell app-shell-practice' : 'app-shell'}>
      {notices}
      <a className="skip-link" href="#main-content">{t('app.skipToContent')}</a>
      <div className="app-body">
        {isDesktop ? (
          <AppRail current={screen} username={session.session.user.username} onNavigate={navigate} />
        ) : (
          <AppHeader current={screen} username={session.session.user.username} />
        )}
        <main id="main-content" ref={mainRef} className={screen === 'practice' ? 'app-main app-main-practice' : 'app-main'} tabIndex={-1}>
          {screen === 'home' && (
            <HomeScreen
              username={session.session.user.username}
              topic={topics.topic}
              topicState={topics.state}
              durationMinutes={durationMinutes}
              onRotateTopic={topics.rotate}
              onReloadTopic={topics.reload}
              onDurationChange={setDurationMinutes}
              onStartPractice={startPractice}
              onOpenSession={openPractice}
            />
          )}
          {screen === 'practice' && (
            <PracticeScreen
              initialConversationId={conversationId}
              initialSessionNumber={conversationNumber}
              // Chưa có gợi ý hôm nay thì chưa cho tạo buổi mới thay vì tự chọn chủ đề khác.
              newSessionTopicId={topics.topic?.id ?? null}
              newSessionDurationMinutes={durationMinutes}
              userId={session.session.user.id}
              autoDifficulty={session.session.user.autoDifficulty}
              onAutoDifficultyChange={session.setAutoDifficulty}
            />
          )}
          {screen === 'history' && (
            <HistoryScreen
              onOpenSession={openPractice}
              onStartPractice={() => openPractice(null)}
            />
          )}
          {screen === 'profile' && <ProfileScreen session={session} />}
        </main>
        {!isDesktop && <BottomNav current={screen} onNavigate={navigate} />}
      </div>
    </div>
  );
}
