import type { ProjectStatus } from '@shared/types';

export interface StatusMeta {
  label: string;
  /** Tailwind text color class for badge */
  text: string;
  /** Tailwind bg class for badge */
  bg: string;
  /** Tailwind border class for badge */
  border: string;
  /** Short description (한국어) */
  hint: string;
}

export const STATUS_META: Record<ProjectStatus, StatusMeta> = {
  created: {
    label: '대기',
    text: 'text-zinc-300',
    bg: 'bg-zinc-700/40',
    border: 'border-zinc-600',
    hint: '분석을 시작할 준비가 됐습니다',
  },
  analyzing: {
    label: '분석 중',
    text: 'text-cyan-300',
    bg: 'bg-cyan-900/30',
    border: 'border-cyan-700/50',
    hint: 'AI가 영상을 분석하고 있습니다',
  },
  analyzed: {
    label: '검토 가능',
    text: 'text-amber-200',
    bg: 'bg-amber-900/30',
    border: 'border-amber-700/50',
    hint: '편집 화면에서 검토할 수 있습니다',
  },
  editing: {
    label: '편집 중',
    text: 'text-amber-200',
    bg: 'bg-amber-900/30',
    border: 'border-amber-700/50',
    hint: '수정 사항을 저장 중입니다',
  },
  processing: {
    label: '처리 중',
    text: 'text-orange-300',
    bg: 'bg-orange-900/30',
    border: 'border-orange-700/50',
    hint: '영상을 합치고 자막을 입히는 중입니다',
  },
  completed: {
    label: '완료',
    text: 'text-emerald-300',
    bg: 'bg-emerald-900/30',
    border: 'border-emerald-700/50',
    hint: '결과 영상이 준비됐습니다',
  },
  failed: {
    label: '실패',
    text: 'text-red-300',
    bg: 'bg-red-900/30',
    border: 'border-red-700/50',
    hint: '문제가 발생했습니다. 다시 시도해주세요',
  },
};

/** 상태에 따른 적절한 라우트 경로 */
export function routeForStatus(id: string, status: ProjectStatus): string {
  switch (status) {
    case 'created':
    case 'failed':
      return `/projects/${id}/main`;
    case 'analyzing':
      return `/projects/${id}/analyze`;
    case 'analyzed':
    case 'editing':
      return `/projects/${id}/edit`;
    case 'processing':
      return `/projects/${id}/process`;
    case 'completed':
      return `/projects/${id}/result`;
  }
}
