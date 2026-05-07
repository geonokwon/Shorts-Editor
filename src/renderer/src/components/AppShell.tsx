import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';

interface AppShellProps {
  children: ReactNode;
  /** 헤더 우측에 추가로 보여줄 노드 (예: 프로젝트 제목 등) */
  rightSlot?: ReactNode;
  /** 본문 영역 패딩 제거 (드롭존 등 풀블리드 화면용) */
  bleed?: boolean;
}

/**
 * 모든 화면에서 공유하는 셸. 좌측 상단 로고, 우측 상단 네비게이션(프로젝트/설정).
 */
export default function AppShell({ children, rightSlot, bleed }: AppShellProps) {
  const location = useLocation();
  const onProjects = location.pathname.startsWith('/projects');
  const onKnowledge = location.pathname.startsWith('/knowledge');
  const onSettings = location.pathname.startsWith('/settings');

  return (
    <div className="flex flex-col min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line-soft bg-canvas/85 backdrop-blur-md px-6 py-3">
        <Link to="/projects" className="flex items-center gap-2 group">
          <span
            className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-accent text-canvas font-bold tracking-tight"
            aria-hidden
          >
            S
          </span>
          <span className="text-sm font-semibold tracking-tight group-hover:text-accent transition-colors">
            Shorts Editor
          </span>
        </Link>

        <nav className="flex items-center gap-1">
          {rightSlot}
          <Link
            to="/projects"
            className={`px-3 py-1.5 rounded-md text-sm transition-colors ${
              onProjects
                ? 'text-accent bg-accent/10'
                : 'text-ink-soft hover:text-ink hover:bg-canvas-soft'
            }`}
          >
            프로젝트
          </Link>
          <Link
            to="/knowledge"
            className={`px-3 py-1.5 rounded-md text-sm transition-colors ${
              onKnowledge
                ? 'text-accent bg-accent/10'
                : 'text-ink-soft hover:text-ink hover:bg-canvas-soft'
            }`}
          >
            지침
          </Link>
          <Link
            to="/settings"
            className={`px-3 py-1.5 rounded-md text-sm transition-colors ${
              onSettings
                ? 'text-accent bg-accent/10'
                : 'text-ink-soft hover:text-ink hover:bg-canvas-soft'
            }`}
          >
            설정
          </Link>
        </nav>
      </header>

      <main className={`flex-1 ${bleed ? '' : 'p-6'}`}>{children}</main>
    </div>
  );
}
