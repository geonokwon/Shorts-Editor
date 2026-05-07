import { useEffect, useState } from 'react';
import {
  HashRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import type { ElectronApi } from '@shared/types';
import type { SettingsApi, SettingsSnapshot } from '@shared/settings';
import type { ProjectsApi } from '@shared/projects';
import type { KnowledgeApi } from '@shared/knowledge';
import S0Onboarding from './screens/S0Onboarding';
import S1Main from './screens/S1Main';
import S2Analyze from './screens/S2Analyze';
import S6Projects from './screens/S6Projects';
import S7Settings from './screens/S7Settings';
import S8Knowledge from './screens/S8Knowledge';
import PlaceholderScreen from './screens/PlaceholderScreen';
import type { AnalysisApi } from './lib/analysis-ipc';

declare global {
  interface Window {
    api: ElectronApi & {
      settings: SettingsApi;
      projects: ProjectsApi;
      knowledge: KnowledgeApi;
      fs: { getPathForFile: (file: File) => string };
      /** 분석 채널은 architect 에이전트가 추가 예정. 없을 수 있음. */
      analysis?: AnalysisApi;
    };
  }
}

type BootstrapPhase =
  | { phase: 'loading' }
  | { phase: 'needs-onboarding' }
  | { phase: 'has-projects' }
  | { phase: 'no-projects' }
  | { phase: 'error'; message: string };

/**
 * 앱 진입 분기:
 * 1) API 키 없음 → /onboarding
 * 2) 프로젝트 0개 → /main (바로 새 영상 작업 화면)
 * 3) 프로젝트 ≥1 → /projects (목록)
 */
function RootRedirect() {
  const [phase, setPhase] = useState<BootstrapPhase>({ phase: 'loading' });
  const location = useLocation();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const settingsRes = await window.api.settings.getSnapshot();
      if (cancelled) return;
      if (!settingsRes.success || !settingsRes.data) {
        setPhase({
          phase: 'error',
          message: settingsRes.error ?? '설정을 불러올 수 없습니다.',
        });
        return;
      }
      const snapshot: SettingsSnapshot = settingsRes.data;
      if (!snapshot.apiKey.hasKey) {
        setPhase({ phase: 'needs-onboarding' });
        return;
      }
      const projectsRes = await window.api.projects.list();
      if (cancelled) return;
      if (!projectsRes.success || !projectsRes.data) {
        setPhase({
          phase: 'error',
          message: projectsRes.error ?? '프로젝트 목록을 불러올 수 없습니다.',
        });
        return;
      }
      setPhase({
        phase: projectsRes.data.length > 0 ? 'has-projects' : 'no-projects',
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [location.pathname]);

  if (phase.phase === 'loading') {
    return (
      <main className="min-h-screen bg-canvas text-ink flex items-center justify-center">
        <p className="text-sm text-ink-soft">초기화 중…</p>
      </main>
    );
  }
  if (phase.phase === 'error') {
    return (
      <main className="min-h-screen bg-canvas text-ink flex items-center justify-center p-8">
        <div className="rounded-md border border-red-800 bg-red-950/50 px-4 py-3 text-sm text-red-200">
          {phase.message}
        </div>
      </main>
    );
  }
  if (phase.phase === 'needs-onboarding') {
    return <Navigate to="/onboarding" replace />;
  }
  if (phase.phase === 'no-projects') {
    return <Navigate to="/main" replace />;
  }
  return <Navigate to="/projects" replace />;
}

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<RootRedirect />} />
        <Route path="/onboarding" element={<S0Onboarding />} />
        <Route path="/settings" element={<S7Settings />} />
        <Route path="/knowledge" element={<S8Knowledge />} />
        <Route path="/projects" element={<S6Projects />} />
        <Route path="/main" element={<S1Main />} />
        <Route path="/projects/:id/main" element={<S1Main />} />
        <Route path="/projects/:id/analyze" element={<S2Analyze />} />
        <Route
          path="/projects/:id/edit"
          element={
            <PlaceholderScreen
              screenId="S3"
              title="검토/수정 화면"
              subtitle="AI가 골라준 구간과 자막을 직접 편집하는 화면입니다. M7 작업으로 곧 활성화됩니다."
            />
          }
        />
        <Route
          path="/projects/:id/process"
          element={
            <PlaceholderScreen
              screenId="S4"
              title="처리 진행 중"
              subtitle="ffmpeg로 구간을 자르고 자막을 입히는 단계입니다. M9 작업으로 곧 활성화됩니다."
            />
          }
        />
        <Route
          path="/projects/:id/result"
          element={
            <PlaceholderScreen
              screenId="S5"
              title="결과 화면"
              subtitle="처리된 숏츠 영상을 미리 보고 폴더에서 열 수 있는 화면입니다. M9 작업으로 곧 활성화됩니다."
            />
          }
        />
      </Routes>
    </HashRouter>
  );
}
