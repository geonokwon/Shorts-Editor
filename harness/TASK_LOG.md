# TASK_LOG.md

> 작업할 때마다 이 파일에 기록한다. 컨텍스트가 사라져도 다음 세션에서 즉시 이어갈 수 있도록.
> **작성 원칙**: 최신 항목이 위로. 시간순 역순.

## 작성 형식

```markdown
## [날짜] [작업명]
- 상태: 시작 / 진행 중 / 완료 / 보류
- 시작: 2026-MM-DD HH:MM
- 종료: 2026-MM-DD HH:MM
- 마일스톤: M1 / M2 / ...
- 영향 받은 파일:
  - 새로 생성: `src/main/services/gemini.ts`
  - 수정: `src/main/index.ts`
- 작업 내용:
  - 무엇을 했는가 (한 단락)
- 발견한 이슈:
  - 있었다면 기록
- 다음 단계:
  - 무엇을 해야 하는가
- 참고:
  - 관련 링크 / 코드 / 결정
```

---

## 2026-05-07 - M7 Wave 1: 검토/수정 화면 (S3) 구현

- 상태: 완료
- 시작: 2026-05-07
- 종료: 2026-05-07
- 마일스톤: M7 Wave 1
- worktree: `.claude/worktrees/agent-a18390d6f1596cbd5` (브랜치 `feature/m7-editor-wave1`)
- 영향 받은 파일:
  - 새로 생성:
    - `src/renderer/src/lib/time-axis.ts` — 시간 포맷/파싱 + 시간축 변환 (G-601 렌더러 복제)
    - `src/renderer/src/store/editor.ts` — zustand 편집 스토어 (bundle/edit/dirty/savePhase + mutator)
    - `src/renderer/src/components/editor/TimeInput.tsx` — MM:SS.s 입력 + ◄ ► 0.1초 미세조정
    - `src/renderer/src/components/editor/PositionSelector.tsx` — top/center/bottom (PillGroup 래퍼)
    - `src/renderer/src/components/editor/EmphasisChips.tsx` — 강조 단어 칩 추가/제거
    - `src/renderer/src/components/editor/VideoPreview.tsx` — HTML5 video + 컨트롤 + playRange API (forwardRef)
    - `src/renderer/src/components/editor/SegmentCard.tsx` — 구간 카드 (시간/이유/▶/↑↓/✕)
    - `src/renderer/src/components/editor/SegmentList.tsx` — 구간 목록 + 추가
    - `src/renderer/src/components/editor/SubtitleCard.tsx` — 자막 카드 (텍스트/시간/강조/위치)
    - `src/renderer/src/components/editor/SubtitleList.tsx` — 자막 목록 + 활성 자막 강조
    - `src/renderer/src/components/editor/RestoreOriginalButton.tsx` — 원본 복원 + Modal 확인
    - `src/renderer/src/components/editor/useAutoSave.ts` — debounce 1초 자동 저장 훅 + flushAutoSave
    - `src/renderer/src/screens/S3Editor.tsx` — 메인 편집 화면 (좌 비디오 / 우 탭)
  - 수정:
    - `src/renderer/src/App.tsx` — `/projects/:id/edit` 라우트를 `<S3Editor />`로 교체
    - `harness/FEATURE_LIST.md` — M7 Wave 1 항목 19개 🟢, Wave 2 4개 🔴 분리. 19/23.
- 작업 내용:
  - **컴포넌트 분리 가이드 준수**: 각 파일 250줄 이내. S3Editor.tsx는 ready/loading/error 분기 외 sub-component(SaveIndicator, ActionBar, TabSwitcher) 인라인.
  - **시간축 처리 (G-601)**: segments는 원본 영상 기준, subtitles는 출력 영상 기준. 렌더러 lib에 `originalToOutputTime`/`outputToOriginalTime`을 main의 utils와 동일한 시맨틱으로 복제하되 throw 대신 null 반환. SubtitleCard는 출력→원본 보조 표기로 사용자 인지 도움.
  - **VideoPreview**: `forwardRef`로 명령형 API(`seek`/`playRange`/`play`/`pause`) 노출. 구간 ▶ 버튼은 `playRange(start, end)` 호출 → timeupdate에서 종료 시각 도달 시 자동 pause. file:// URL은 한글 경로 안전을 위해 `encodeURI`. webSecurity는 default true이지만 dev에선 일부 브라우저 정책상 file://가 막힐 수 있음 — onError로 사용자에게 경로 표시.
  - **자동 저장**: `useAutoSave` 훅이 `dirty + edit` 변화 관찰 → 1초 debounce → `window.api.projects.saveEdit` 호출. 진행 중 새 변경 들어오면 inFlight id로 결과 무시하고 새 호출 시작. 실패 시 토스트.
  - **원본 복원**: `bundle.analysis`를 `saveEdit`으로 다시 저장(=edit.json 덮어쓰기 + history 자동 스냅샷). 성공 시 store의 `applyAnalysisAsEdit`로 즉시 메모리 반영. 변경 이력은 백엔드 history에 보존된다고 모달에서 명시.
  - **처리 시작 버튼**: dirty면 먼저 `flushAutoSave`로 즉시 저장 후 `/projects/:id/process`(M9 placeholder)로 이동. 저장 실패 시 토스트 + 이동 취소.
  - **디자인 결정**: AppShell `bleed` 모드로 마진 직접 제어. 좌(비디오) sticky + 우(편집) 탭 레이아웃. 하단 sticky ActionBar로 "처리 시작" 노출. SaveIndicator는 우상단 작은 칩.
- 자가 점검:
  - `npm run typecheck` ✓ (node + web 둘 다)
  - `npm run build` ✓ (out/main 41KB / out/renderer 763KB / 75 modules)
  - 코드 경로 검증 (npm run dev은 띄우지 않음): 라우트 매칭 ✓, 모든 컴포넌트 props 정의 ✓, 비디오/스토어/IPC 흐름 ✓.
  - 한국어 일관성: 존댓말 통일. "저장하기"/"처리 시작"/"원본 복원"/"되돌리시겠습니까" 등.
- 발견한 이슈 / 보류:
  - **Wave 2 (다음)**: Timeline SVG 미니맵 / @dnd-kit 드래그앤드롭 / ffmpeg 빠른 미리보기 / 키보드 단축키 — 모두 의도적 보류, FEATURE_LIST.md에 🔴.
  - **dev에서 file:// 비디오 로드 검증 필요**: 본 worktree에서 `npm run dev` 실행은 하지 않음. webSecurity default true + dev 서버 origin 다름으로 인한 차단 가능성. onError 분기로 사용자 가이드 표시. 안 되면 `webPreferences.webSecurity: false` 토글 또는 custom `media://` 프로토콜 등록을 backend 에이전트에 요청 필요.
  - **드래그앤드롭은 Wave 2**: ↑↓ 버튼만 제공.
- 다음 단계:
  - Wave 2: dnd, 미니맵, 단축키, ffmpeg 미리보기.
  - 사용자 수동 검증: 분석 완료한 프로젝트로 `/projects/:id/edit` 진입 → 모든 편집 동작 확인.

---

## 2026-05-06 - 지침(Knowledge) 시스템 리팩터

