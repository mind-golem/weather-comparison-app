# 예보 검증 강수 의미 교정 Design Spec

**작성일:** 2026-08-24

## 문제

예보 검증 카드가 표시하는 강수 수치 두 개가 모두 틀렸다. 기온 검증은 정상이다.

### 문제 1 — "최대 예보"가 예보가 아니다

`computeVerification`은 `maxProb`을 `actualPoints`에서 읽는다:

```js
maxProb = Math.max(maxProb, Number(a?.prob ?? 0));  // a = actualPoints[i]
```

UI는 이 값을 "최대 예보"로 표시한다. 즉 강수 검증은 예보 대 실제가 아니라 실제 대 실제를 비교하고 있다. 스냅샷(어제 시점의 예보)은 강수 판정에 전혀 쓰이지 않는다.

덧붙여 과거 시점의 `precipitation_probability`는 관측값이 아니라 모델 확률이므로, "실제 기록"으로 삼기에도 부적절하다.

### 문제 2 — 강수량이 정확히 절반으로 집계된다

`processWeatherData`가 15분 간격 배열을 `i += 2`로 건너뛰며 읽는다:

```js
for (let i = startIdx; i < startIdx + count; i += 2) {
    // ...
    precip: minutelyData.precipitation[i],
}
```

`temperature_2m` 같은 순간값에는 올바른 샘플링이지만, `precipitation`은 **각 15분 구간에 내린 누적량**이다. 홀수 인덱스 구간을 통째로 버리므로 합계가 절반이 된다.

2026-08-24 실측 (서울, `latitude=37.57&longitude=126.98`):

| 날짜 | `daily.precipitation_sum` | 앱이 계산하는 합 |
|---|---|---|
| 2026-08-17 | 8.8mm | 4.40mm |
| 2026-08-20 | 3.7mm | 1.80mm |
| 2026-08-21 | 12.0mm | 6.40mm |
| 2026-08-22 | 89.4mm | 45.00mm |

0.5mm 강수 판정 임계값도 이 왜곡된 값과 비교된다.

### 제약 — 폴백 스냅샷에는 강수확률이 없다

Previous Runs API의 `precipitation_probability_previous_day1`은 전 구간 `null`을 반환한다 (2026-08-24 실측, 48/48). 반면 `precipitation_previous_day1`은 온전하다 (0 null, 어제 합계 7.6mm).

따라서 확률 기반 판정으로는 "어제 앱을 안 켠 날"의 강수 검증이 불가능하다. 강수량 기반 판정은 두 경로 모두에서 동작한다.

## 설계

### 결정 1 — 강수 검증은 강수량끼리 비교한다

예보 강수량 총합 대 실제 강수량 총합. 두 스냅샷 경로 모두 `precip`을 가지고 있어 동일한 기준으로 동작하고, 카드의 화살표 양쪽이 같은 단위가 되어 읽기 쉽다.

강수확률(`prob`)은 스냅샷 필드로는 남기되 판정에서는 사용하지 않는다.

### 결정 2 — 정렬 어댑터를 필터에서 리샘플로 바꾼다

현재 `alignPointsForVerification`은 폴백(1시간 해상도)일 때 실제값을 정시 항목만 남기고 버린다:

```js
const hourlyActuals = actualPoints.filter((p) => p.displayTime.endsWith(':00'));
```

기온은 순간값이라 이 필터가 맞다. 그러나 강수량은 누적값이므로 버려진 `:30` 구간의 강수가 사라진다. 강수량 비교로 전환하는 순간 이 필터는 버그가 된다.

대신 실제값을 스냅샷 해상도로 **리샘플**한다 — 순간값은 샘플링하고 누적값은 합산한다. 그 결과 두 배열이 같은 해상도·같은 의미를 갖게 되어 `computeVerification`의 계약(같은 길이의 두 배열을 인덱스로 짝지어 비교)이 그대로 유지되고, 합계도 자동으로 보존된다.

