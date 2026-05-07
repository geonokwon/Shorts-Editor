# GOTCHAS.md

> 개발하면서 만나게 될 함정들. 같은 실수 두 번 하지 않도록.
> 새로운 함정 발견 시 즉시 추가.

## Electron 관련

### G-001. 렌더러에서 fs / require 안 됨
**증상**: 렌더러 프로세스에서 `require('fs')` 또는 `process.env` 접근 시 에러

**원인**: contextIsolation이 true이면 Node API 직접 접근 불가

**해결**: 메인 프로세스에 IPC 핸들러 추가하고 preload.ts로 노출

```typescript
// 잘못된 예 (렌더러)
import fs from 'fs';  // ❌ 

// 올바른 예
const result = await window.api.file.read('/path/to/file');  // IPC 통해
```

### G-002. preload.ts 변경이 반영 안 됨
**증상**: preload.ts 수정해도 새 함수가 window.api에 안 보임

**원인**: Electron이 preload를 캐싱. 핫 리로드만으론 안 됨

**해결**: 앱 완전히 종료 후 재시작 (`Cmd+Q` 후 `npm run dev` 다시)

### G-003. 빌드 후 ffmpeg 경로 문제
**증상**: `npm run dev`는 동작하는데 빌드한 앱에서 ffmpeg 못 찾음

**원인**: `ffmpeg-static`의 경로가 dev/prod에서 다름. asar 패키징 영향

**해결**: 
```typescript
import ffmpegStatic from 'ffmpeg-static';

const ffmpegPath = ffmpegStatic!.replace('app.asar', 'app.asar.unpacked');
```

`electron-builder` 설정에서 ffmpeg를 unpacked로:
```json
{
  "asarUnpack": ["**/node_modules/ffmpeg-static/**"]
}
```

### G-004. dev 서버 vs 프로덕션 URL
**증상**: 빌드 앱에서 화면이 안 뜨거나 다른 URL을 로드

**원인**: dev에선 `http://localhost:3000`, prod에선 빌드된 정적 파일

**해결**: electron-vite는 `process.env.ELECTRON_RENDERER_URL`을 dev에서 자동 주입. 다음 패턴 사용:
```typescript
const rendererUrl = process.env.ELECTRON_RENDERER_URL;
if (isDev && rendererUrl) {
  win.loadURL(rendererUrl);
} else {
  win.loadFile(join(__dirname, '../renderer/index.html'));
}
```

### G-005. dependencies vs devDependencies — 빌드 결과물 누락
**증상**: `npm run dev`는 동작하는데 `npm run package` 후 실행 시 `Cannot find module 'xxx'` 에러

**원인**: electron-vite의 `externalizeDepsPlugin`은 `dependencies`만 번들 외부로 빼서 `node_modules`에 복사. **`devDependencies`에 둔 런타임 모듈은 빌드 결과물에 포함 안 됨**

**해결**:
- 런타임에 require되는 패키지는 무조건 `dependencies`로
  - `electron-store`, `safeStorage`(electron 내장이라 OK), `@google/genai`, `ffmpeg-static`, `fluent-ffmpeg`, `zod` 등
- `electron`, `electron-builder`, `electron-vite`, `vite`, `typescript`, `tailwindcss`, `@types/*`은 `devDependencies`
- 헷갈리면 "이 패키지를 main/preload/renderer 코드에서 import하나?" 질문 → Yes면 `dependencies`

### G-006. asarUnpack에 ffmpeg / native 모듈 추가 잊음
**증상**: 빌드 후 ffmpeg 호출 시 ENOENT 또는 native 모듈 로드 실패

**원인**: asar로 패킹된 안에서는 바이너리 실행 불가. `asarUnpack`에 명시 필요 (G-003 연관)

**해결**: M3 도입 시 `electron-builder.yml`에 추가
```yaml
asarUnpack:
  - "**/node_modules/ffmpeg-static/**"
  - "**/node_modules/@ffprobe-installer/**"   # 필요 시
  - resources/**
```

### G-007. safeStorage는 app.whenReady() 이후에만 동작
**증상**: 앱 시작 직후 `safeStorage.encryptString()` 호출 시 에러 또는 빈 결과

**원인**: macOS Keychain 초기화가 `whenReady` 이후에 끝남. Linux에서는 `safeStorage.isEncryptionAvailable()`이 false일 수 있음