- 상태: 완료
- 시작: 2026-05-06
- 종료: 2026-05-06
- 마일스톤: refactor (M4/M6 후속)
- worktree: `.claude/worktrees/agent-ad81addabf76b6aaa` (브랜치 `feature/knowledge-system`)
- 영향 받은 파일:
  - 새로 생성:
    - `src/shared/knowledge.ts` — KnowledgeIPCMap, KnowledgeFile, KnowledgeApi, 정책 상수
    - `src/main/services/knowledge.ts` — fs CRUD + 원자적 쓰기 + 시드 + readAllKnowledgeAsPrompt
    - `src/main/ipc/knowledge.ts` — 8개 채널 핸들러 (G-401 패턴)
    - `src/main/prompts/defaults-seed.ts` — `?raw` import로 시드 메인 번들 임베드
    - `src/main/prompts/defaults/01-channel-guideline.md` — V6 가이드 시드
    - `src/main/prompts/defaults/02-meme-reference.md` — 유행어 자료 시드
    - `scripts/verify-knowledge.ts` — 57개 assertion
    - `scripts/tsconfig.verify-knowledge.json`
    - `scripts/run-verify-knowledge.mjs` — tsc emit + alias 치환 + `?raw` stub 처리
  - 수정:
    - `src/main/prompts/builder.ts` — async 리팩터. brand/*.md 10개 import 폐기. knowledge service 호출.
    - `src/main/services/analysis-pipeline.ts` — `await deps.buildAnalysisPrompt(...)` 추가
    - `src/main/index.ts` — `ensureSeededOnFirstRun()` + `registerKnowledgeHandlers()` 추가
    - `src/preload/index.ts` — `window.api.knowledge.*` 노출
    - `docs/02_기술아키텍처.md` — knowledge:* 채널 + 폴더 구조 갱신
    - `harness/GOTCHAS.md` — G-A01~G-A05 추가
    - `harness/FEATURE_LIST.md` — "지침 관리" 카테고리 추가, 11개 항목 🟢
  - 삭제:
    - `src/main/prompts/brand/` 폴더 전체 (10개 .md placeholder)
- 작업 내용:
  - **모델 전환**: 코드 박힘 brand/*.md(10개) + tone 파일 선택자 → userData/knowledge/*.md 사용자 자유 편집. tone/audience/hook/subtitleStyle 등은 파일 선택자가 아니라 프롬프트 끝에 런타임 파라미터로 주입.
  - **시드 임베드 전략 (G-A03)**: `extraResources` / `asar.unpacked` 분기 회피. `defaults-seed.ts`에서 `?raw` import → 메인 번들의 string 상수로 박힘. 빌드 결과 `out/main/index.js`에 시드 본문 4종(universal, format, channel-guideline, meme-reference) 모두 grep으로 확인됨. dev/prod 동일.
  - **첫 실행 시드 복사 (G-A02)**: `whenReady` → `ensureSeededOnFirstRun()` best-effort. userData/knowledge가 없거나 .md/.json 0개면 시드 복사. 실패해도 앱 부팅은 진행. mtime은 writeFile 자동(현재 시각).
  - **builder async 리팩터 (G-A04)**: `buildAnalysisPrompt(opts)` → Promise<string>. 어셈블 순서: SYSTEM HEADER → universal → 사용자 채널 지침(알파벳 순 concat, `### {filename}` 헤더) → format → 옵션. 빈 knowledge 시 fallback 메시지.
  - **보안 (G-A05)**: `KNOWLEDGE_NAME_PATTERN = /^[a-zA-Z0-9가-힣 _.\-]+\.(md|json)$/`. `..`, `/`, `\` 거부. 1 MiB 크기 제한. 원자적 쓰기(.tmp → rename, G-701 패턴 재사용). 모든 CRUD 진입점에서 `assertSafeName` 호출.
  - **CRUD 8 채널**: list / read / upload / rename / update / delete / restoreDefaults(replace|merge) / openFolder. openFolder는 `shell.openPath`로 외부 에디터 사용 지원.
  - **검증 스크립트 (G-A01)**: M5 패턴 재사용. tsc emit 후 builder.js 안 `__importDefault(require("...md?raw"))` 패턴을 stub `{ default: "..." }`로 치환. defaults-seed.js 통째 덮어쓰기. 57 assertion: 빈 상태 → upload(한글/영문/json) → list 정렬 → read/update/rename(충돌 거부)/delete → 보안 8케이스 → 1MB 경계 → concat 알파벳 → restoreDefaults(replace/merge/잘못된 mode) → buildAnalysisPrompt 통합(시드 포함, 옵션 주입, 빈 knowledge fallback).
- 검증:
  - `npm run typecheck` ✓ (에러 0)
  - `npm run build` ✓ (main 38 → 45.40 KB, preload 2.91 KB, renderer 647 KB. main 증가는 시드 .md 4종 임베드 때문)
  - `node scripts/run-verify-knowledge.mjs` ✓ 57/57
  - **prod 시드 임베드 검증**: `grep "채널 지침서 V6" out/main/index.js` 1건, `grep "유행어" out/main/index.js` 1건, universal/format도 모두 발견. extraResources 불필요 확인.
- 새로 추가된 GOTCHAS:
  - G-A01: tsx/tsc는 `?raw` 모름 → verify 스크립트 stub
  - G-A02: 시드 복사는 best-effort (앱 부팅 차단 X)
  - G-A03: 시드는 `?raw` 임베드, extraResources 안 씀
  - G-A04: buildAnalysisPrompt async — await 누락 시 `[object Promise]` Gemini로 감
  - G-A05: 파일명 화이트리스트 — 한글 포함, .md/.json만
- 의사결정:
  - **`?raw` 임베드 vs extraResources**: 임베드 채택. 시드는 거의 안 바뀜(연 1~2회). production 경로 분기 / asar 처리 회피로 dev/prod 동작 동일성 확보. 새 시드 추가는 `defaults-seed.ts`에 import 한 줄 추가뿐.
  - **첫 실행 트리거 위치**: settings.ensureSafeStorage와 분리해 `whenReady`에서 직접 호출. 사용자가 설정 화면 안 거쳐도 메인 화면 진입 직후부터 knowledge가 채워져 있음.
  - **kind: 'md' | 'json' 분리**: JSON도 허용 — 향후 구조화된 옵션/프리셋 시드로 사용 가능. 현재 빌더는 텍스트로 그대로 concat (Gemini가 알아서 해석).
  - **opts 런타임 파라미터화**: tone이 파일 선택자에서 단순 라벨로 격하. 핵심 톤/스타일은 사용자가 knowledge에 자유롭게 기술하고, 옵션은 "이번 영상" 단위 미세 조정만.
- 다음 단계:
  - frontend-engineer 병렬 작업 (`window.api.knowledge.*` 사용한 S7 설정 화면 또는 별도 지침 관리 화면)
  - shared/knowledge.ts가 양쪽 진실 소스. 채널/타입 변경 시 양 worktree 동기화
- 보류 사항:
  - **시드 본문 품질**: 현재 V6 가이드/유행어 자료는 합리적인 한국어 placeholder. 실제 채널 운영자가 채워둔 V6 원문이 있으면 `defaults/01-channel-guideline.md` 교체만 하면 됨.
  - **JSON kind 활용**: 현재 빌더는 .md/.json 차별 X. 향후 JSON으로 구조화된 프리셋(예: 자막 스타일 매핑)을 받고 싶으면 builder에서 분기 추가 필요.
  - **파일명 변경 시 자동 백업**: rename은 atomic이지만 잘못 rename 시 복구 수단 없음. 필요 시 history/ 폴더 패턴(M5)을 knowledge에도 적용 고려.
- 참고:
  - 채널 contract: `src/shared/knowledge.ts` (KnowledgeIPCMap)
  - GOTCHAS G-A01~G-A05
  - 검증 스크립트 출력: 57 assertion all pass

---

## 2026-05-06 - M6 분석 파이프라인 IPC 백엔드
- 상태: 완료
- 시작: 2026-05-06
- 종료: 2026-05-06
- 마일스톤: M6 (백엔드만 — S1/S2 UI는 frontend-engineer 담당)
- worktree: `.claude/worktrees/agent-a94a1b00b0765486d` (브랜치 `feature/analysis-ipc`)
- 영향 받은 파일:
  - 새로 생성:
    - `src/shared/analysis-ipc.ts` (AnalysisIPCMap, AnalysisStage, STAGE_RANGE, AnalysisApi, 이벤트 페이로드 타입)
    - `src/main/services/analysis-pipeline.ts` (compress→upload→analyze→validate→save 오케스트레이션)
    - `src/main/ipc/analysis.ts` (registerAnalysisHandlers + safeSend + emitter 빌더)
    - `scripts/verify-analysis.ts` (32개 assertion)
    - `scripts/tsconfig.verify-analysis.json`
    - `scripts/run-verify-analysis.mjs` (tsc emit + alias 치환 + 외부 의존 stub 작성 + 실행)
  - 수정:
    - `src/main/index.ts` (registerAnalysisHandlers 호출 추가, whenReady 이후)
    - `src/preload/index.ts` (window.api.analysis.* + onProgress/onComplete/onError 구독 헬퍼)
    - `docs/02_기술아키텍처.md` (analysis 채널 contract 정식화 — start/cancel + 3개 이벤트 + STAGE_RANGE)
    - `harness/GOTCHAS.md` (G-901~G-905 추가)
    - `harness/FEATURE_LIST.md` (M6 항목 2개 🟢, 진행률 41/82 → 43/82)
- 작업 내용:
  - 채널 contract 확정. invoke 2개(analysis:start/cancel) + send 3개(progress/complete/error).
  - **즉시 응답 + 비동기 이벤트 패턴**: start는 `{ started: true }` 즉시 반환. 파이프라인은 백그라운드 실행. 결과는 webContents.send로 송출. (G-901)
  - **단계별 누적 percent**: STAGE_RANGE에 가중치 박제 — compressing 0–20, uploading 20–30, processing 30–50, analyzing 50–80, validating 80–90, saving 90–100. ffmpeg progress는 단계 안에서 lower→upper로 매핑. (G-903)
  - **inflight 락**: 동일 projectId 중복 시작 차단. cancel은 graceful — 단계 경계 검사로 정지(다음 단계 진입 시 CancelledError throw). 진행 중인 ffmpeg/Gemini 호출은 끝까지 진행. (G-904, G-905)
  - **clampSubtitlesToOutputDuration**: G-601 안전장치. Gemini는 OUTPUT timeline subtitles 약속이지만 가끔 어김 → segments 합산 길이 초과 자막은 클램프 후 zero-length는 제거.
  - **에러 격리**: 파이프라인은 throw 안 함. 모든 에러는 status='failed' + errorMessage 저장 + error 이벤트 송출. 메인 프로세스 보호.
  - **destroyed sender**: safeSend()에서 isDestroyed() 검사 + try/catch. 윈도우 닫혀도 메인 안 죽음. (G-902)
  - **deps 주입 패턴**: runAnalysis가 getApiKeyPlain/compressForAnalysis/analyzeVideo/buildAnalysisPrompt를 옵셔널 deps로 받음 → 검증 스크립트에서 stub 가능.
  - **검증 스크립트**: 32개 assertion (clamp 4 + happy 17 + error 6 + missing key 2 + invalid status 2 + retry 3 = 34, 실제 32 — 일부 같이 묶임). M5 스타일 tsc 컴파일 + alias 치환 + 추가로 외부 의존(`./ffmpeg`, `./gemini`, `./settings`, `../prompts/builder`) stub 모듈을 .dist에 직접 작성하는 방식으로 `?raw` import 회피.
- 검증:
  - `npm run typecheck` ✓
  - `npm run build` ✓ (main 38KB, preload 2.21KB, renderer 595KB)
  - `node scripts/run-verify-analysis.mjs` 32/32 PASS
- 새로 추가된 GOTCHAS:
  - G-901: analysis:start는 즉시 응답, 결과는 이벤트로
  - G-902: destroyed sender에 send하면 throw → safeSend 패턴
  - G-903: 단계별 누적 percent 매핑 (단조 증가 보장)
  - G-904: inflight 중복 실행 차단
  - G-905: cancel은 graceful (즉시 abort 아님)
- 의사결정:
  - **cancel v1: 단계 경계 graceful**. ffmpeg/Gemini abort handle 노출은 추후 사용자 요구 시 추가.
  - **subtitle 시간축**: M4 프롬프트가 OUTPUT timeline 강제하므로 변환 X. 단 안전장치로 totalOutputDuration 초과분 클램프.
  - **deps 주입**: 의존 모듈을 옵셔널 인자로 받는 패턴. 프로덕션 코드에서는 안 쓰임. 검증/테스트 전용.
- 다음 단계:
  - frontend-engineer: S1(드롭존+옵션) → analysis:start 호출, S2(진행 화면) → onProgress/onComplete/onError 구독
  - M9 처리 파이프라인은 동일 패턴 재사용 (process:start/progress/complete/error)
- 참고:
  - 채널 contract: `docs/02_기술아키텍처.md` 4절
  - GOTCHAS G-901~G-905
## 2026-05-06 - M6 + S6 화면 구현 (frontend)
- 상태: 완료 (analysis IPC는 architect 브랜치 머지 대기)
- 마일스톤: M5(S6) + M6(S1/S2)
- worktree: `.claude/worktrees/agent-a6341c845fe7624e0` (브랜치 `feature/m6-screens`)
- 영향 받은 파일:
  - 새로 생성:
    - `src/renderer/src/screens/S1Main.tsx` (480줄) — 드롭존 + ShortsOptions 폼 + 재진입 prefill
    - `src/renderer/src/screens/S2Analyze.tsx` (340줄) — 단계별 진행 + 에러/취소/재시도 + IPC 미가용 안내
    - `src/renderer/src/screens/S6Projects.tsx` (220줄) — 프로젝트 목록 + 빈 상태 + 삭제 + focus 새로고침
    - `src/renderer/src/screens/PlaceholderScreen.tsx` (35줄) — S3/S4/S5 자리표시
    - `src/renderer/src/components/AppShell.tsx` (60줄) — 공통 헤더 셸
    - `src/renderer/src/components/StatusBadge.tsx` (30줄) — 상태 뱃지 + 진행 중 펄스
    - `src/renderer/src/components/PillGroup.tsx` (40줄) — pill 라디오 그룹
    - `src/renderer/src/lib/time.ts` (50줄) — humanizeRelative / formatDuration / formatBytes
    - `src/renderer/src/lib/status.ts` (75줄) — STATUS_META + routeForStatus
    - `src/renderer/src/lib/analysis-ipc.ts` (60줄) — analysis 채널 로컬 타입 (architect 브랜치 머지 시 정렬 예정)
  - 수정:
    - `src/renderer/src/App.tsx` — RootRedirect (key X→온보딩 / 0개→메인 / ≥1개→목록) + 라우트 7개 등록
    - `src/renderer/src/index.css` — `@theme` 블록 (canvas/ink/accent 팔레트, mono 폰트, drop-pulse/shimmer 애니메이션, scrollbar)
    - `harness/FEATURE_LIST.md` (M5 5/5, M6 5/6, 전체 47/82)
- 작업 내용:
  - **디자인 시스템**: Tailwind v4 `@theme` 블록으로 `canvas/canvas-soft/canvas-raised/line/line-soft/ink/ink-soft/ink-faint/accent(amber)/accent-hot/accent-deep/cool/danger/success` 팔레트 정의. 기본 zinc 대신 따뜻한 호박색(`#f59e0b`) 액센트 — 일반적 "AI 그린" 회피.
  - **타이포그래피**: 한국어 본문에 `kr-body` 클래스 (line-height 1.75 + word-break: keep-all). 헤더는 tracking-tight, 코드/숫자는 mono. `JetBrains Mono`/`SF Mono` 폴백.
  - **S6**: 행 단위 리스트(카드 그리드보다 정보 밀도 높음). 썸네일은 첫 글자 그라디언트(추후 ffmpeg 썸네일로 교체 가능 자리). 빈 상태는 캔버스 점 패턴(canvas-grid) + 큰 CTA. focus 이벤트로 자동 새로고침.
  - **S1**: 좌측 드롭존(canvas-grid 점 텍스처 + drop-pulse 애니메이션) + 우측 옵션 그리드. 옵션은 PillGroup 5개 + 슬라이더(maxSegments) + 텍스트(excludeKeywords). 영상 메타데이터는 HTMLVideoElement.preload='metadata'로 추출. 재진입(`/projects/:id/main`)은 기존 옵션 prefill.
  - **S2**: 큰 % 카운터 + gradient progress bar (deep→accent→hot) + shimmer 오버레이 + 7단계 stepped list. 단계별 한국어 라벨(STAGE_LABEL). `analysis` 채널 미존재 시 안내 화면 분기. 이벤트는 `payload.projectId === id` 필터링 후 반응. 완료 시 `/projects/:id/edit`로 자동 이동.
  - **분석 IPC 가드**: `getAnalysisApi()` 헬퍼로 `window.api.analysis` 옵셔널 접근. preload에 채널 없으면 S2가 "분석 시스템이 아직 준비되지 않았습니다" 안내 화면 표시 — 머지 후 자동 활성화.
  - **라우팅**: HashRouter 유지. 루트(`/`) → settings + projects 동시 fetch → 분기. `/main`(신규) + `/projects/:id/main`(재진입) 모두 S1Main.
- 검증:
  - `npm install` ✓
  - `npm run typecheck` ✓ (에러 0)
  - `npm run build` ✓ (renderer 640.73 KB / CSS 34.65 KB — `@theme` 색상 토큰 정상 컴파일)
  - 수동 검증은 머지 후 실 환경에서 (npm run dev)
- 의존성:
  - `package.json` 변경 없음. zustand 도입 보류 — 화면 간 공유 상태 없음(컴포넌트 로컬 + props로 충분).
  - `ADDITIONAL_DEPS_REQUESTED`: 없음
- 머지 시 정렬 필요:
  - architect의 `feature/analysis-ipc` 브랜치가 `window.api.analysis`를 노출하면 자동 활성화. 타입 불일치 시 `src/renderer/src/lib/analysis-ipc.ts`를 shared로 이동하거나 import 경로 변경.
- 다음 단계:
  - architect 브랜치 머지 → 실 IPC 흐름 테스트
  - M7(S3 검토/수정 화면) — placeholder 자리에 실제 편집기 구현
  - M9(S4 처리 + S5 결과)

---

## 2026-05-06 - M8 ASS 자막 생성
- 상태: 완료
- 시작: 2026-05-06
- 종료: 2026-05-06
- 마일스톤: M8
- 영향 받은 파일:
  - 새로 생성: `src/main/services/ass.ts`
  - 새로 생성: `src/main/services/ass-styles.ts`
  - 새로 생성: `scripts/verify-ass.ts`
  - 새로 생성: `scripts/tsconfig.scripts.json`
  - 수정: `harness/FEATURE_LIST.md` (M2/M3/M4/M8 상태 업데이트)
  - 수정: `harness/GOTCHAS.md` (G-801~G-804 추가)
- 작업 내용:
  - `generateAss(subtitles, opts)` → ASS 문자열 생성 함수 구현
  - `writeAssFile(subtitles, opts, path)` → 파일 쓰기 편의 함수 구현
  - 3가지 스타일 분기: simple/highlight/karaoke
  - 강조 단어 처리: `\c&H00FFFF&` 인라인 색상 오버라이드 (노란색)
  - 위치별 스타일: top(alignment=8,marginV=80), center(5,0), bottom(2,120)
  - 한글 폰트 자동 선택: macOS=Apple SD Gothic Neo, Windows=Malgun Gothic, Linux=Noto Sans CJK KR
  - 카라오케 폴백: Gemini가 단어별 타이밍 미제공 시 전체 라인 단일 \k
  - ASS 특수문자 이스케이프: {}, \n → \N
  - verify-ass.ts: 38개 단위 테스트 전체 통과
  - e2e 번인 테스트: 1080x1920 검정 영상에 ASS 적용 → 39.1KB 출력 정상
- 검증:
  - npm run typecheck 통과 (에러 0)
  - npm run build 통과
  - scripts/verify-ass.ts 38/38 PASS
  - e2e: /tmp/black_subtitled.mp4 생성 (39.1 KB)
- 새로 추가된 GOTCHAS:
  - G-801: ASS 색상 형식 BGR (반전 주의)
  - G-802: ASS 시간 형식 센티초 (밀리초 아님)
  - G-803: 한글 폰트 못 찾음 (fontsdir 해결책 추가)
  - G-804: highlight 스타일 공백 토큰 처리
- 의사결정:
  - highlight 강조: 별도 라인 분리 대신 인라인 \c 방식 선택 (타이밍 관리 단순)
  - 카라오케: Gemini 단어 타이밍 없으므로 전체 \k 폴백. buildKaraokeText() 미래 확장용 export
  - 폰트 번들: M8에서는 시스템 폰트 사용. 번들링은 M11 예정.
- 다음 단계:
  - M9 파이프라인 통합 (ass.ts의 generateAss/writeAssFile 호출)

## 예시 항목 (이 위로 새 작업 추가)

## 2026-05-06 - M2 API 키 + 설정 시스템 구현
- 상태: 완료
- 마일스톤: M2
- worktree: `.claude/worktrees/m2-settings` (브랜치 `feature/m2-settings`)
- 영향 받은 파일:
  - 새로 생성:
    - `src/shared/settings.ts` (IPCMap, ApiKeyStatus, SettingsSnapshot, SettingsApi 등)
    - `src/main/services/settings.ts` (electron-store dynamic import + safeStorage)
    - `src/main/ipc/settings.ts` (IPC 핸들러 + 타입 안전 등록 헬퍼)
    - `src/renderer/src/screens/S0Onboarding.tsx`
    - `src/renderer/src/screens/S7Settings.tsx`
  - 수정:
    - `src/main/index.ts` (registerSettingsHandlers 호출 추가)
    - `src/preload/index.ts` (typed invoke + settings 브릿지 추가)
    - `src/renderer/src/App.tsx` (HashRouter + bootstrap snapshot 분기)
    - `harness/FEATURE_LIST.md`
- 작업 내용:
  - **G-401 IPCMap 도입 결정**: 채널 6개 추가되는 시점이라 도입 시점 적절. `IPCMap` 인터페이스를 shared/settings.ts에 두고 메인 등록 헬퍼(`registerHandler<K>`)와 프리로드 invoke 헬퍼(`invoke<K>`)가 모두 같은 매핑 사용 → 채널명/인자/반환 타입 컴파일 타임 검증.
  - **electron-store v10 ESM**: 메인 번들이 CJS라 동적 import로 우회 (G-005 연관, package.json 그대로). storePromise 모듈 스코프 캐시.
  - **safeStorage (G-007)**: `app.whenReady` 이후에만 핸들러 등록, 매 호출마다 `isEncryptionAvailable()` 검증 → false면 평문 fallback 없이 한국어 에러 throw.
  - **API 키 보안**: 평문 키는 절대 렌더러로 안 보냄. `getSnapshot`은 `ApiKeyStatus { hasKey, maskedPreview }`만 반환. 메인 내부 사용용 `getApiKeyPlain()`은 export하되 IPC 노출 X.
  - **키 검증**: `@google/genai` `ai.files.list({ pageSize: 1 })` — 첫 페이지 fetch 시점에 401/403 throw됨. 토큰 비용 0.
  - **dialog**: `BrowserWindow.fromWebContents(event.sender)`로 modal 부모 윈도우 추적 (G-009 후보).
  - **라우팅**: HashRouter (electron file:// 호환). `/` 진입 시 bootstrap → 키 없으면 `/onboarding` 리디렉트, 있으면 메인 셸. `/settings`는 키 변경/삭제 + 폴더 변경.
- 검증:
  - `npm install` ✓
  - `npm run typecheck` ✓ (Gemini SDK API 시그니처 2회 수정 — `ai.models.get` 미존재, Pager `.next` 미존재 → `ai.files.list`로 수렴)
  - `npm run build` ✓ (main 6.85KB, preload 0.65KB, renderer 594KB)
  - 실제 IPC/UI 동작은 사용자 수동 검증 (`npm run dev`)
- 발견한 이슈:
  - `@google/genai` 0.7.x에 `ai.models.get()` 메서드 없음 → `ai.files.list()` 패턴 채택
  - electron-store v10 ESM-only 확인됨 (`import('electron-store')` 동적 임포트로 처리)
  - 새 GOTCHAS 후보:
    - **G-008**: electron-store v10 ESM-only — CJS 메인 프로세스에서 dynamic import 필요
    - **G-009**: `dialog.showOpenDialog`는 `BrowserWindow.fromWebContents(event.sender)`로 부모 지정해야 modal로 뜸
- 사용자 수동 검증 절차:
  - `cd .claude/worktrees/m2-settings && npm run dev`
  - 첫 실행 → S0 온보딩 화면 자동 표시
  - 잘못된 키 입력 → "API 키 검증 실패" 에러 표시 (UI 잔존)
  - 올바른 키 + 폴더 선택 → 검증/저장 → 메인 이동
  - 메인 → 설정 → 키 변경/삭제 가능 확인
  - 앱 재시작 시 자동으로 메인 표시 (저장된 키 자동 로드)
- 다음 단계:
  - M5(프로젝트 시스템): outputDir 활용해 프로젝트 폴더 구조 생성
  - M6(메인 화면): 영상 드롭존, ShortsOptions 입력
  - getApiKeyPlain은 향후 메인 프로세스의 Gemini 분석 호출(M6)·처리(M9)에서 사용
## 2026-05-06 - M3 ffmpeg 모듈 구현
- 상태: 완료
- 마일스톤: M3
- worktree: `.claude/worktrees/m3-ffmpeg` (브랜치 `feature/m3-ffmpeg`)
- 영향 받은 파일:
  - 새로 생성:
    - `src/main/services/ffmpeg.ts` (5개 함수 + 진행률 정규화 + 한국어 에러 매핑)
    - `src/shared/ffmpeg.ts` (`FfmpegProgress`, `ProgressCallback`, `FfmpegOptions`, `CutOptions`)
    - `scripts/verify-ffmpeg.ts` (lavfi 더미 영상 자동 생성 + 5개 함수 호출 검증)
  - 수정:
    - `electron-builder.yml` (G-006: `asarUnpack`에 `**/node_modules/ffmpeg-static/**` 추가)
    - `tsconfig.node.json` (`scripts/**/*` 포함)
    - `harness/FEATURE_LIST.md`
- 작업 내용:
  - 5개 ffmpeg 함수 구현. 옵션 객체 패턴 통일(`FfmpegOptions`, `CutOptions`)로 시그니처 일관성 확보.
  - ffmpeg-static 경로: `replace('app.asar', 'app.asar.unpacked')`로 dev/prod 둘 다 안전 처리.
  - cutSegment: 기본 `-ss before -i` + `-c copy`(키프레임), `precise: true` 시 `-ss after -i` + libx264 재인코딩(G-301).
  - concatClips: tmpdir에 list 파일 작성 → concat demuxer → finally에서 정리.
  - convertToVertical: `crop=min(iw, ih*9/16):min(ih, iw*16/9)` → `scale=1080:1920` (가로/세로 입력 모두 대응).
  - burnSubtitles: ASS 필터 경로 이스케이프(`\` `:` `'` `,`).
  - 한국어 에러 매핑: ENOENT/ENOSPC/Invalid data/Permission denied 4종.
