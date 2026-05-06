/**
 * ASS 자막 스타일 프리셋 정의
 *
 * ASS 포맷의 [V4+ Styles] 섹션에 들어갈 스타일 정의.
 * PlayResX=1080, PlayResY=1920 기준 (9:16 숏츠 출력).
 */

/**
 * 자막 스타일 타입.
 * - simple: 기본 흰색 자막, 검은 테두리
 * - highlight: simple과 동일하되 emphasis 단어에 색상 인라인 오버라이드
 * - karaoke: simple 기반, 단어/음절별 \k 타이밍 태그 추가
 *   (Gemini가 단어별 타이밍을 안 줄 경우 전체 라인 단일 \k로 폴백)
 */
export type SubtitleStyle = 'simple' | 'highlight' | 'karaoke';

/**
 * 위치별 ASS Alignment + MarginV 값.
 *
 * ASS Alignment 번호 (numpad 방향):
 *   7 8 9
 *   4 5 6
 *   1 2 3
 * 수직 9:16 화면에서:
 *   top    → alignment=8 (상단 중앙), MarginV=80 (상단에서 80px)
 *   center → alignment=5 (화면 중앙), MarginV=0
 *   bottom → alignment=2 (하단 중앙), MarginV=120 (하단에서 120px)
 */
export const POSITION_PARAMS: Record<
  'top' | 'center' | 'bottom',
  { alignment: number; marginV: number }
> = {
  top: { alignment: 8, marginV: 80 },
  center: { alignment: 5, marginV: 0 },
  bottom: { alignment: 2, marginV: 120 },
};

/**
 * 강조(emphasis) 단어에 적용할 인라인 색상.
 * ASS 색상 형식: &HBBGGRR& (BGR 순서)
 * 노란색(Yellow) = &H00FFFF& (B=00, G=FF, R=FF)
 *
 * 의사결정: 색상 오버라이드(\c) 방식 선택.
 * 별도 라인 분리 대신 인라인 태그로 처리해서 자막 타이밍 관리 단순화.
 */
export const EMPHASIS_COLOR = '&H00FFFF&'; // yellow

/**
 * 한글 폰트 기본값.
 * macOS: 'Apple SD Gothic Neo' (기본 내장)
 * Windows: 'Malgun Gothic' (기본 내장)
 * Linux / fallback: 'Noto Sans CJK KR' (별도 설치 필요)
 *
 * 빌드 시 폰트 번들은 M11에서 처리. M8은 시스템 폰트 사용.
 */
export function getDefaultFont(): string {
  switch (process.platform) {
    case 'darwin':
      return 'Apple SD Gothic Neo';
    case 'win32':
      return 'Malgun Gothic';
    default:
      return 'Noto Sans CJK KR';
  }
}

/**
 * ASS [V4+ Styles] 한 줄 생성.
 *
 * 형식:
 * Style: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour,
 *        OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut,
 *        ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow,
 *        Alignment, MarginL, MarginR, MarginV, Encoding
 *
 * PrimaryColour=&H00FFFFFF (흰색), OutlineColour=&H00000000 (검은 테두리)
 * Encoding=1 (유니코드)
 */
export function buildStyleLine(
  name: string,
  fontFamily: string,
  fontSize: number,
  alignment: number,
  marginV: number
): string {
  // 색상 형식: &HAABBGGRR (AA=Alpha, 00=불투명)
  const white = '&H00FFFFFF';
  const black = '&H00000000';
  const transparent = '&H00000000';

  return (
    `Style: ${name},${fontFamily},${fontSize},` +
    `${white},${white},${black},${transparent},` +
    // Bold=0, Italic=0, Underline=0, StrikeOut=0
    `0,0,0,0,` +
    // ScaleX=100, ScaleY=100, Spacing=0, Angle=0
    `100,100,0,0,` +
    // BorderStyle=1(outline+shadow), Outline=3, Shadow=1
    `1,3,1,` +
    `${alignment},` +
    // MarginL=40, MarginR=40, MarginV
    `40,40,${marginV},` +
    // Encoding=1 (유니코드)
    `1`
  );
}
