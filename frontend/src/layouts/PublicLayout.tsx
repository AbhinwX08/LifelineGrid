import { Outlet, useLocation } from 'react-router-dom';
import { ProjectFaqChatbot } from '../components/chatbot/ProjectFaqChatbot';
import { PublicFooter } from '../components/public/PublicFooter';
import { PublicHeader } from '../components/public/PublicHeader';
import { SyntheticDemoNotice } from '../components/ui/SyntheticDemoNotice';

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
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-full focus:border focus:border-[#27e8f2] focus:bg-[#061c2c] focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-[#eef7fc] focus:shadow-lg focus:outline-none"
      >
        Skip to main content
      </a>
      <PublicHeader />
      <SyntheticDemoNotice variant="public" />
      <main
        id="main-content"
        tabIndex={-1}
        className={`outline-none ${
          isFullBleedHome || isFullBleedLogin
            ? 'w-full flex-1'
            : 'mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10'
        }`}
      >
        <Outlet />
      </main>
      <PublicFooter />
      {showFaqWidget && <ProjectFaqChatbot />}
    </div>
  );
}