- 검증:
  - `npm install` (553 packages)
  - `npm run typecheck` ✓
  - `npm run build` ✓
  - `npx tsx scripts/verify-ffmpeg.ts` ✓ — 5/5 함수 통과 (lavfi 더미 1920×1080×30fps × 10s)
- 발견한 이슈:
  - `npx tsx`가 셸 hook(rtk)에 가로채여 `npm tsx`로 라우팅 — `rtk proxy`로 우회. 코드 영향 없음.
- 사용자 수동 검증:
  - 실제 영상: `cd .claude/worktrees/m3-ffmpeg && npx tsx scripts/verify-ffmpeg.ts /path/to/video.mp4`
  - 더미만: `cd .claude/worktrees/m3-ffmpeg && npx tsx scripts/verify-ffmpeg.ts`
- 다음 단계:
  - M9에서 IPC로 노출 + 진행률 IPC 이벤트 연결
  - 한글 자막은 ASS 폰트 명시 필요(G-302) — M8에서 폰트 번들링
  - concat demuxer는 동일 코덱·해상도 가정(G-303) — 다른 소스 합치기 시 재인코딩 분기 추가

## 2026-05-06 - M4 Gemini 분석 모듈 구현
- 상태: 완료
- 마일스톤: M4
- worktree: `.claude/worktrees/m4-gemini` (브랜치 `feature/m4-gemini`)
- 영향 받은 파일:
  - 새로 생성:
    - `src/shared/analysis.ts` (zod 스키마 + 추론 타입 + ShortsOptions)
    - `src/main/services/gemini.ts` (analyzeVideo + responseSchema 조립)
    - `src/main/utils/time.ts` (시간 함수 5종 + fixKoreanSpacing)
    - `src/main/prompts/builder.ts` (3단 레이어 조립)
    - `src/main/prompts/md-modules.d.ts` (`*.md?raw` 타입 선언)
    - `src/main/prompts/core/universal.md`
    - `src/main/prompts/output/format.md`
    - `src/main/prompts/brand/{identity,tone,hook,structure,visual,examples}.md` (placeholder)
    - `src/main/prompts/brand/tone-{funny,serious,emotional,informative}.md` (placeholder)
    - `scripts/verify-gemini.ts`
  - 수정:
    - `tsconfig.node.json` (`scripts/**/*` 포함)
    - `harness/FEATURE_LIST.md`
