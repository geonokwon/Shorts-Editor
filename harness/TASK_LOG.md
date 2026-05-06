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

## 예시 항목 (이 위로 새 작업 추가)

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
