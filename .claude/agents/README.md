# .claude/agents/ — 서브에이전트 정의

> Claude Code CLI에서 사용할 서브에이전트들. 메인 Claude가 작업 성격에 따라 자동으로 위임함.
> 명시적으로 호출도 가능: "use the code-reviewer agent to..."

## 서브에이전트 vs 하네스

이 폴더는 **하네스 엔지니어링과 별개의 개념**:

- `harness/` 폴더 = 환경 (가이드, 메모리, 평가 기준 등 마크다운 문서)
- `.claude/agents/` 폴더 = **전문 워커 정의** (각자 독립된 컨텍스트로 작동)

서로 보완 관계. 둘 다 있어야 Claude Code가 잘 작동함.

## 5개 에이전트 구성

| 에이전트 | 도메인 | 호출 빈도 | 모델 |
|---------|--------|-----------|------|
| `electron-architect` | 메인 프로세스, IPC, preload | 높음 (M1~M11 전반) | sonnet |
| `video-engineer` | ffmpeg 영상 처리 | 중간 (M3, M9) | sonnet |
| `gemini-engineer` | Gemini API 통합 | 중간 (M4 + 유지보수) | sonnet |
| `prompt-iterator` | 브랜드 가이드 다듬기 | 지속적 (분석 후) | sonnet |
| `code-reviewer` | 작업 완료 전 검토 | **매우 높음 (모든 작업)** | sonnet |

## 자동 호출 예시

각 에이전트의 `description` 필드를 보고 Claude가 알아서 호출:

```
사용자: "M3 ffmpeg 모듈 시작하자"
→ Claude가 video-engineer에 위임
→ video-engineer가 작업 후 결과 반환

사용자: "이 IPC 핸들러 추가해줘"
→ Claude가 electron-architect에 위임

사용자: "M3 작업 끝났어"  
→ Claude가 code-reviewer에 위임 (proactively)
→ 검토 결과 받아서 수정
```

## 명시적 호출

원하는 에이전트를 직접 지정할 수도 있음:

```
"use the prompt-iterator agent to analyze the last 5 edit.json files 
and suggest tone.md improvements"

"have the code-reviewer check the changes I made to gemini.ts"
```

## 도구 권한 매트릭스

| 에이전트 | Read | Edit | Write | Bash | Glob | Grep |
|---------|------|------|-------|------|------|------|
| electron-architect | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| video-engineer | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| gemini-engineer | ✓ | ✓ | ✓ | ✗ | ✓ | ✓ |
| prompt-iterator | ✓ | ✓ | ✗ | ✗ | ✓ | ✓ |
| code-reviewer | ✓ | ✗ | ✗ | ✓ | ✓ | ✓ |

`code-reviewer`는 의도적으로 read-only. 검토만 하고 수정은 메인 또는 다른 에이전트.

## 에이전트 간 책임 분리

각 에이전트가 자기 영역에만 집중하도록 시스템 프롬프트에 "What to Defer" 섹션을 둠:

```
electron-architect → ffmpeg 코드는 video-engineer에 위임
video-engineer → IPC 채널은 electron-architect에 위임
gemini-engineer → 프롬프트 *내용*은 prompt-iterator에 위임 (조립 *로직*만 담당)
prompt-iterator → 코드 변경은 X. 마크다운만 수정
code-reviewer → 수정 X. 검토만
```

이렇게 해야 같은 파일을 여러 에이전트가 동시에 건드려서 충돌나는 일 방지.

## 에이전트 추가/수정 방법

### 새 에이전트 추가 시
1. `.claude/agents/[이름].md` 파일 생성
2. YAML frontmatter 작성:
   ```yaml
   ---
   name: agent-name
   description: When to use this agent (구체적으로)
   tools: Read, Edit, ...
   model: sonnet
   ---
   ```
3. 본문은 시스템 프롬프트 (해당 에이전트의 행동 규칙)
4. 즉시 적용됨 (재시작 불필요)

### 또는 CLI로
```bash
# Claude Code 실행 후
/agents

# 인터랙티브하게 생성/편집
```

### 수정 시 주의
- description 필드가 자동 호출 정확도 결정. 모호하면 호출 안 됨.
- tools 너무 많으면 잘못된 행동 가능성 증가
- 시스템 프롬프트 너무 길면 매번 토큰 낭비

## 프로젝트 시작 시 워크플로우

새 작업 받았을 때 메인 Claude에 이렇게 말하면 됨:

```
harness/CLAUDE.md를 먼저 읽어. 
그리고 작업할 영역에 따라 적절한 서브에이전트에 위임해.
M3 시작이면 video-engineer가 적합할 거고,
완료 직전엔 code-reviewer로 검토해.
```

## 안티패턴 주의

해당 에이전트를 만들거나 사용하면 안 되는 경우:

- ❌ "frontend-developer", "backend-developer" 같은 너무 광범위한 에이전트
- ❌ 매 컴포넌트마다 별도 에이전트
- ❌ 같은 파일을 여러 에이전트가 동시 수정
- ❌ 작은 작업에 에이전트 위임 (메인이 직접 하는 게 빠름)
- ❌ 에이전트끼리 직접 대화 시도 (서브에이전트는 상호 통신 X)

복잡한 협업 필요하면 Agent Teams 별도 기능 검토 (현재 실험적).

## 효과 측정

서브에이전트가 잘 작동하는지 신호:

✅ **잘 작동**
- 메인 대화가 깔끔하게 유지됨 (탐색/구현 세부 노이즈 없음)
- 같은 종류 작업이 일관된 품질
- 컨텍스트 한계 도달 빈도 감소
- 에이전트별 검토에서 영역별 전문성이 드러남

❌ **잘 안 작동**
- 위임이 자주 안 일어남 → description 명확화 필요
- 에이전트가 다른 영역 침범 → 시스템 프롬프트의 "What to Defer" 보강
- 같은 실수 반복 → GOTCHAS.md 또는 시스템 프롬프트 보강

## 앞으로 추가 가능한 에이전트

지금은 5개로 시작. 진행하면서 필요하면 추가:

- `ux-checker` (M7 편집기 작업이 많아지면) - UI 화면 일관성 검토
- `migration-helper` (스키마 변경 시) - 데이터 마이그레이션
- `release-prep` (M11 패키징 시) - 빌드 검증, 릴리스 노트 생성

지금 만들 필요 X. 진짜 필요해질 때 추가.