- 작업 내용:
  - **분리된 책임**: `gemini.ts`는 prompt를 string 인자로 받음 → builder가 `?raw`로 묶이는 것과 무관하게 verify 스크립트가 단독 실행 가능.
  - **시간축 함수 (G-601)**: `originalToOutputTime`/`outputToOriginalTime` 양방향 + `totalOutputDuration`. 어떤 segment에도 안 들어가거나 출력 길이 초과 시 throw.
  - **zod preprocess (G-204)**: `start`, `end` 필드는 string→number 자동 변환.
  - **응답 후처리**: `stripMarkdownFence` (G-202) + `fixKoreanSpacing` (G-203). 파싱 전 적용.
  - **재시도**: 첫 검증 실패 시 동일 프롬프트로 1회 재시도. 두 번 다 실패하면 양쪽 에러 메시지 함께 throw.
  - **임시 파일 정리**: `try/finally`로 `ai.files.delete` 보장. 정리 실패는 무시 (Gemini 측 48시간 자동 만료).
  - **폴링**: 2초 간격 × 300회 = 10분 한계 (G-201). PROCESSING/ACTIVE/FAILED 분기.
  - **프롬프트 조립**: Vite `?raw` import로 .md 파일을 번들 시점에 string 임베딩. 사용자가 `prompt-iterator` 에이전트로 `brand/*.md` 채우면 다음 빌드부터 반영.
