import { Link, useParams } from 'react-router-dom';
import AppShell from '../components/AppShell';

interface PlaceholderScreenProps {
  title: string;
  subtitle: string;
  /** 화면 ID (예: S3, S4) */
  screenId: string;
}

export default function PlaceholderScreen({ title, subtitle, screenId }: PlaceholderScreenProps) {
  const { id } = useParams<{ id: string }>();
  return (
    <AppShell>
      <div className="mx-auto w-full max-w-2xl text-center py-16 space-y-4">
        <p className="text-xs uppercase tracking-widest text-ink-faint font-mono">
          {screenId} · 준비 중
        </p>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        <p className="kr-body mx-auto max-w-md text-sm text-ink-soft">{subtitle}</p>
        {id && (
          <p className="font-mono text-xs text-ink-faint">project: {id}</p>
        )}
        <div className="pt-4">
          <Link
            to="/projects"
            className="inline-flex items-center gap-2 rounded-md border border-line-soft px-4 py-2 text-sm text-ink-soft hover:text-ink hover:border-line transition-colors"
          >
            ← 프로젝트 목록으로
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
