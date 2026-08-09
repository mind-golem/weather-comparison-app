# 예보 검증 폴백 (Previous Runs API) 설계

날짜: 2026-08-09
상태: 사용자 승인 완료 (설계 단계)

## 문제

"어제 예보 검증" 카드는 어제 앱을 켰을 때 localStorage에 저장된 예보 스냅샷이 있어야만 표시된다 (`src/App.jsx`의 `verificationSnapshot` useMemo → `getSnapshot`). 어제 앱을 열지 않았으면 스냅샷이 없어 카드가 조용히 사라진다.

참고: "어제 vs 오늘 기온 비교"(브리핑 카드)는 매 호출 시 `past_days=1`로 어제 실제 데이터를 새로 받아오므로(`src/services/weatherService.js`) 어제 앱 사용 여부와 무관하게 이미 동작한다. 이번 작업의 변경 대상이 아니다.

## 해결 방안 (승인됨: 방안 A)

로컬 스냅샷을 우선 사용하고, 없을 때만 Open-Meteo **Previous Runs API**로 "어제 시점에 발표됐던 예보"를 받아와 검증에 사용한다.

- 무료, 서버리스, API 키 불필요 — 프로젝트의 $0 원칙 유지.
- 2026-08-09 실호출로 확인: `temperature_2m_previous_day1`, `precipitation_previous_day1`, `precipitation_probability_previous_day1` 변수가 어제 날짜에 대해 정상 제공됨 (1시간 간격).

검증 범위는 **어제 하루만** (여러 날 미사용 시에도 어제만 검증).

### 검토 후 기각한 대안

- **스냅샷 폐지, 항상 Previous Runs API 사용**: 코드 경로는 단일화되나 검증된 기존 코드·테스트와 30분 해상도를 잃음.
- **Android 백그라운드 작업으로 매일 스냅샷 저장**: 네이티브 플러그인 필요, Doze로 실행 보장 안 됨, 제로 유지보수 원칙 위배.

## 아키텍처

### 새 파일: `src/services/previousForecastService.js`

`fetchYesterdayForecast(lat, lon)` 하나를 노출한다.

- URL: `https://previous-runs-api.open-meteo.com/v1/forecast?latitude=..&longitude=..&hourly=temperature_2m_previous_day1,precipitation_previous_day1,precipitation_probability_previous_day1&past_days=1&forecast_days=1&timezone=Asia%2FSeoul`
- 응답에서 어제 날짜의 24개(1시간 간격) 포인트만 추출해 기존 스냅샷 포인트 형태 `{displayTime: "HH:00", temp, prob, precip}`로 변환해 반환.
- `src/services/weatherService.js`의 `fetchWithTimeout`을 export로 전환해 그대로 재사용한다 (복제하지 않는다).
- 응답 구조가 기대와 다르면 `null` 반환.

### 새 훅: `src/hooks/useForecastVerification.js`

`App.jsx`의 동기 `verificationSnapshot` useMemo를 이 훅으로 교체한다.

1. `getSnapshot(bucket, yesterdayKey)`가 있으면 그대로 사용 (기존 경로, 30분 해상도).
2. 없으면 `fetchYesterdayForecast(lat, lon)` 호출 (폴백 경로, 1시간 해상도).
3. 폴백 성공 시 `writeSnapshotIfAbsent`로 스냅샷 저장소에 저장하되 `source: 'previous_runs'` 필드를 추가한다 (스키마 버전 변경 없는 additive 필드). 같은 날 재실행 시 재호출하지 않고 기존 읽기 경로로 동작한다.
4. 훅 반환값: 검증에 사용할 스냅샷 포인트 배열 또는 `null`.

### 변경하지 않는 것

- `forecastSnapshotStore`의 저장/읽기/프루닝 로직 (source 필드 통과만 추가)
- 오늘 스냅샷 캡처 (`src/hooks/useWeatherData.js`)
- 기온 비교 브리핑 로직
- `computeVerification` 판정 로직과 임계값 (기온 MAE 2.0°, 강수확률 40%, 강수량 0.5mm)

## 해상도 정렬

`computeVerification`은 두 배열을 인덱스로 1:1 비교한다. 폴백 스냅샷(24개, 1시간)과 실제 데이터 `yesterdayByHalfHour`(48개, 30분)를 그대로 비교하면 시간이 어긋난다.

- `src/services/forecastVerification.js`에 순수 함수 `alignPointsForVerification(snapshotPoints, actualPoints)`를 추가하고, `ForecastVerification` 컴포넌트가 `computeVerification` 호출 직전에 적용한다: 스냅샷이 1시간 해상도(길이 24 이하)면 실제 데이터에서 `displayTime`이 `:00`으로 끝나는 항목만 골라 24개로 맞춘다.
- 30분 해상도 스냅샷(기존 경로)은 정렬 없이 그대로 통과한다.
- 정시 샘플링은 현재의 30분 샘플링과 같은 방식의 근사이므로 임계값 재조정은 하지 않는다.

## 에러 처리

- 폴백 API 실패(타임아웃, 네트워크, 형식 오류) 시 검증 카드를 표시하지 않는다 — 현재 스냅샷 없을 때와 동일한 동작. 에러 UI 없음, `console.warn`만 남긴다.
- 검증은 부가 기능이므로 메인 날씨 표시를 절대 방해하지 않는다.

## UI

- 카드 UI 변경 없음. 어제 앱을 안 켰어도 카드가 나타나게 되는 것이 유일한 사용자 체감 변화.
- 폴백 데이터 출처 배지는 넣지 않는다 (YAGNI — 개인용 앱이며 데이터 의미 차이가 체감 수준이 아님).

## 테스트 (Vitest, 기존 테스트 패턴 유지)

1. `previousForecastService.test.js`
   - 정상 응답 mock → 어제 24개 포인트 추출·변환 확인
   - 비정상 응답(필드 누락, 빈 배열) → `null` 반환
2. 정렬 어댑터 테스트
   - 48개 실제 + 24개 폴백 → 정시 24쌍으로 정렬
   - 48개 실제 + 48개 기존 스냅샷 → 무변형 통과
3. 스냅샷 저장 회귀
   - 폴백 결과를 `writeSnapshotIfAbsent`(source 포함)로 저장 후 `getSnapshot`으로 읽힘 확인

## 성공 기준

- 어제 앱을 열지 않은 상태(스냅샷 없음)에서 앱 실행 시 예보 검증 카드가 표시된다.
- 어제 스냅샷이 있으면 기존과 동일하게 동작한다 (API 추가 호출 없음).
- 폴백 API 실패 시 앱의 다른 기능에 영향이 없다.
- `npm run test:run` 전체 통과.