**해결**:
- safeStorage 호출은 항상 `whenReady` 이후 핸들러 안에서
- `isEncryptionAvailable()` 먼저 확인하고 false면 평문 저장 + 사용자에게 경고
- 첫 호출 시 macOS는 Keychain 접근 prompt 띄움 → 사용자에게 사전 안내 UI 권장

```typescript
ipcMain.handle('settings:save-api-key', (_, key: string) => {
  if (!safeStorage.isEncryptionAvailable()) {
    return { success: false, error: 'OS 키체인 사용 불가. macOS는 키체인 잠금 해제 필요.' };
  }
  // ...
});
```

---

## Vite/React 관련

> 2026-05-06 ADR #008로 Next.js → Vite/React 전환. 이전 G-101/G-102(Next.js App Router 관련)는 폐기됨.

### G-101. (폐기) Next.js 'use client' 누락
- 더 이상 해당 없음. Vite + React에서는 모든 컴포넌트가 클라이언트 전용.

### G-102. (폐기) Next.js 정적 export
- 더 이상 해당 없음. electron-vite가 정적 빌드를 직접 처리.

---

## Gemini API 관련

### G-201. 영상 처리 PROCESSING 상태 무한 대기
**증상**: 영상 업로드 후 state가 PROCESSING에서 안 바뀜

**원인**: 영상이 너무 크거나 형식 문제로 인덱싱 실패

**해결**: 
- 폴링 시 최대 시도 횟수 제한 (10분 정도)
- 실패 시 사용자에게 알리고 재시도 옵션

```typescript
const MAX_POLLS = 300;  // 2초 * 300 = 10분
let polls = 0;
while (file.state === 'PROCESSING') {
  if (polls++ > MAX_POLLS) {
    throw new Error('영상 처리가 너무 오래 걸립니다. 영상 크기를 줄여보세요.');
  }
  await new Promise(r => setTimeout(r, 2000));
  file = await ai.files.get({ name: uploaded.name! });
}
```

### G-202. responseSchema 적용했는데 마크다운으로 옴
**증상**: ` ```json ... ``` ` 형태로 응답이 옴

**원인**: 가끔 모델이 형식 무시. 특히 복잡한 스키마일 때

**해결**: 
- 응답 파싱 전 마크다운 fence 제거
- zod 검증 후 실패 시 1회 재시도