- 검증:
  - `npm install` ✓
  - `npm run typecheck` ✓
  - `npm run build` ✓
  - 실제 Gemini 호출은 키 필요 → 사용자 수동 검증 단계로 분리
- 발견한 이슈:
  - `@google/genai`의 `responseSchema`는 string literal `'object'`를 거부함. SDK가 export한 `Type` enum (`Type.OBJECT` 등) 사용 필요. shared/analysis.ts에서 schema 객체 빼고 services로 이동.
  - tsx에서 `?raw` import 미지원 → builder와 gemini service 분리, verify 스크립트는 builder 미경유 (자체 인라인 미니멀 프롬프트).
- 사용자 수동 검증:
  - `cd .claude/worktrees/m4-gemini`
  - `GEMINI_API_KEY=AIza... npx tsx scripts/verify-gemini.ts /path/to/video.mp4`
  - 진행 로그(uploading/processing/analyzing/validating) → 결과 JSON + zod 통과 확인
- 다음 단계:
  - 사용자가 `docs/07_브랜드가이드_템플릿.md` 채운 뒤 `src/main/prompts/brand/*.md` 반영 (prompt-iterator 활용)
  - M6에서 IPC 채널로 노출 + 진행 이벤트를 렌더러로 스트림
  - M5(프로젝트 시스템)에서 분석 결과를 analysis.json으로 저장

