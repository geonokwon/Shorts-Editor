# CLAUDE.md

> 이 파일은 AI 에이전트(Cowork, Claude Code 등)가 이 프로젝트에서 작업할 때 **반드시 가장 먼저 읽는 문서**입니다.
> 사람도 이 파일만 읽으면 프로젝트 전체 그림이 잡혀야 합니다.

## 프로젝트 개요

**무엇을 만드는가**: Gemini 2.5 Flash로 영상을 분석해서 우리 채널 톤에 맞는 숏츠로 자동 편집하는 Electron 데스크탑 앱.

**핵심 차별점**: AI 분석 결과를 GUI로 검토/수정한 후 ffmpeg로 처리하는 3단계 워크플로우. 분석과 처리가 분리되어 재분석 없이 여러 번 수정/처리 가능.

**스택**: Electron + Next.js + TypeScript + React + Tailwind + Gemini SDK + ffmpeg-static

## 시작 시 작업 순서

새 세션 시작하거나 새 작업 들어올 때 **반드시 이 순서로**:

1. 이 파일(CLAUDE.md) 끝까지 읽기
2. `harness/TASK_LOG.md` 읽기 — 지금까지 뭐 했는지 파악
3. `harness/FEATURE_LIST.md` 읽기 — 전체 진행률 확인
4. 작업할 마일스톤의 docs 읽기:
   - `docs/01_PRD.md` (전체 요구사항)
   - `docs/02_기술아키텍처.md` (구조)
   - `docs/03_데이터스키마.md` (타입)
   - `docs/05_개발로드맵.md` (마일스톤 상세)
5. 관련된 기존 코드 읽기 (있으면)
6. 구현 시작

## 작업 워크플로우 (반드시 준수)

### 1) 작업 시작 전
- `TASK_LOG.md`에 새 항목 추가: 시작 시간, 목표, 영향 받는 파일
- `FEATURE_LIST.md`에서 해당 항목 상태를 `in_progress`로 변경
- 불명확한 요구사항 있으면 사용자에게 질문 (가정으로 진행 X)

### 2) 작업 중
- 한 번에 한 마일스톤만 작업
- 마일스톤 안의 체크박스를 하나씩 완료
- 큰 변경 전에 계획을 `TASK_LOG.md`에 적기
- 새로운 의사결정 발생 시 `docs/06_의사결정로그.md`에 즉시 추가

### 3) 작업 완료 시
- `harness/EVAL_CHECKLIST.md`로 자가 점검 (생략 금지)
- `harness/DEFINITION_OF_DONE.md` 기준 충족 확인
- `TASK_LOG.md`에 완료 시간, 변경된 파일, 다음 단계 기록
- `FEATURE_LIST.md` 상태 업데이트
- 사용자에게 완료 보고 + 다음 작업 제안

## 절대 규칙 (Hard Rules)

### 코드 관련
- TypeScript strict 모드 유지
- `any` 타입 절대 사용 X (정말 필요하면 `unknown` 후 type guard)
- 메인 프로세스에서만 fs / Node API 사용. 렌더러는 IPC로만.
- API 키 관련 코드 변경 시 `safeStorage` 외 다른 방법 사용 X

### 문서 관련
- `docs/`의 문서를 임의로 변경 X. 변경 필요 시 사용자 승인 후 변경
- `harness/`의 문서는 작업 진행 중 자유롭게 업데이트 가능
- 작업 시작/종료 시 `TASK_LOG.md` 업데이트는 **필수**

### 의사결정 관련
- 아키텍처 변경 (스택 추가, IPC 채널 추가 등)은 사용자 승인 필요
- 의존성 추가 시 사용자에게 알리고 승인 받기
- 기존 결정 (`docs/06_의사결정로그.md`)을 뒤집을 때는 의사결정 로그에 사유 추가

## 핵심 파일 위치

| 목적 | 파일 |
|------|------|
| 진입 문서 | `harness/CLAUDE.md` (이 파일) |
| 진행 로그 | `harness/TASK_LOG.md` |
| 기능 목록 | `harness/FEATURE_LIST.md` |
| 작업 전 워크플로우 | `harness/WORKFLOW.md` |
| 코딩 표준 | `harness/CODING_STANDARDS.md` |
| 완료 기준 | `harness/DEFINITION_OF_DONE.md` |
| 자가 점검 | `harness/EVAL_CHECKLIST.md` |
| 함정 모음 | `harness/GOTCHAS.md` |
| 제품 요구사항 | `docs/01_PRD.md` |
| 기술 구조 | `docs/02_기술아키텍처.md` |
| 데이터 스키마 | `docs/03_데이터스키마.md` |
| 개발 로드맵 | `docs/05_개발로드맵.md` |
| 의사결정 로그 | `docs/06_의사결정로그.md` |

## 컨텍스트 절약 원칙

장시간 작업 시 컨텍스트 한계가 가장 큰 적입니다.

- **외부 메모리 우선**: 진행 상황은 항상 `TASK_LOG.md`에 기록. 다음 세션에서 바로 복구 가능해야 함.
- **읽기 최소화**: 작업 무관한 파일 미리 읽기 X. 필요할 때 읽기.
- **요약 보존**: 큰 작업 완료 시 그 결과를 `TASK_LOG.md`에 한 단락으로 요약.
- **체크포인트 커밋**: 작은 단위로 자주 git commit (있다면).

## 사용자에 대한 정보

- 한국어 사용. 존댓말로 응답
- 직접적이고 실용적인 답변 선호. 이론적 설명 길게 X
- 본인 혼자 쓸 도구. 과도한 추상화 / 일반화 X
- React + Next.js + TypeScript 능숙. Electron은 처음
- Docker, NAS 운영 경험 있음
- 본인의 채널 톤(브랜드 가이드)이 이 앱의 핵심 자산