### 결정 3 — 스냅샷 스키마를 v2로 올린다

이미 저장된 스냅샷은 절반값 `precip`을 담고 있다. `SNAPSHOT_SCHEMA_VERSION`을 2로 올리면 `readAll`/`getSnapshot`의 기존 버전 검사가 구버전을 자동으로 걸러낸다. Previous Runs 폴백이 빈 자리를 즉시 메우므로 사용자에게는 거의 드러나지 않는다.

## 변경 사항

### `src/services/weatherService.js`

`processWeatherData`의 `precip` 매핑을 인접 두 구간의 합으로 바꾼다.

```js
precip: minutelyData.precipitation[i] + (minutelyData.precipitation[i + 1] ?? 0),
```

30분 포인트의 `precip`이 그 30분 구간의 실제 누적량이 되고, 48개 합이 일강수량과 일치한다. 같은 루프의 `temp`·`feelsLike`·`wind`·`icon`은 순간값이므로 변경하지 않는다.

`precip`의 소비처는 검증 경로뿐이다 (`forecastVerification.js`, `forecastSnapshotStore.js`). `SmartTimeline`과 `WeatherGraph`는 이 필드를 읽지 않으므로 표시에 영향이 없다.

### `src/services/forecastSnapshotStore.js`

```js
const SNAPSHOT_SCHEMA_VERSION = 2;
```

다른 변경 없음. 버전 검사 로직은 이미 존재한다.

### `src/services/forecastVerification.js`

**`alignPointsForVerification`** — 필터를 리샘플로 교체한다.

- `snapshotPoints`나 `actualPoints`가 배열이 아니면 `null`
- `snapshotPoints.length > 24` (30분 해상도) → 두 배열 그대로 반환
- 그 외 (1시간 해상도) → 스냅샷의 각 포인트에 대해:
  - `displayTime`의 `HH` 부분으로 실제값 중 같은 시간대 항목을 모은다
  - 해당 시간대 항목이 하나도 없으면 그 스냅샷 포인트를 결과에서 제외한다 (두 배열의 짝을 유지하기 위함)
  - `temp` = 그 시간대의 `HH:00` 항목 값, 없으면 첫 항목 값
  - `precip` = 그 시간대 항목들의 `precip` 합
  - `prob` = 그 시간대 항목들의 `prob` 최대 (보존만 하고 판정에는 쓰지 않음)
- 반환: `{ snapshotPoints, actualPoints }` — 길이가 같고 인덱스가 같은 시각을 가리킨다

**`computeVerification`** — 강수 판정을 강수량 기반으로 바꾼다.

- `tempMae` 계산은 변경 없음
- `forecastPrecip` 신규: `snapshotPoints`의 `precip` 합 (소수 1자리 반올림)
- `totalPrecip`: `actualPoints`의 `precip` 합 (기존과 동일한 계산, 이제 값이 정확)
- `hasRainForecast = forecastPrecip >= RAIN_TOTAL_MM_THRESHOLD`
- `hasRealRain = totalPrecip >= RAIN_TOTAL_MM_THRESHOLD`
- `rainStatus`의 네 갈래와 `rainLabel`·`tempLabel` 문구는 그대로
- 반환값에서 `maxProb` 제거, `forecastPrecip` 추가

상수 정리:

- `RAIN_FORECAST_PROB_THRESHOLD`(40) 삭제 — 확률 판정이 사라져 사용처가 없다
- `RAIN_ACTUAL_TOTAL_MM_THRESHOLD`(0.5) → `RAIN_TOTAL_MM_THRESHOLD`로 이름 변경 — 이제 실제값뿐 아니라 예보값에도 같은 기준으로 적용되므로 `ACTUAL`이 오해를 부른다. 값은 0.5로 유지한다. 이 상수들은 `forecastVerification.js` 밖에서 임포트되지 않으므로 이름 변경이 안전하다
- `TEMP_MAE_GOOD_THRESHOLD`(2.0) 유지