## 2026-05-06 - M5 프로젝트 시스템 (백엔드)
- 상태: 완료
- 시작: 2026-05-06
- 종료: 2026-05-06
- 마일스톤: M5 (백엔드만 — S6 UI는 Phase 4 frontend-engineer 담당)
- 영향 받은 파일:
  - 새로 생성:
    - `src/shared/projects.ts` — ProjectsIPCMap (G-401), ProjectsApi 타입
    - `src/main/services/projects.ts` — CRUD + history 스냅샷, 원자적 JSON 쓰기
    - `src/main/ipc/projects.ts` — registerHandler 헬퍼 + 9개 채널 등록
    - `scripts/verify-projects.ts` — 검증 스크립트 (30+ assertions)
    - `scripts/run-verify.mjs` — tsc 컴파일 + alias 치환 + 실행 러너
    - `scripts/tsconfig.verify.json`
  - 수정:
    - `src/shared/types.ts` — Project/AnalysisResult/EditDecision/HistorySnapshot zod 스키마 + 타입 추론
    - `src/main/index.ts` — registerProjectsHandlers 호출
    - `src/preload/index.ts` — typed invokeProjects 헬퍼 + projects 브릿지
    - `docs/02_기술아키텍처.md` — 프로젝트 IPC 채널 목록을 'projects:*' 네임스페이스로 확정
    - `harness/GOTCHAS.md` — G-701~G-705 추가
    - `harness/FEATURE_LIST.md` — M2/M3/M4 🟢 갱신 (병합 반영), M5 백엔드 4/5 🟡