```typescript
const cleaned = response.text!
  .replace(/^```json\s*/i, '')
  .replace(/\s*```$/, '')
  .trim();
const parsed = JSON.parse(cleaned);
```

### G-203. 한글 응답에 이상한 공백
**증상**: 자막 텍스트에 `한 글 자` 처럼 공백 들어감

**원인**: 일부 모델이 토큰화 과정에서 한글 분리

**해결**: 후처리로 정리
```typescript
text = text.replace(/([가-힣])\s+([가-힣])/g, '$1$2');
```

### G-204. 시간이 문자열로 옴
**증상**: `start: "12.5"` 처럼 number가 아닌 string

**해결**: zod 변환 또는 명시적 파싱
```typescript
const SegmentSchema = z.object({
  start: z.preprocess((v) => Number(v), z.number()),
  end: z.preprocess((v) => Number(v), z.number()),
});
```

---

## ffmpeg 관련

### G-301. `-c copy`로 자르면 시간이 어긋남
**증상**: 12.5초부터 자르라고 했는데 12.0초나 13.0초부터 시작

**원인**: `-c copy`는 키프레임 단위로만 자를 수 있음

**해결**: 정확도 필요한 경우 `-c copy` 빼기
```bash
# 빠르지만 부정확
ffmpeg -ss 12.5 -to 18.3 -i input.mp4 -c copy output.mp4

# 느리지만 정확 (재인코딩)
ffmpeg -ss 12.5 -to 18.3 -i input.mp4 -c:v libx264 -preset fast output.mp4
```

### G-302. 자막 ASS에서 한글 깨짐
**증상**: 자막에 □□□ 또는 빈칸으로 표시

**원인**: 한글 폰트가 시스템에 없거나 ffmpeg가 못 찾음

**해결**: 
- ASS 파일에 폰트 명시: `Style: Default,Pretendard,...`
- 빌드 시 폰트 파일 번들링
- ffmpeg에 fontconfig 설정 또는 fontsdir 명시

```bash
ffmpeg -i input.mp4 -vf "ass=subs.ass:fontsdir=./fonts" output.mp4
```

### G-303. concat 시 영상 깨짐
**증상**: 클립들 합쳤더니 화면 깨지거나 오디오 어긋남

**원인**: 클립들의 코덱 / 해상도 / 프레임레이트 / 샘플레이트 불일치

**해결**: 
- 가능하면 `-c copy` 사용 (같은 소스에서 나온 클립이면 OK)
- 다른 소스면 일단 동일 포맷으로 재인코딩 후 concat

### G-304. 진행률 콜백이 동작 안 함
**증상**: fluent-ffmpeg의 `progress` 이벤트가 안 옴

**원인**: ffmpeg 옵션 중 `-progress` 또는 `-stats`가 누락

**해결**: fluent-ffmpeg는 자동 처리하지만, 안 되면 명시적으로
```typescript
ffmpeg(input)
  .on('progress', (p) => console.log(p.percent))
  .on('end', () => console.log('done'))
  .on('error', (err) => console.error(err))
  .save(output);
```

---

## TypeScript 관련

### G-401. ipcMain.handle의 타입 추론 안 됨
**증상**: 렌더러에서 IPC 결과의 타입이 `unknown`

**해결**: shared types에 IPC 채널별 타입 정의 후 wrapper 함수
```typescript
// shared/ipc-types.ts
export interface IPCMap {
  'project:create': {
    args: [videoPath: string, options: ShortsOptions];
    return: { success: boolean; data?: Project; error?: string };
  };
}

// preload.ts
const invoke = <K extends keyof IPCMap>(
  channel: K, 
  ...args: IPCMap[K]['args']
): Promise<IPCMap[K]['return']> => {
  return ipcRenderer.invoke(channel, ...args) as any;
};
```

---

## React 관련

### G-501. 비디오 요소 제어 안 됨
**증상**: `videoRef.current.play()` 호출했는데 동작 안 함

**원인**: 첫 렌더 시 ref가 null. 또는 브라우저 자동재생 정책

**해결**: 
- ref 사용 전 null 체크
- 사용자 제스처 (클릭) 후에만 play 호출

### G-502. zustand persist 설정 후 SSR 에러
**증상**: hydration mismatch 또는 localStorage undefined

**원인**: 서버에서 렌더링 시 localStorage 없음

**해결**: zustand persist의 `skipHydration` 옵션 사용 또는 클라이언트 전용으로

---

## 시간축 관련 (가장 헷갈리는 부분) ⚠️

### G-601. segments 시간과 subtitles 시간 좌표계 다름
**증상**: 자막이 엉뚱한 시점에 표시되거나 안 나타남

**원인**: 
- segments: 원본 영상 기준 시간
- subtitles: 출력 영상 기준 시간 (구간 잘라 합친 후)

**해결**: Gemini한테 프롬프트로 명시. 코드에서도 변환 함수 거치기

```typescript
// 원본 시간 → 출력 시간 변환
function originalToOutputTime(originalTime: number, segments: Segment[]): number {
  let outputTime = 0;
  for (const seg of segments) {
    if (originalTime >= seg.start && originalTime <= seg.end) {
      return outputTime + (originalTime - seg.start);
    }
    if (originalTime > seg.end) {
      outputTime += seg.end - seg.start;
    }
  }
  throw new Error('해당 시간이 어떤 segment에도 속하지 않음');
}
```

---

## 프로젝트 시스템 관련 (M5)

### G-701. JSON 부분 쓰기로 프로젝트 메타 손상
**증상**: 디스크 가득 차거나 앱 강제 종료 후 다시 띄우면 `project.json`이 잘려서 `JSON.parse` 에러

**원인**: `writeFile`은 원자적이지 않음. 쓰는 도중 죽으면 반쪽 파일이 남음

**해결**: 같은 디렉터리에 `.tmp` 파일로 쓴 뒤 `rename` (POSIX rename은 atomic)
```typescript
const tmp = `${target}.${randomUUID()}.tmp`;
await writeFile(tmp, json, 'utf8');
await rename(tmp, target);
```

`src/main/services/projects.ts`의 `writeJsonAtomic`이 이 패턴.

### G-702. analysis.json을 변경 가능한 것으로 착각
**증상**: 사용자가 검토 화면에서 수정한 게 분석 원본을 덮어써서 "원본 복원"이 무의미해짐

**원인**: `analysis.json`은 Gemini 응답의 **불변 사본**. `edit.json`이 작업본.

**해결**:
- `saveAnalysis`는 한 번만 호출. 두 번째 호출은 명시적으로 거부 (서비스에서 검사).
- 사용자 편집은 항상 `saveEdit`만 호출. analysis.json 절대 안 건드림.
- "원본 복원" = analysis.json을 edit.json으로 복사 (별도 IPC가 추후 M7에서 추가 예정).

### G-703. history 폴더 ISO timestamp 파일명
**증상**: 윈도우에서 `:` 들어간 파일명이 거부됨

**원인**: ISO string은 `2026-05-06T10:30:15.123Z`처럼 콜론/마침표를 포함. 윈도우 파일시스템에서 `:`는 예약 문자.

**해결**: 파일명에는 `:`/`.`을 `-`로 치환한 `edit-2026-05-06T10-30-15-123Z.json`. 표시용 timestamp는 스냅샷 JSON 안의 필드에서 다시 읽어옴.

```typescript
function isoForFilename(iso: string): string {
  return iso.replace(/[:.]/g, '-');
}
```

### G-704. saveEdit 무변경 호출에서도 history 쌓이는 함정
**증상**: 자동 저장이 1초마다 호출되면 history 폴더가 폭발

**원인**: 매번 스냅샷 생성하면 의미 없는 중복본 쌓임

**해결**: `saveEdit` 안에서 직렬화 비교(JSON.stringify(prev) === JSON.stringify(next))로 변경 없으면 스냅샷 미생성. 반환값 `snapshotCreated`로 호출자에게 알림.

### G-705. 프로젝트 ID 경로 인젝션
**증상**: 렌더러에서 `id="../../etc/passwd"` 보내면 임의 경로 접근 가능

**원인**: `path.join(root, userInput)`은 `..` 정상화로 root 밖으로 빠져나갈 수 있음

**해결**: 서비스 진입점에서 id 형식 검증. `/^[a-zA-Z0-9_-]+$/`만 허용 (UUID 호환). 스냅샷 파일명도 `..`/`/`/`\` 포함 시 거부.
---

## ASS 자막 관련

### G-801. ASS 색상 형식은 BGR (반전 주의)
**증상**: 노란색으로 지정했는데 다른 색으로 표시됨

**원인**: ASS 색상 형식은 `&HAABBGGRR` (BGR 순서). RGB와 반대.
노란색(Yellow) = R:255, G:255, B:0 → `&H00FFFF&` (B=00, G=FF, R=FF)

**해결**: 색상 지정 시 RGB 순서 뒤집기
```
흰색: &H00FFFFFF (BGR: FF FF FF)
검은: &H00000000
노란: &H00FFFF&  (B=00, G=FF, R=FF)  ← 흔히 헷갈림
빨간: &H000000FF (B=00, G=00, R=FF)
```

### G-802. ASS 시간 형식 H:MM:SS.cc (센티초, 밀리초 아님)
**증상**: 자막 타이밍이 10배 빠르거나 느림

**원인**: ASS는 1/100초(센티초) 단위. 밀리초로 착각하면 10배 오차.

**해결**: `secondsToAssTime(sec)` 함수 사용. 직접 구현 시:
```typescript
const totalCs = Math.round(seconds * 100);  // 밀리초 아님!
const cc = totalCs % 100;
```

### G-803. ffmpeg ass 필터에서 한글 폰트 못 찾음
**증상**: 자막에 한글 □□□ 또는 빈칸으로 표시 (G-302 참조)

**추가 원인**: macOS에서 시스템 폰트 경로를 fontconfig가 못 찾는 경우 있음.

**해결 우선순위**:
1. ASS 스타일에 정확한 폰트명 명시 (`Apple SD Gothic Neo`)
2. 여전히 안 되면 fontsdir 옵션으로 폰트 경로 명시
3. 폰트 번들링 (M11에서 처리 예정)

```bash
# fontsdir 명시 방법
ffmpeg -i input.mp4 -vf "ass=subs.ass:fontsdir=/System/Library/Fonts" output.mp4
```

### G-805. libass가 fontsdir의 Bold 폰트를 못 찾는 문제 (Bold=0 + Bold-only 번들)
**증상**: fontsdir에 Pretendard-Bold.otf를 번들했는데 자막이 시스템 sans-serif로 burn-in됨

**원인**: `Style`의 `Bold=0`(Regular)을 요청하면 libass가 fontsdir에서 "Pretendard Regular"를 찾음.
번들에 Bold 웨이트만 있으면 매칭 실패 → 시스템 폰트 폴백.

**해결**:
1. `ass-styles.ts` `buildStyleLine`의 Bold 플래그를 0→1로 변경. 번들된 Bold 웨이트와 일치.
2. `burnSubtitles`에 `force_style='Fontname=Pretendard\\,Bold=1'` 옵션 추가 (belt-and-suspenders).
   쉼표는 ffmpeg 필터 구분자이므로 `\\,`로 이스케이프 → libass에는 `,`로 전달.
3. `-loglevel verbose`로 libass fontselect 메시지를 stderr에 출력해 진단 가능.

**진단 방법**: dev 재시작 후 burn-in 처리 시 Electron 콘솔에서 `[burnSubtitles][libass]` 라인 확인.
`fontselect: (Pretendard, 400, 0)` 같은 메시지에서 weight/slant 값이 매칭되는지 체크.

### G-804. ASS highlight 스타일에서 강조 단어 공백 처리
**증상**: "정말대박이다"에서 "대박" 강조 시 공백 없이 붙어서 나옴

**원인**: emphasis 단어 치환 시 앞뒤 공백을 별도 토큰으로 보존하지 않으면 공백이 사라짐.

**해결**: `text.split(/(\s+)/)` 방식으로 공백 구분자도 토큰에 포함시킴.
```typescript
const tokens = text.split(/(\s+)/); // 공백 토큰도 보존
```

---

---

## 분석 파이프라인 IPC 관련 (M6)

### G-901. analysis:start 응답을 await만 하면 결과를 못 받음
**증상**: 렌더러가 `await window.api.analysis.start(...)` 후 결과만 기다리면 영원히 끝나지 않음

**원인**: `analysis:start` invoke는 **즉시 `{ started: true }`만 반환**한다. 실제 결과는
`analysis:progress` / `analysis:complete` / `analysis:error` 이벤트로 비동기 송출됨.
파이프라인은 메인에서 백그라운드로 돌고 있음.

**해결**: 시작 전에 onProgress/onComplete/onError 구독 먼저 설정. 컴포넌트 unmount 시
구독 해제 함수(반환값) 호출 잊지 말 것.

```typescript
useEffect(() => {
  const offProgress = window.api.analysis.onProgress(setProgress);
  const offComplete = window.api.analysis.onComplete((e) => router.push(`/edit/${e.projectId}`));
  const offError = window.api.analysis.onError((e) => toast.error(e.message));
  return () => { offProgress(); offComplete(); offError(); };
}, []);
```

### G-902. webContents.send는 destroy된 sender에 호출하면 throw
**증상**: 분석 진행 중 윈도우 닫으면 메인 프로세스 크래시

**원인**: `webContents.send()`는 sender가 destroyed 상태에서 호출되면 예외 발생.
파이프라인은 단일 윈도우 sender를 캡쳐해서 보내므로 윈도우 닫혀도 멈추지 않음.

**해결**: `src/main/ipc/analysis.ts`의 `safeSend()` 헬퍼처럼 `isDestroyed()` 검사 + try/catch.
파이프라인은 이벤트 송출 실패를 무시하고 finally에서 cleanup만 보장.

### G-903. 분석 단계별 percent 가중치는 누적값, 단조 증가 보장
**증상**: progress bar가 뒤로 점프하거나 단계 사이에 빈 구간 생김

**원인**: 단계마다 `lower~upper`가 정해진 누적 percent 시스템(0→20→30→50→80→90→100).
ffmpeg progress 콜백은 단계 안에서만 0→100 변동하므로 반드시 `lower + (rawPct/100)*(upper-lower)`로
매핑해야 함. 직접 raw percent를 보내면 stage 경계에서 점프.

**해결**: 새 단계 함수 추가 시 `STAGE_RANGE`(`@shared/analysis-ipc`)에 가중치 등록.
이벤트 발사는 항상 매핑된 누적값으로.

### G-904. analysis:start 중복 호출 차단
**증상**: 같은 프로젝트 두 번 시작하면 임시 파일 경합 / Gemini 업로드 두 번

**원인**: 파이프라인은 stateless라 호출자가 락을 안 잡으면 중복 실행됨.

**해결**: `analysis-pipeline.ts`의 `inflight: Set<projectId>`로 메인에서 락. 두 번째 호출은
즉시 error 이벤트로 거절. UI도 시작 버튼을 status='analyzing'일 때 disable.

### G-905. 분석 파이프라인 cancel은 graceful, 즉시 abort 아님
**증상**: cancel 호출했는데 ffmpeg/Gemini 호출이 끝까지 돈다

**원인**: v1 구현은 단계 경계 검사(`checkCancelled`)로만 정지. 진행 중인 외부 호출(예: ffmpeg
프로세스, Gemini upload)은 자체 abort handle을 안 받음.

**해결**: 실 abort가 필요해지면 `compressForAnalysis`에 `AbortSignal` 받기, ffmpeg
`command.kill('SIGKILL')` 노출. M6/M7에서 사용자가 정말 즉시 멈춰야 한다고 하면 추가.
지금은 `cancelled: true` 반환만으로 충분 (사용자 인지용).

---

## 지침(Knowledge) 시스템 관련 (refactor)

### G-A01. tsx/tsc는 `?raw` import를 모르므로 verify 스크립트는 stub 필요
**증상**: `verify-knowledge.ts` 직접 실행 시 `Cannot find module './core/universal.md?raw'`

**원인**: `?raw` 쿼리 suffix는 Vite 전용 문법. tsc는 모듈 경로로 그대로 emit하고 Node는 그 경로를 찾지 못함.

**해결**: M5 verify-projects 패턴처럼 tsc emit 후 builder.js에서 `__importDefault(require("...md?raw"))` 라인을 stub `{ default: "..." }` 로 치환. defaults-seed.js도 통째로 덮어쓰기. (`scripts/run-verify-knowledge.mjs` 참조.)

### G-A02. userData/knowledge에 시드 자동 복사는 best-effort
**증상**: 첫 실행 시 시드 복사가 실패하면 앱이 안 뜸

**원인**: 디스크 권한, 잠금된 파일 등으로 `mkdir`/`writeFile`이 throw할 수 있음. 시드 복사는 사용자 경험을 위한 편의일 뿐 앱 부팅 필수 경로가 아님.

**해결**: `src/main/index.ts`의 `whenReady` 안에서 `ensureSeededOnFirstRun()`을 try/catch로 감싸 실패 시 console.warn만 하고 계속 진행. 사용자는 설정 화면에서 `knowledge:restoreDefaults`로 수동 복원 가능.

### G-A03. 시드 .md를 extraResources로 두지 말고 ?raw 임베드
**증상**: production 패키징에서 `prompts/defaults/*.md`를 못 찾음

**원인**: electron-vite의 main 번들은 .md를 자동 복사하지 않음. extraResources나 asar.unpacked로 처리할 수도 있지만 경로 분기가 복잡해짐.

**해결**: `defaults-seed.ts`에서 `?raw` import로 .md 본문을 string으로 import → 번들 시 main/index.js 안의 string 상수로 박힘. dev/prod 동일 동작. 검증: `grep "채널 지침서 V6" out/main/index.js`. 단점은 새 시드 추가 시 ts 코드 수정 필요(시드는 거의 안 바뀌므로 OK).

### G-A04. buildAnalysisPrompt가 async로 바뀜
**증상**: `await` 안 붙이면 `Promise<string>`을 그대로 프롬프트로 보내서 `[object Promise]`가 Gemini로 감

**원인**: 사용자 지침 시스템 도입(2026-05-06)으로 빌더가 `services/knowledge.readAllKnowledgeAsPrompt()`를 호출 → async가 됨.

**해결**: 호출자(`analysis-pipeline.ts`)에서 반드시 `await deps.buildAnalysisPrompt(opts)`. 다른 호출처가 추가될 때마다 점검.

### G-A05. 파일명 화이트리스트는 한글 포함, 확장자는 .md/.json만
**증상**: 사용자가 `지침.txt`나 `script.exe` 업로드 시도 시 거부

**원인**: 보안 — 임의 확장자 허용은 향후 OS shell에 의해 실행될 위험. 한글 채널 운영자 편의를 위해 한글 파일명은 허용.

**해결**: `KNOWLEDGE_NAME_PATTERN = /^[a-zA-Z0-9가-힣 _.\-]+\.(md|json)$/`. `..`, `/`, `\` 거부. `assertSafeName`이 모든 CRUD 진입점에서 호출되도록 유지.

---

## 작성 시 추가하기

새 함정 발견 시:
1. 다음 비어 있는 ID로 항목 추가 (G-XXX)
2. 카테고리 (Electron / Next.js / Gemini / ffmpeg / TS / React / 시간축 / 기타)
3. 증상 / 원인 / 해결 형식

```markdown
### G-NNN. [짧은 설명]
**증상**: 

**원인**: 

**해결**: 
```
