import { Outlet, useLocation } from 'react-router-dom';
import { ProjectFaqChatbot } from '../components/chatbot/ProjectFaqChatbot';
import { PublicFooter } from '../components/public/PublicFooter';
import { PublicHeader } from '../components/public/PublicHeader';

export function PublicLayout() {
  const { pathname } = useLocation();
  const isFullBleedHome = pathname === '/';
  const isFullBleedLogin = pathname === '/login';
  // Never obscure the emergency intake form with the FAQ launcher
  const showFaqWidget = pathname !== '/intake';

  return (
    <div
      className={`flex min-h-screen flex-col ${
        isFullBleedHome
          ? 'lg-pub-dark text-[#eef7fc]'
          : 'bg-white text-[var(--text-primary)]'
      }`}
    >
      <PublicHeader />
      <main
        className={
          isFullBleedHome || isFullBleedLogin
            ? 'w-full flex-1'
            : 'mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10'
        }
      >
        <Outlet />
      </main>
      <PublicFooter />
      {showFaqWidget && <ProjectFaqChatbot />}
    </div>
  );
}