### `src/components/ForecastVerification.jsx`

강수 카드의 좌측 항목을 바꾼다.

```jsx
<span className="sub-label">예보</span>
<span className="comp-val">{result.forecastPrecip}mm</span>
```

우측(`실제 기록 {result.totalPrecip}mm`)과 나머지 렌더 로직은 변경 없음.

### `eslint.config.js`

```js
globalIgnores(['dist', 'android'])
```

현재 `npm run lint`가 보고하는 342건 중 334건이 `android/app/build/`의 번들 산출물에서 나온다. 이 변경으로 실제 소스 문제 8건만 남아 명령이 다시 쓸모 있어진다. (남는 8건은 `SmartTimeline.jsx`·`WeatherGraph.jsx`의 기존 문제로, 이 작업 범위 밖이다.)

## 에러 처리

변경 없음. 검증은 부가 기능이라는 원칙을 유지한다.

- Previous Runs 폴백 실패 → `null` → 검증 카드가 "어제 저장된 예보가 없어요" 상태로 렌더
- `alignPointsForVerification`이 `null` → `result`가 `null` → 카드 미표시
- 리샘플 결과가 빈 배열 → `computeVerification`이 `null` 반환 (기존 가드)
- 어떤 경우에도 메인 날씨 표시를 막지 않는다. 에러 UI 없음

## 테스트

기존 테스트 파일에 케이스를 추가한다. 컴포넌트 테스트 인프라(@testing-library, jsdom)는 없으므로 서비스 계층 단위 테스트로 커버하고, UI는 수동 확인한다.

**`weatherService.test.js`**
- 인접 두 15분 구간의 강수량이 합산되어 하나의 30분 포인트가 되는지
- 48개 포인트의 `precip` 합이 원본 96개 구간 합과 같은지
- 기온은 여전히 짝수 인덱스 샘플링인지 (회귀 가드)

**`forecastSnapshotStore.test.js`**
- `SNAPSHOT_SCHEMA_VERSION`이 2로 기록되는지
- v1로 저장된 항목을 `getSnapshot`이 무시하는지

**`forecastVerification.test.js`**
- 30분 스냅샷(48개)은 리샘플 없이 통과하는지
- 1시간 스냅샷(24개) + 30분 실제값(48개) → 실제값이 24개로 리샘플되고, `precip` 총합이 리샘플 전후로 보존되는지
- 리샘플된 `temp`가 정시 항목 값인지
- 실제값에 특정 시간대가 없으면 스냅샷 쪽 포인트도 제외되어 두 배열 길이가 같은지
- 강수량 기반 `rainStatus` 네 가지: `accurate`(둘 다 비), `accurate`(둘 다 맑음), `missed`(예보 없음·실제 비), `false_alarm`(예보 비·실제 없음)
- `forecastPrecip`이 스냅샷에서 계산되는지 (실제값이 아니라)

**갱신이 필요한 기존 테스트**
- `computeVerification`의 기존 3개 케이스는 `prob`으로 예보 강수를 표현하고 있다. 스냅샷 `precip`을 쓰도록 픽스처를 고친다.

## 수동 확인

`npm run dev` 후:
1. 강수 카드가 "예보 X mm → 실제 기록 Y mm"로 같은 단위를 보여주는지
2. localStorage의 `FORECAST_SNAPSHOTS_V1`에 v1 항목을 심어두고 새로고침 → 무시되고 폴백이 새로 채우는지
3. 오늘/주간 탭과 기온 카드가 기존과 동일하게 동작하는지 (회귀 없음)

## 범위 밖

- `SmartTimeline.jsx`·`WeatherGraph.jsx`의 기존 린트 에러 8건
- 컴포넌트 테스트 인프라 도입
- 캐시 스키마(`CACHE_SCHEMA_VERSION = 2`) 변경 — `dailyForecast`는 optional 필드로 이미 하위호환된다
