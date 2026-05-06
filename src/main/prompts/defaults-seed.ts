/**
 * 시드 지침 파일들 — 메인 번들에 string으로 임베드.
 *
 * `?raw` import로 .md를 번들 시점에 string으로 옮기므로:
 *  - production에서 file:// 경로 / asar 압축 / extraResources 같은 패키징 이슈 무관.
 *  - 검증 스크립트에서도 별도 stub 없이 읽힘 (run-verify-knowledge.mjs는 별도 처리).
 *
 * 새 시드 추가 시:
 *  1. `defaults/{number}-{name}.md` 파일 생성
 *  2. 아래 import 추가
 *  3. DEFAULT_SEEDS 배열에 등록 (이름은 알파벳/번호 정렬 고려)
 */
import channelGuideline from './defaults/01-channel-guideline.md?raw';
import memeReference from './defaults/02-meme-reference.md?raw';

export interface DefaultSeed {
  /** userData/knowledge/ 안에 그대로 저장될 파일명. */
  name: string;
  content: string;
}

export const DEFAULT_SEEDS: readonly DefaultSeed[] = [
  { name: '01-channel-guideline.md', content: channelGuideline },
  { name: '02-meme-reference.md', content: memeReference },
];