- 작업 내용:
  - 프로젝트 폴더 구조: `<userData>/projects/<uuid>/{project.json,analysis.json,edit.json,history/,temp/}` 자동 생성
  - 원자적 JSON 쓰기(`writeJsonAtomic`): tmp 파일 → rename으로 부분 쓰기 방지 (G-701)
  - history 스냅샷: `saveEdit`에서 직렬화 비교로 변경 시에만 생성 (G-704). 파일명은 `:`/`.` → `-` 치환 (G-705 cross-platform)
  - 보안: id/스냅샷 파일명에 `..`/`/`/`\` 검증 (G-705)
  - IPCMap 패턴(G-401): M2 settings.ts와 동일한 registerHandler<K> 헬퍼로 채널별 args/result 타입 추론
  - 검증 스크립트: 30+ assert 케이스 통과 (createProject, listProjects 정렬, saveAnalysis 중복 거부, saveEdit 변경/무변경 분기, getHistory 정렬, restoreFromHistory, deleteProject 등)
- 발견한 이슈:
  - tsc paths(@shared/*)는 런타임에 해결 안 됨 → 검증 러너에서 emit 후 alias 치환 (외부 dep 없이)
  - ESM에서 electron 모듈은 lazy require로 우회 (검증 스크립트가 Electron 외부 실행 가능하도록)
  - SHORTS_PROJECTS_ROOT 환경변수로 projectsRoot 오버라이드 (테스트용; 프로덕션 영향 없음)
- 검증:
  - `npm run typecheck` ✓
  - `npm run build` ✓
  - `node scripts/run-verify.mjs` 30+ assertions 전부 ✓
- 다음 단계:
  - Phase 4: S6 프로젝트 목록 UI (frontend-engineer)
  - M6/M7: edit.json 자동 저장(debounce 1초) 시 saveEdit 호출
  - M9: 처리 완료 시 updateProjectStatus({status:'completed', outputPath})
- 참고:
  - IPC 채널: `docs/02_기술아키텍처.md` 4절
  - 데이터 스키마: `docs/03_데이터스키마.md`
  - GOTCHAS G-701~G-705

## 2026-05-06 - 세션 핸드오버 노트 (worktree 재접속용)
- 상태: M1 완료, M2/M3/M4 시작 직전
- 마일스톤: Phase 2 진입
- git 상태:
  - main 브랜치, 2개 커밋
    - `bd69d7d` M1 완료
    - `10c3e1e` chore: gitignore tsbuildinfo
  - 작업 디렉터리 깨끗
- 다음 액션 (재접속 후):
  1. 새 세션은 git 감지된 상태 → `isolation: worktree` 사용 가능
  2. `package.json`에 M2/M3/M4용 deps 이미 설치 완료:
     - dependencies: @google/genai, electron-store, ffmpeg-static, fluent-ffmpeg, react-router-dom, zod
     - devDependencies: @types/fluent-ffmpeg
  3. 3개 에이전트 worktree + 백그라운드 동시 발사:
     - **electron-architect** → M2 (API 키 + 설정 + S0/S7 화면)
     - **video-engineer** → M3 (ffmpeg 5개 함수 + 진행률 + 검증)
     - **gemini-engineer** → M4 (Gemini 분석 모듈 + zod + 시간축)
  4. 각 에이전트 완료 통지 받으면 브랜치 머지 + 통합 검증
  5. M2/M3/M4 끝나면 Phase 3 (M5/M8 병렬)
- 에이전트 프롬프트 핵심:
  - 각자 worktree에서 npm install 먼저
  - package.json 절대 수정 금지 (deps 부족 시 ADDITIONAL_DEPS_REQUESTED로 보고만)
  - 파일 소유권 분리 (각 에이전트 영역 위반 금지)
  - 끝나면 본인 브랜치에 commit + 결과 보고
- Phase 1 검증 결과:
  - npm run typecheck ✓
  - npm run build ✓
  - npm run dev (Electron 창 + ping 동작) ✓ (사용자 직접 확인)
  - npm run package:mac (DMG arm64+x64) ✓
- 미해결 / 보류:
  - macOS code signing 미적용 (본인용이라 OK, 추후 필요 시 ADR 추가)
  - zustand 설치 보류 (M5/M6에서 도입 예정)
  - IPCMap 패턴(G-401) 도입 보류 (M2 시작 시 결정)



## 2026-05-06 - M1 프로젝트 셋업
- 상태: 완료
- 시작: 2026-05-06
- 종료: 2026-05-06
- 마일스톤: M1
- 영향 받는 파일:
  - 새로 생성:
    - `package.json`, `package-lock.json`
    - `electron.vite.config.ts`
    - `tsconfig.json`, `tsconfig.node.json`, `tsconfig.web.json`
    - `electron-builder.yml`
    - `.gitignore`
    - `src/main/index.ts`
    - `src/preload/index.ts`
    - `src/renderer/index.html`
    - `src/renderer/src/main.tsx`, `App.tsx`, `index.css`
    - `src/shared/types.ts`
  - 수정:
    - `docs/06_의사결정로그.md` (ADR #008)
    - `docs/02_기술아키텍처.md` (Next.js → Vite/React)
    - `harness/GOTCHAS.md` (G-101/G-102 폐기)
    - `harness/FEATURE_LIST.md` (Next.js → Vite/React 항목명, 상태)
- 계획:
  1. ADR #008 추가 (완료)
  2. 문서 정리 (02_아키텍처, GOTCHAS, FEATURE_LIST)
  3. 루트 설정 파일 생성 (package.json, tsconfig*, electron.vite.config.ts, electron-builder.yml, .gitignore)
  4. 메인/프리로드/렌더러 소스 작성 + IPC ping 채널
  5. `npm install`
  6. `npm run dev` 동작 확인 (수동)
  7. `npm run build` 검증
  8. code-reviewer 에이전트 검토
  9. TASK_LOG / FEATURE_LIST 마무리
- 검증:
  - 메인↔렌더러 ping/pong 동작
  - TypeScript 컴파일 에러 0
  - electron-builder가 dmg 생성 (검증만, 배포 X)
- 예상 위험:
  - Tailwind v4 + electron-vite 조합이 처음 → 안 되면 v3로 폴백
  - electron-builder 첫 빌드 시 Electron 바이너리 다운로드 시간
- 결과:
  - `npm run typecheck` 통과
  - `npm run build` 통과 (out/ 1.42KB main + 0.19KB preload + ~542KB renderer 번들)
  - `npm run dev` Electron 창 정상 실행 (PID 41018 + 4 helper)
  - `npm run package:mac` 통과 (arm64 95MB + x64 100MB DMG)
  - 의존성 492 패키지 설치
- 발견한 이슈:
  - React 19에서 `JSX.Element` 글로벌 namespace 없음 → 반환 타입 명시 제거
  - electron-vite은 dev에서 `process.env.ELECTRON_RENDERER_URL` 자동 주입 (G-004 갱신)
- code-reviewer 검토 (a7cfacd843e1187cd):
  - Critical: 0개
  - Important: 1건 (IPC 채널 문서화) → 수정 완료
  - Suggestions: 7건 중 4건 적용 (sandbox 주석, ping try-catch, whenReady catch, IPC 문서)
  - 보류 사항(M2 시작 시 처리):
    - Suggestion #3: `/main/ipc/` 폴더 분리 (현재 핸들러 1개라 의미 적음)
    - Suggestion #5: `IPCMap` 패턴(G-401) — M2에서 settings 채널 늘어날 때 도입
- 새로 추가된 GOTCHAS:
  - G-004 갱신 (electron-vite의 ELECTRON_RENDERER_URL 패턴)
  - G-005: dependencies vs devDependencies 위치 함정
  - G-006: asarUnpack ffmpeg 등록 잊음
  - G-007: safeStorage `whenReady` 이후 호출 + isEncryptionAvailable 체크
- 다음 단계:
  - M2 시작 전 IPCMap 패턴 도입 결정
  - M1 끝났으니 M2/M3/M4 병렬 에이전트 발사 (electron-architect / video-engineer / gemini-engineer)
- 참고:
  - ADR #008 (Next.js → Vite/React)
  - electron-vite docs: https://electron-vite.org



## 2026-05-06 17:00 - 프로젝트 기획 문서 작성
- 상태: 완료
- 시작: 2026-05-06 14:00
- 종료: 2026-05-06 17:00
- 마일스톤: 사전 준비
- 영향 받은 파일:
  - 새로 생성: `docs/00_README.md` ~ `docs/08_프롬프트템플릿.md`
  - 새로 생성: `harness/CLAUDE.md`, `harness/WORKFLOW.md` 등
- 작업 내용:
  - 9개 기획 문서 작성 완료. 검토/수정 단계 분리, 브랜드 가이드 접근, 프로젝트 폴더 구조 등 핵심 결정 반영.
  - 하네스 엔지니어링 파일 7개 작성. CLAUDE.md를 진입 문서로, 워크플로우/표준/완료기준/체크리스트 분리.
- 발견한 이슈:
  - 브랜드 가이드 템플릿(07)은 사용자가 직접 채워야 함. 사용자 채널 톤이 핵심 자산이므로 시간 투자 필요.
- 다음 단계:
  - 사용자가 07_브랜드가이드_템플릿 채우기
  - M1 시작 (프로젝트 보일러플레이트)
- 참고:
  - Anthropic harness engineering: https://addyosmani.com/blog/agent-harness-engineering/

---

## 컨텍스트 핸드오버 노트

세션 종료 시 다음 세션을 위해 짧게 요약:

### 현재 위치
- 마일스톤: M1 프로젝트 셋업 완료 (2026-05-06)
- 다음 작업: M2/M3/M4 병렬 시작 (electron-architect / video-engineer / gemini-engineer)
- 사용자 다음 액션: 브랜드 가이드 작성 (07_브랜드가이드_템플릿.md)

### 알고 있어야 할 핵심 결정
- Electron + Next.js 채택 (#001)
- Gemini 2.5 Flash (#002)
- 분석/처리 단계 분리 (#003)
- 영상 압축 후 분석 (#004)
- 브랜드 가이드 접근 (#005)

### 주의사항
- 사용자는 한국어 / 존댓말 사용
- Electron은 처음 → 친절히 설명
- 본인 혼자 쓸 도구 → 과도한 추상화 금지

---

## 진행률 요약 (FEATURE_LIST.md에서 자동 갱신할 항목)

- 전체 마일스톤: 1 / 11
- 사전 준비: 완료 ✓
- M1 프로젝트 셋업: 완료 ✓
- M2 API 키 / M3 ffmpeg / M4 Gemini: 다음 (병렬 가능)

---

## 2026-05-07 13:30~ - M7 Wave 1 후속 + 분석 파이프라인 강화
- 상태: 완료
- 마일스톤: M7 (편집기 폴리싱) + M4 (Gemini 응답 강화)
- 영향 받은 파일:
  - 신규: `src/renderer/src/store/preferences.ts` (zustand persist 글로벌 폰트 디폴트)
  - main: `index.ts`, `services/gemini.ts`, `services/projects.ts`, `services/analysis-pipeline.ts`, `ipc/projects.ts`
  - shared: `analysis.ts`, `types.ts`, `projects.ts`
  - renderer: `screens/{S1Main,S3Editor,S6Projects}.tsx`, `components/editor/{VideoPreview,SubtitleCard,EditorChrome}.tsx`, `store/editor.ts`
  - 스크립트: `scripts/verify-{analysis,projects}.ts`
  - preload: `index.ts`
- 작업 내용:
  - **app-media:// 커스텀 프로토콜**: dev 서버 origin에서 `<video src="file://">` Chromium 차단 회피. Range 요청까지 지원하는 streaming 핸들러로 시킹/버퍼링 안정화. (이전엔 net.fetch만 → 시킹 시 재생 죽음)
  - **자막 미리보기 오버레이**: cqw 단위 + 컨테이너 쿼리. 드래그로 위치 조정(x/y px), 폰트/줄간격/좌표 인라인 px 입력. 강조 단어 노란색, "/" 줄바꿈.
  - **자막 글로벌 폰트 디폴트**: `usePreferencesStore.defaultSubtitleFontSize` (localStorage persist). 편집기 헤더에서 px 입력. 자막 개별 fontSize override 가능.
  - **Subtitle 스키마 확장**: `fontSize/x/y/lineGap` optional 필드 — edit.json에 자동 저장.
  - **playRange 안정화**: rAF + setTimeout 백업 이중 안전장치. seek 비동기 문제 해결.
  - **자막 활성 판별 boundary 모호성 해결**: `outT < end` exclusive 처리. addSubtitle도 인접 자막과 0.1초 gap 자동 확보.
  - **transcript/translation top-level 필드 (required)**: AnalysisResultSchema/Gemini responseSchema 모두 강제. 영상 음성을 한국어로 번역한 전체 텍스트 반환. S3Editor에 TranscriptPanel 노출.
  - **Gemini 토큰 사용량 추적**: `analysis.usage.json`에 prompt/output/cached/total 토큰 + 모델명 저장. ProjectBundle.usage로 노출, S3 헤더에 UsageBadge 표시.
  - **fixKoreanSpacing 비활성화**: 한글 단어 사이 공백을 모조리 제거하던 정규식 버그. raw.txt는 무사했지만 analysis.json이 깨져있던 원인.
  - **segments cap 50으로 상향**: 옛 max(10) 때문에 zod 검증 실패로 분석 결과 통째로 거부되던 문제.
  - **프로젝트 이름 인라인 변경**: `projects:rename` IPC + `EditableProjectName` 컴포넌트. S3 헤더에서 클릭→편집.
  - **S6Projects 옵션 표시 제거**: "30초 / 재미" 같은 placeholder 옵션 노출 제거 (옵션은 이제 AI가 지침으로 결정).
  - **S1Main 긴 파일명/경로 ellipsis**: min-w-0 + 가운데 ellipsize 헬퍼.
- 발견한 이슈:
  - preload는 거의 항상 dev 서버 수동 재시작이 필요. main은 electron-vite가 자동 reload 잘 함.
  - structured output(responseSchema + responseMimeType:application/json) 덕에 응답 파싱은 거의 1:1. zod는 이중 안전망.
- 다음 단계:
  - M9 처리 파이프라인 통합 (cut→concat→9:16→burn subs + S4/S5 화면)


---

## 2026-05-07 14:30~ - M9 처리 파이프라인 통합
- 상태: 완료 (수동 테스트 대기)
- 마일스톤: M9
- 영향 받은 파일:
  - 신규: `src/shared/process-ipc.ts`, `src/main/ipc/process.ts`, `src/main/services/process-pipeline.ts`
  - 신규: `src/renderer/src/lib/process-ipc.ts`, `src/renderer/src/screens/S4Process.tsx`, `src/renderer/src/screens/S5Result.tsx`
  - 수정: `src/main/index.ts` (registerProcessHandlers 추가), `src/preload/index.ts` (process API 노출), `src/renderer/src/App.tsx` (라우팅 교체), `docs/02_기술아키텍처.md`
- 작업 내용 (3개 에이전트 병렬):
  - **electron-architect**: process-ipc.ts 타입 + STAGE_RANGE, ipc/process.ts 핸들러(zod 검증, lazy require로 pipeline 모듈 가용성 확보), preload `window.api.process` 노출.
  - **video-engineer**: process-pipeline.ts (`runProcess` / `cancelProcess`). cutSegment(precise) → concatClips (단일 clip은 스킵) → convertToVertical → ASS write + burnSubtitles → 출력 폴더로 이동. 단계별 ffmpeg progress를 STAGE_RANGE 안으로 매핑. ProcessCancelledError로 취소 분리. 임시 파일 finally 정리.
  - **frontend-engineer**: S4Process(7단계 체크리스트 + 진행바 + 취소 + 완료 자동 이동), S5Result(outputPath 표시 + 폴더 열기/편집기/메인 버튼).
- 발견한 이슈/결정:
  - shell.openPath용 IPC가 없어 "처리된 영상 직접 열기" 버튼 보류, "출력 폴더 열기"로 폴백 (기존 projects.openFolder 활용).
  - process-pipeline.ts를 lazy require로 import — typecheck/빌드 안전성을 위해.
  - 단일 clip 케이스는 concat 스킵 (불필요한 재인코딩 회피).
  - cutSegment는 precise 모드 고정 — 자막 타이밍 정확성 위해 keyframe imprecision 허용 X (G-301).
- 다음 단계:
  - 수동 테스트: 영상 1개 끝까지 (분석 → 편집 → 처리 → 결과 영상 확인)
  - M10 프리셋 + UX 다듬기 또는 사용자가 발견한 이슈 우선

