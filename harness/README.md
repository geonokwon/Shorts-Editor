# Harness 폴더 README

> AI 에이전트(Cowork, Claude Code 등)가 이 프로젝트에서 안정적으로 작업하도록 만드는 **하네스(harness)** 파일들.

## 파일 구성

| 파일 | 누가 / 언제 읽나 | 누가 업데이트하나 |
|------|------------------|-------------------|
| `CLAUDE.md` | AI가 매 세션 시작 시 | 큰 변화 있을 때 사람 |
| `WORKFLOW.md` | AI가 작업 시작 시 | 워크플로우 개선 시 사람 |
| `CODING_STANDARDS.md` | AI가 코드 작성 시 | 컨벤션 변경 시 사람 |
| `DEFINITION_OF_DONE.md` | AI가 작업 완료 직전 | 새 기준 추가 시 사람 |
| `EVAL_CHECKLIST.md` | AI가 작업 완료 직전 | 새 항목 발견 시 사람 또는 AI |
| `TASK_LOG.md` | AI가 작업 시작/끝/세션 시작 시 | **AI가 매 작업마다** |
| `FEATURE_LIST.md` | AI가 큰 그림 확인 시 | **AI가 작업 후마다** |
| `GOTCHAS.md` | AI가 함정 만났을 때 / 막힐 때 | **AI가 새 함정 발견 시** |

## 핵심 컨셉: 4가지 하네스 기능

이 파일들은 다음 4가지 하네스 기능을 제공합니다:

### 1. Guides (가이드)
**파일**: `CLAUDE.md`, `WORKFLOW.md`, `CODING_STANDARDS.md`

AI가 **무엇을 어떻게** 해야 하는지 사전에 알려주는 문서들. 행동 전 방향 제시.

### 2. Tools (도구)
**파일**: `docs/02_기술아키텍처.md` (참조), 실제 IPC 채널들

AI가 사용할 수 있는 액션들. 우리 프로젝트에선 코드 자체와 IPC 채널이 도구 역할.

### 3. Memory (기억)
**파일**: `TASK_LOG.md`, `FEATURE_LIST.md`, `GOTCHAS.md`

AI 세션 간 기억을 외부 파일로 영속화. 컨텍스트 한계 우회의 핵심.

### 4. Evaluation (평가)
**파일**: `DEFINITION_OF_DONE.md`, `EVAL_CHECKLIST.md`

AI가 자신의 작업이 끝났는지 자가 검증. premature completion 방지.

## Cowork에서 사용하는 법

### 1. 폴더 구조 통째로 import

Cowork에 다음 구조로 넣기:

```
my-shorts-app/
 ├─ docs/                    ← 기획 문서 (00~08)
 ├─ harness/                 ← 이 폴더
 │   ├─ CLAUDE.md
 │   ├─ WORKFLOW.md
 │   ├─ CODING_STANDARDS.md
 │   ├─ DEFINITION_OF_DONE.md
 │   ├─ EVAL_CHECKLIST.md
 │   ├─ TASK_LOG.md
 │   ├─ FEATURE_LIST.md
 │   └─ GOTCHAS.md
 └─ src/                     ← 코드 (M1부터 생성됨)
```

### 2. 첫 작업 시작 메시지

Cowork에 처음 작업 의뢰할 때 이렇게:

```
harness/CLAUDE.md를 먼저 읽고, FEATURE_LIST.md의 진행 상황을 확인한 후, 
M1 (프로젝트 셋업)부터 시작하자.
```

### 3. 매 세션 시작 시

```
이전 작업을 이어서 할게. harness/TASK_LOG.md에서 마지막 상태 확인하고 
이어서 작업해줘.
```

### 4. 작업 완료 후

```
작업 완료했으면 harness/EVAL_CHECKLIST.md로 자가 점검하고 
TASK_LOG.md, FEATURE_LIST.md 업데이트해줘.
```

## 하네스의 진화

이 파일들은 고정된 게 아닙니다. 프로젝트 진행하며 계속 개선해야 함.

### 이런 신호가 있으면 하네스 개선 필요

- AI가 같은 실수 두 번 → `GOTCHAS.md`에 추가
- AI가 컨벤션 어김 → `CODING_STANDARDS.md` 보강
- AI가 작업 미완성 채로 완료 선언 → `DEFINITION_OF_DONE.md` 강화
- AI가 컨텍스트 잃음 → `TASK_LOG.md` 형식 더 구조화
- 같은 질문 반복 → `CLAUDE.md`에 답 추가

### 하네스 개선 자체도 작업

하네스 개선도 정상적인 작업으로 취급. `TASK_LOG.md`에 기록:

```
## 2026-MM-DD - 하네스 개선
- 작업: GOTCHAS.md에 G-305 (음성 싱크 어긋남) 추가
- 이유: 어제 처리 후 음성이 0.5초 어긋나는 문제 발생
```

## 하네스 엔지니어링의 핵심 원칙

> "**every component in a harness encodes an assumption about what the model can't do on its own**"
> — Anthropic

각 파일은 "AI가 혼자선 못하는 것"에 대한 가정을 담고 있다:

- `CLAUDE.md` → 매번 프로젝트 컨텍스트 처음부터 못 만든다
- `WORKFLOW.md` → 작업 순서를 매번 일관되게 못 따른다
- `CODING_STANDARDS.md` → 코딩 컨벤션을 항상 일관되게 못 한다
- `TASK_LOG.md` → 세션 간 기억이 안 이어진다
- `FEATURE_LIST.md` → 큰 그림을 잊는다
- `EVAL_CHECKLIST.md` → 완료 직전 점검을 빼먹는다
- `GOTCHAS.md` → 같은 함정에 또 빠진다
- `DEFINITION_OF_DONE.md` → "이 정도면 됐다"고 일찍 끝낸다

모델이 발전하면 일부 파일은 불필요해질 수 있다. 그때그때 검토하고 정리.

## 단순함 우선

하네스가 너무 복잡해지면 그것대로 부담. **솔로 프로젝트에 GAN-style 다중 에이전트 같은 건 오버킬**. 

이 프로젝트의 하네스는 의도적으로 가볍게 설계됨:
- 자동 평가 에이전트 X (사람이 검증)
- 권한 시스템 X (사람이 승인)
- 복잡한 큐잉 X (한 작업씩 순서대로)

규모 커지면 그때 보강.

## 자주 묻는 질문

**Q: 이 파일들 다 매번 읽어야 하나?**  
A: AI는 매 세션 `CLAUDE.md` + `TASK_LOG.md` + `FEATURE_LIST.md` 3개 필수. 나머진 필요할 때.

**Q: 사람도 이거 다 읽어야 하나?**  
A: 사람은 한 번만 통독. 그 후엔 AI가 알아서 활용.

**Q: 너무 많아서 컨텍스트 다 못 넣을 것 같은데?**  
A: 일부러 작게 쪼갬. 필요한 것만 그때그때 읽도록 설계.

**Q: 다른 프로젝트에도 쓸 수 있나?**  
A: 구조는 재사용 가능. 내용은 프로젝트마다 다시 작성.
