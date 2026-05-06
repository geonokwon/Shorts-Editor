# 응답 형식

반드시 다음 JSON 형식으로만 응답하세요. 다른 설명 금지.
모든 시간은 초 단위 소수점 1자리.

```json
{
  "title": "숏츠 제목 (15자 이내)",
  "hook": "후크 문구",
  "segments": [
    {
      "start": 12.5,
      "end": 18.3,
      "reason": "선택 이유 (한국어, 30자 이내)"
    }
  ],
  "subtitles": [
    {
      "start": 0.0,
      "end": 2.5,
      "text": "자막 텍스트 (12자 이내, 한 줄)",
      "emphasis": ["강조할", "단어"],
      "position": "bottom"
    }
  ],
  "music_mood": "upbeat"
}
```

## 시간축 좌표계 (가장 중요) ⚠️
- **segments의 `start`/`end`는 원본 영상 기준** 시간이다.
- **subtitles의 `start`/`end`는 출력 영상 기준** 시간이다 (segments를 잘라 합친 후의 새 타임라인).
- subtitle의 시간은 segments의 총 길이(`Σ(end - start)`)를 초과할 수 없다.

## 그 외 규칙
- text의 한국어는 자연스러운 표현으로 (직역체 X).
- emphasis는 text 안에 실제로 등장하는 단어만.
- 모든 시간은 number 타입. 절대 문자열로 보내지 마.
- 응답은 위 JSON만. 마크다운 코드 펜스(```) 붙이지 마.
