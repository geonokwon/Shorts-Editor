# CODING_STANDARDS.md

> 모든 코드는 이 표준을 따른다. 충돌 시 기존 코드와 일관성 > 이 문서.

## TypeScript

### 기본
- `strict: true` 유지
- `any` 사용 금지. 정말 필요하면 `unknown` + type guard
- `as` 캐스팅 최소화. 사용 시 주석으로 이유 설명
- 모든 함수에 매개변수와 반환 타입 명시

### 인터페이스 vs 타입
- 객체 형태 → `interface`
- 유니온 / 매핑 / 유틸리티 → `type`

```typescript
// 좋음
interface Project { id: string; name: string; }
type ProjectStatus = 'created' | 'analyzed' | 'completed';

// 나쁨
type Project = { id: string; name: string; }  // interface로
interface Status { value: string }  // 유니온이 더 적합
```

### Null 처리
- `null` 또는 `undefined` 중 하나만 사용 (이 프로젝트는 `undefined`)
- `?:` 옵셔널 필드는 `undefined`만 가능
- DB 호환 필요 시 명시적으로 `| null`

## React / Next.js

### 컴포넌트
- 함수 컴포넌트만 사용
- 한 파일 한 컴포넌트 (예외: 작은 헬퍼 컴포넌트)
- props는 `interface ComponentNameProps`로 정의
- 기본 export 우선 (Next.js 페이지는 default 필수)

```typescript
// SegmentCard.tsx
interface SegmentCardProps {
  segment: Segment;
  index: number;
  onUpdate: (s: Segment) => void;
  onDelete: () => void;
}

export default function SegmentCard({ segment, index, onUpdate, onDelete }: SegmentCardProps) {
  // ...
}
```

### 훅
- 커스텀 훅은 `use` 접두사
- 훅 파일은 `/renderer/hooks/useXxx.ts`
- 훅은 작게 유지. 한 가지 일만.

### 상태 관리
- 컴포넌트 로컬 상태 → `useState`
- 화면 간 공유 상태 → `zustand`
- 전역 정적 데이터 → 모듈 상수
- Context API는 가급적 X (zustand로 대체)

## Electron 메인 프로세스

### IPC 핸들러
- 모든 IPC 핸들러는 `/main/ipc/` 폴더에 도메인별로 분리
- 채널명은 `domain:action` 형식
- 응답은 `{ success: boolean, data?: T, error?: string }` 패턴

```typescript
// /main/ipc/project.ts
ipcMain.handle('project:create', async (_, sourceVideo: string, options: ShortsOptions) => {
  try {
    const project = await projectService.create(sourceVideo, options);
    return { success: true, data: project };
  } catch (error) {
    return { 
      success: false, 
      error: error instanceof Error ? error.message : '알 수 없는 오류' 
    };
  }
});
```

### preload.ts
- 화이트리스트 방식. 명시적으로 노출한 것만 사용 가능
- 그룹화해서 노출: `window.api.project.create(...)`

```typescript
contextBridge.exposeInMainWorld('api', {
  project: {
    create: (videoPath: string, options: ShortsOptions) =>
      ipcRenderer.invoke('project:create', videoPath, options),
    list: () => ipcRenderer.invoke('project:list'),
    // ...
  },
  // ...
});
```

## 파일 구조 / 명명

### 폴더
- `kebab-case`: `/main/services/file-handler.ts`
- 컴포넌트는 예외: `PascalCase`: `/components/editor/SegmentCard.tsx`

### 파일
- 컴포넌트: `PascalCase.tsx`
- 그 외 TS: `kebab-case.ts` 또는 `camelCase.ts` (일관성 유지)
- 인덱스 파일: `index.ts`로 re-export 모음

### 클래스 / 함수 / 변수
- 클래스: `PascalCase`
- 함수: `camelCase`
- 변수: `camelCase`
- 상수: `UPPER_SNAKE_CASE`
- 불리언: `is`, `has`, `should` 접두사

## 에러 처리

### 메인 프로세스
- 모든 비동기 함수는 try-catch로 감싸기
- 에러는 IPC 응답으로 전달 (예외 throw X)
- 사용자에게 보여줄 메시지는 한국어로

### 렌더러 프로세스
- IPC 응답의 `success` 필드 확인 후 처리
- 에러 시 토스트 / 에러 화면 등으로 사용자에게 표시
- 디버깅용 console.error는 OK, console.log는 작업 끝나면 제거

### 사용자 친화적 메시지
```typescript
// 나쁨
throw new Error('ENOENT: no such file or directory');

// 좋음
throw new Error('영상 파일을 찾을 수 없습니다. 경로를 확인해주세요.');
```

## 비동기 처리

### Promise 사용
- `async/await` 우선. `.then()` 체이닝 X
- 병렬 가능한 건 `Promise.all`
- 에러 처리 잊지 않기

### 진행률 콜백
- 콜백 함수 명: `onProgress`
- 인자: `{ percent: number, message?: string, stage?: string }`

```typescript
async function compressVideo(
  input: string,
  output: string,
  onProgress?: (p: { percent: number; message?: string }) => void
): Promise<void> {
  // ...
}
```

## 주석

### 기본 원칙
- **코드가 명확하면 주석 불필요**
- 주석은 "왜"를 설명. "무엇"은 코드가 설명.
- 함수 위 JSDoc은 외부 export하는 함수만
- 복잡한 로직 위에 한 줄 주석

```typescript
// 나쁨: 무엇을 하는지 주석
// 사용자 이름을 가져온다
const name = user.name;

// 좋음: 왜 그렇게 하는지 주석
// Gemini는 가끔 시간을 문자열로 반환. 명시적 변환 필요.
const start = parseFloat(String(seg.start));
```

### 한국어 vs 영어
- 코드 / 변수명: 영어
- 주석 / 사용자 메시지: 한국어
- 단, 외부 API 응답 메시지는 원어 유지

## 테스트 (이 프로젝트에선 최소화)

솔로 프로젝트라 자동 테스트 우선순위 낮음. 대신:

- 수동 테스트 케이스를 `TASK_LOG.md`에 기록
- 핵심 유틸 함수는 간단히 테스트 작성 (시간 변환 함수 등)
- ffmpeg / Gemini 호출은 실제 동작으로 검증

## 의존성 추가 시

새 npm 패키지 추가는 사용자 승인 필요. 다음 정보와 함께 제안:

1. 패키지 이름과 버전
2. 왜 필요한가
3. 대안 (직접 구현 가능한지, 다른 패키지 비교)
4. 번들 크기 영향
5. 라이선스 확인
