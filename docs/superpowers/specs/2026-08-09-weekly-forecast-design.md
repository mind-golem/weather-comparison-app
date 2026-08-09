# 주간(7일) 예보 탭 설계

날짜: 2026-08-09
상태: 사용자 승인 완료 (설계 단계)

## 목표

앱에서 앞으로 7일치 일별 예보를 볼 수 있게 한다. 기존의 $0·서버리스 원칙을 유지한다 (Open-Meteo 무료 엔드포인트, API 키 없음).

## 결정 사항

- **배치**: 타임라인 영역 상단에 "오늘 | 주간" 탭 추가. 오늘 탭은 기존 30분 타임라인(SmartTimeline) 그대로, 주간 탭은 새 `WeeklyForecast` 컴포넌트.
- **표시 정보**: 각 날짜 줄에 요일 · 날씨 아이콘 · 최저/최고 기온 · 강수확률. (전날 대비 비교, 강수량 표시는 YAGNI로 제외.)
- **데이터 확보 (방안 A)**: 기존 호출은 변경하지 않고, `daily` 전용 경량 호출을 병렬로 추가한다.

### 검토 후 기각한 대안

- **기존 호출을 `forecast_days=7`로 확장**: `minutely_15`/`hourly` 응답이 7일치로 불어나고, 96포인트 가정의 기존 인덱스 슬라이싱 로직을 건드릴 위험이 있어 기각.

## 아키텍처

### 데이터: `src/services/weatherService.js`에 `fetchDailyForecast(lat, lon)` 추가

- URL: `https://api.open-meteo.com/v1/forecast?latitude=..&longitude=..&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FSeoul&forecast_days=7`
- 기존 `fetchWithTimeout` 재사용.
- 반환: 7개 항목 배열 `{dateKey: "YYYY-MM-DD", dayLabel: "월"|"화"|...|"오늘", icon, condition, tempMax, tempMin, prob}` — 아이콘/설명은 기존 `getWeatherDescription` 재사용. 첫 항목의 dayLabel은 "오늘".
- 응답 구조가 기대와 다르면 `null` 반환.

### 조합: `src/hooks/useWeatherData.js`

- `refreshByCoords`에서 `fetchWeatherByCoords`와 `fetchDailyForecast`를 `Promise.all`로 병렬 호출.
- 결과를 `weatherData.dailyForecast`(배열 또는 null)로 포함하고 캐시 envelope에도 함께 저장.
- **캐시 하위호환**: `dailyForecast`는 optional 필드로 취급 — 스키마 버전은 올리지 않고, 필드가 없는 구버전 캐시도 그대로 유효하다 (주간 탭만 빈 상태, 재검증 후 채워짐).
- `fetchDailyForecast`가 실패(null)해도 메인 응답이 유효하면 전체 갱신은 성공으로 처리한다.

### UI: `src/components/WeeklyForecast.jsx` (새 파일) + 탭

- `App.jsx`의 타임라인 영역에 "오늘 | 주간" 탭 버튼 추가 (로컬 state, 기본값 "오늘").
- 주간 탭: 7줄 리스트. 각 줄 = 요일 · 아이콘 · 최저°/최고° · 강수확률%. 기존 glassmorphism 카드 스타일과 lucide-react 아이콘 사용.
- 탭은 키보드 접근 가능하게 (`role`, `aria-selected` 등 기존 briefing 카드의 a11y 패턴 수준).

## 에러 처리

- `dailyForecast`가 null이면 주간 탭에 "주간 예보를 불러오지 못했어요." 텍스트만 표시. 오늘 탭과 메인 날씨 표시에는 영향 없음.

## 테스트 (Vitest)

1. `fetchDailyForecast`: 정상 응답 mock → 7개 항목 변환(dayLabel, 아이콘 매핑 포함) 확인; 비정상 응답 → null.
2. 캐시 하위호환: `dailyForecast` 없는 구버전 캐시가 유효하게 읽히는지.
3. 병렬 호출 실패 격리: daily 실패 시에도 메인 데이터로 갱신 성공하는지.

## 성공 기준

- 주간 탭에서 오늘 포함 7일의 요일·아이콘·최저/최고·강수확률이 표시된다.
- 주간 호출 실패 시에도 기존 기능(현재 날씨, 비교, 타임라인, 검증)이 모두 정상 동작한다.
- `npm run test:run` 전체 통과.
