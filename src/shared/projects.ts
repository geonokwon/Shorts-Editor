import type {
  AnalysisResult,
  EditDecision,
  HistorySnapshot,
  IpcResponse,
  Project,
  ProjectBundle,
  ProjectStatus,
  ShortsOptions,
} from './types';

/**
 * IPCMap (G-401): 프로젝트 도메인 채널 → 인자/반환 타입.
 * preload의 typed invoke 헬퍼와 메인의 핸들러 등록에서 함께 사용.
 */
export interface ProjectsIPCMap {
  'projects:create': {
    args: [
      input: {
        name: string;
        sourceVideo: string;
        sourceDuration: number;
        options: ShortsOptions;
      },
    ];
    result: Project;
  };
  'projects:list': {
    args: [];
    result: Project[];
  };
  'projects:get': {
    args: [id: string];
    result: ProjectBundle;
  };
  'projects:updateStatus': {
    args: [
      id: string,
      patch: {
        status: ProjectStatus;
        errorMessage?: string;
        outputPath?: string;
        analysisCost?: number;
      },
    ];
    result: Project;
  };
  'projects:rename': {
    args: [id: string, name: string];
    result: { name: string };
  };
  'projects:saveAnalysis': {
    args: [id: string, analysis: AnalysisResult];
    result: { id: string };
  };
  'projects:saveEdit': {
    args: [id: string, edit: EditDecision, note?: string];
    result: { id: string; snapshotCreated: boolean };
  };
  'projects:delete': {
    args: [id: string, confirm: true];
    result: { id: string };
  };
  'projects:getHistory': {
    args: [id: string];
    result: HistorySnapshot[];
  };
  'projects:restoreHistory': {
    args: [id: string, filename: string];
    result: { id: string; restoredFrom: string };
  };
  'projects:openFolder': {
    args: [id: string];
    result: { path: string };
  };
  /** 처리된 출력 영상 파일을 Finder/Explorer에서 highlight (저장 폴더 열기 + 파일 선택). */
  'projects:revealOutput': {
    args: [id: string];
    result: { path: string };
  };
}

export type ProjectsChannel = keyof ProjectsIPCMap;
export type ProjectsArgs<K extends ProjectsChannel> = ProjectsIPCMap[K]['args'];
export type ProjectsResult<K extends ProjectsChannel> =
  ProjectsIPCMap[K]['result'];

/** 렌더러에서 사용할 projects API. preload contextBridge로 노출. */
export interface ProjectsApi {
  create: (
    input: ProjectsArgs<'projects:create'>[0],
  ) => Promise<IpcResponse<Project>>;
  list: () => Promise<IpcResponse<Project[]>>;
  get: (id: string) => Promise<IpcResponse<ProjectBundle>>;
  updateStatus: (
    id: string,
    patch: ProjectsArgs<'projects:updateStatus'>[1],
  ) => Promise<IpcResponse<Project>>;
  rename: (
    id: string,
    name: string,
  ) => Promise<IpcResponse<{ name: string }>>;
  saveAnalysis: (
    id: string,
    analysis: AnalysisResult,
  ) => Promise<IpcResponse<{ id: string }>>;
  saveEdit: (
    id: string,
    edit: EditDecision,
    note?: string,
  ) => Promise<IpcResponse<{ id: string; snapshotCreated: boolean }>>;
  delete: (
    id: string,
    confirm: true,
  ) => Promise<IpcResponse<{ id: string }>>;
  getHistory: (id: string) => Promise<IpcResponse<HistorySnapshot[]>>;
  restoreHistory: (
    id: string,
    filename: string,
  ) => Promise<IpcResponse<{ id: string; restoredFrom: string }>>;
  openFolder: (id: string) => Promise<IpcResponse<{ path: string }>>;
  revealOutput: (id: string) => Promise<IpcResponse<{ path: string }>>;
}
