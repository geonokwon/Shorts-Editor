# FEATURE_LIST.md

> 전체 기능 목록과 상태. **컨텍스트 한계 우회용**: AI가 큰 그림을 잊지 않게.
> 작업 시작/완료 시마다 상태 업데이트.

## 상태 표기
- `🔴 todo` — 시작 안 함
- `🟡 in_progress` — 작업 중
- `🟢 done` — 완료
- `⚫ blocked` — 막힘
- `⚪ skipped` — 건너뜀

---

## M1: 프로젝트 셋업

- 🟢 electron-vite 셋업 (#008로 Next.js → Vite/React 전환)
- 🟢 Vite + React 렌더러 통합
- 🟢 TypeScript 설정 (메인/렌더러 분리)
- 🟢 Tailwind CSS v4 적용
- 🟢 preload + contextBridge 패턴
- 🟢 메인↔렌더러 IPC ping 테스트
- 🟢 electron-builder 빌드 검증 (arm64 + x64 DMG)

**완료 조건**: `npm run dev`로 빈 창 뜨고 IPC 동작 ✓

---

## M2: API 키 + 설정 시스템

- 🟢 electron-store 통합 (v10 ESM-only, dynamic import)
- 🟢 safeStorage로 API 키 암호화 (G-007 준수)
- 🟢 S0 온보딩 화면 (검증 → 저장 → 메인 이동)
- 🟢 S7 설정 화면 (키 변경/삭제 + 출력 폴더 변경)
- 🟢 Gemini SDK 설치 + 키 검증 호출 (`ai.files.list` 사용, 토큰 비용 0)
- 🟢 출력 폴더 선택 (`dialog.showOpenDialog` modal)
- 🟢 G-401 IPCMap 패턴 도입 (메인↔프리로드 타입 일관)
- 🟢 react-router-dom HashRouter 라우팅 (`/`, `/onboarding`, `/settings`)

**완료 조건**: 첫 실행 시 키 입력, 재실행 시 자동 로드 ✓

---

## M3: ffmpeg 모듈

- 🟢 `ffmpeg-static` + `fluent-ffmpeg` 통합 (G-006 asarUnpack 적용)
- 🟢 `compressForAnalysis(input, output)` 함수
- 🟢 `cutSegment(input, start, end, output)` 함수 (fast `-c copy` + `precise` 재인코딩)
- 🟢 `concatClips(clips[], output)` 함수 (concat demuxer)
- 🟢 `convertToVertical(input, output)` 함수 (중앙 크롭 → 1080×1920)
- 🟢 `burnSubtitles(input, ass, output)` 함수
- 🟢 진행률 콜백 처리
- 🟢 단위 검증 (`scripts/verify-ffmpeg.ts` lavfi 더미 영상으로 5/5 통과)

**완료 조건**: 모든 함수가 독립적으로 동작 ✓

---

## M4: Gemini 분석 모듈

- 🟢 Gemini File API 영상 업로드
- 🟢 처리 완료 폴링 (G-201: MAX_POLLS=300, 10분 한계)
- 🟢 `responseSchema`로 JSON 강제 (`Type.OBJECT`/`Type.STRING`/...)
- 🟢 zod 스키마 검증 + G-204 string→number preprocess
- 🟢 시간축 변환 (`originalToOutputTime`/`outputToOriginalTime`/`totalOutputDuration`)
- 🟢 임시 파일 자동 정리 (`finally`에서 `ai.files.delete`)
- 🟢 검증 실패 시 1회 재시도 (마크다운 fence strip + 한글 공백 후처리)
- 🟢 프롬프트 조립 (`builder.ts`, `?raw` import로 .md 번들)

**완료 조건**: 테스트 영상 → 유효한 AnalysisResult JSON ✓ (수동 검증 스크립트 제공)

---

## M5: 프로젝트 시스템

- 🟢 프로젝트 폴더 자동 생성 (M5 백엔드)
- 🟢 project.json / analysis.json / edit.json 분리 저장 (M5 백엔드)
- 🟢 프로젝트 CRUD IPC 채널 (M5 백엔드)
- 🟢 S6 프로젝트 목록 화면 (Phase 4 frontend)
- 🟢 history 폴더 + 스냅샷 저장 (M5 백엔드)

**완료 조건**: 프로젝트 생성→목록 표시→상태별 적절 화면 이동 (UI는 Phase 4)

---

## M6: 메인 + 분석 화면

- 🟢 S1 메인 화면 (드롭존 + 옵션)
- 🟢 옵션 컴포넌트들 (PillGroup + 슬라이더)
- 🟢 S2 분석 진행 화면
- 🟢 분석 단계별 IPC 이벤트 (백엔드 + UI wired)
- 🟢 분석 완료 시 S3 자동 이동 (라우팅, S3는 placeholder)
- 🟢 분석 실패 처리 (status=failed + errorMessage + retry UI)

**완료 조건**: 영상 드롭→옵션 선택→분석 시작→완료 화면 이동

---

## M7: 검토/수정 화면 ⭐ (가장 큰 마일스톤)

### Wave 1 — 핵심 편집 (구현 완료, 2026-05-07)

#### 비디오 영역
- 🟢 VideoPreview 컴포넌트 (HTML5 video + 컨트롤 + zustand store 연동)
- 🟢 currentTime 동기화 (timeupdate → store)
- 🟢 재생/정지/탐색 컨트롤 + 구간 재생 (`playRange`)

#### 구간 편집
- 🟢 SegmentList
- 🟢 SegmentCard 기본 표시
- 🟢 시간 조정 컨트롤 (◄ ►, 0.1초 단위)
- 🟢 직접 시간 입력 (TimeInput, MM:SS.s 검증 + 자동 복구)
- 🟢 ▶ 구간 재생 (video.playRange로 자동 정지)
- 🟢 추가 / 삭제 (인라인 확인)
- 🟢 ↑↓ 순서 변경 버튼
- 🟢 AI 이유 표시 + 직접 수정

#### 자막 편집
- 🟢 SubtitleList
- 🟢 SubtitleCard 기본 표시
- 🟢 텍스트 입력 + 글자 수 카운터 (12자 권장 / 50자 hard limit)
- 🟢 강조 칩 추가/제거 (EmphasisChips, 자막 텍스트 포함 여부 시각 표시)
- 🟢 위치 선택 (top/center/bottom, PillGroup 재사용)
- 🟢 시간 조정 (출력 영상 기준 + 원본 보조 표기)
- 🟢 추가 / 삭제 / 순서 변경 (↑↓)

#### 통합
- 🟢 자동 저장 (debounce 1초, 진행 중 중복 호출 무시)
- 🟢 "원본 복원" 기능 (Modal 확인 + saveEdit으로 history 보존)
- 🟢 처리 시작 버튼 → /projects/:id/process (dirty면 즉시 저장 후 이동)
- 🟢 시간축 변환 lib (renderer-side `originalToOutputTime`/`outputToOriginalTime`)
- 🟢 zustand 편집 스토어 (mutator + 저장 phase 관리)

### Wave 2 — 다음 (미착수)
- 🔴 Timeline 미니맵 (SVG)
- 🔴 @dnd-kit 드래그앤드롭 순서 변경 (Wave 1은 ↑↓ 버튼)
- 🔴 빠른 미리보기 (ffmpeg `-c copy` 합본)
- 🔴 키보드 단축키 (Space, J/K/L, Cmd+S, Cmd+Z)

**완료 조건**: AI 결과 자유롭게 수정 가능, 미리보기로 흐름 확인 (Wave 2 통합 후)

---

## M8: ASS 자막 생성

- 🟢 AnalysisResult.subtitles → ASS 변환 함수
- 🟢 강조 단어 처리 (\c 인라인 색상 오버라이드)
- 🟢 위치별 MarginV 계산 (top:80/center:0/bottom:120)
- 🟢 자막 스타일별 분기 (karaoke/simple/highlight)
- 🟢 한글 폰트 처리 (플랫폼별 자동 선택)

**완료 조건**: ASS → ffmpeg 입혔을 때 디자인 의도대로 표시

---

## M9: 처리 파이프라인 통합

- 🟢 처리 단계별 IPC 채널 (process:start/cancel/progress/complete/error)
- 🟢 S4 처리 진행 화면 (단계 체크리스트 + 진행바 + 취소)
- 🟢 풀 파이프라인: 자르기→합치기→9:16→자막 (process-pipeline.ts)
- 🟢 S5 결과 화면 (출력 경로 표시 + 폴더 열기)
- 🟢 처리 실패 시 단계별 에러 메시지 (stage별 emitter.error)

**완료 조건**: 영상 1개를 풀 워크플로우로 처리 완료 (수동 테스트 필요)

---

## M10: 프리셋 + UX 다듬기

- 🔴 옵션 프리셋 저장/불러오기
- 🔴 프리셋 관리 화면
- 🔴 에러 메시지 개선
- 🔴 로딩 스피너, 토스트 알림
- 🔴 다크 모드
- 🔴 한국어 메시지 통일

**완료 조건**: 일상적으로 쓸 만한 도구

---

## 지침 관리 (Knowledge System) — Refactor

> 2026-05-06: 코드 박힘 brand/*.md → userData/knowledge 사용자 관리 가능 형태로 전환.
> Claude Projects의 "Project Knowledge" UX와 동일한 모델.

- 🟢 `src/shared/knowledge.ts` — KnowledgeIPCMap, KnowledgeFile, RestoreDefaultsMode, KnowledgeApi
- 🟢 `src/main/services/knowledge.ts` — fs CRUD + 시드 복사 + readAllKnowledgeAsPrompt
- 🟢 `src/main/ipc/knowledge.ts` — registerKnowledgeHandlers (8개 채널)
- 🟢 `src/main/prompts/defaults-seed.ts` — `?raw` import로 시드 메인 번들 임베드
- 🟢 `src/main/prompts/defaults/*.md` — 시드 (V6 가이드 + 유행어 자료)
- 🟢 `prompts/builder.ts` async 리팩터 — knowledge concat + 옵션 런타임 주입
- 🟢 `prompts/brand/*.md` 10개 폐기
- 🟢 main 시작 시 자동 시드 복사 (`ensureSeededOnFirstRun`, best-effort)
- 🟢 `window.api.knowledge.*` preload 노출
- 🟢 `scripts/verify-knowledge.ts` — 57 assertion (CRUD + 보안 + builder 통합)
- 🟢 보안: 파일명 화이트리스트 + 1MB 크기 제한 + 원자적 쓰기

**완료 조건**: 사용자가 GUI나 외부 에디터로 userData/knowledge/*.md 자유롭게 편집 → 다음 분석부터 즉시 반영

---

## M11: 패키징 + 배포

- 🔴 electron-builder 설정 다듬기
- 🔴 macOS 빌드
- 🔴 Windows 빌드
- 🔴 설치 파일 검증

**완료 조건**: 본인 컴퓨터에 설치해서 사용 가능

---

## 진행률 요약

| 마일스톤 | 진행 | 비고 |
|---------|------|------|
| 사전 준비 | 🟢 1/1 | 기획 문서 완료 |
| M1 셋업 | 🟢 7/7 | 완료 (electron-vite, ADR #008) |
| M2 API 키 | 🟢 8/8 | 완료 (IPCMap 패턴 + HashRouter) |
| M3 ffmpeg | 🟢 8/8 | 완료 (verify-ffmpeg.ts 5/5 통과) |
| M4 Gemini | 🟢 8/8 | 완료 (zod + 시간축 + 프롬프트 조립) |
| M5 프로젝트 | 🟢 5/5 | S6 UI 추가 완료 |
| M6 메인/분석 | 🟢 6/6 | UI + 분석 IPC 통합 완료 |
| M7 편집기 ⭐ | 🟡 19/23 | Wave 1 완료 (S3 구간/자막/자동저장/원본복원). Wave 2 남음 (미니맵, dnd, 미리보기, 단축키) |
| M8 자막 | 🟢 5/5 | 완료 (38 unit tests + e2e 번인) |
| M9 파이프라인 | 🔴 0/5 | |
| M10 UX | 🔴 0/6 | |
| M11 패키징 | 🔴 0/4 | |
| **전체** | **🟢 48/82** | **58.5%** |

## 작업 시 활용

- 작업 시작 전: 이 파일에서 다음 항목 찾기
- 작업 중: 항목 상태를 `🟡 in_progress`로
- 작업 후: `🟢 done`으로, `TASK_LOG.md`에 기록

## 컨텍스트 잃었을 때 복구 방법

1. 이 파일을 처음부터 끝까지 읽기
2. 진행률 요약에서 현재 위치 파악
3. `🟡 in_progress` 항목 찾기 (있다면 그것부터 마무리)
4. `TASK_LOG.md` 최신 항목 읽기
5. 해당 마일스톤의 docs 읽기
6. 작업 재개
