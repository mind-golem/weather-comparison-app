# 예보 검증 강수 의미 교정 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 강수 검증이 실제로 "어제의 예보"와 "어제 내린 비"를 비교하도록 고치고, 15분 데이터를 건너뛰어 읽으며 생긴 2배 과소집계를 바로잡는다.

**Architecture:** 세 곳을 순서대로 고친다. (1) 수집 단계에서 인접한 두 15분 구간의 강수량을 합쳐 30분 포인트를 만든다. (2) 정렬 어댑터를 필터에서 리샘플로 바꿔 순간값은 샘플링하고 누적값은 합산한다. (3) 판정 로직이 강수확률 대신 스냅샷의 강수량 총합을 예보값으로 쓴다. 저장된 구버전 스냅샷은 스키마 버전을 올려 폐기한다.

**Tech Stack:** React 19, Vitest, Open-Meteo (무료, 키 없음), localStorage.

**Spec:** `docs/superpowers/specs/2026-08-24-verification-precipitation-semantics-design.md`

## Global Constraints

- $0 원칙: 백엔드 서버 금지, 유료 API 키 금지. Open-Meteo 무료 엔드포인트만 사용.
- 검증은 부가 기능: 어떤 실패도 메인 날씨 표시를 막지 않는다. 에러 UI 없음, `console.warn`만.
- `TEMP_MAE_GOOD_THRESHOLD`는 2.0으로 유지한다. 기온 판정 로직은 이 작업에서 건드리지 않는다.
- `RAIN_TOTAL_MM_THRESHOLD`의 값은 0.5로 유지한다 (이름만 바뀐다).
- 캐시 스키마 버전(`CACHE_SCHEMA_VERSION = 2`, `useWeatherData.js:6`)은 올리지 않는다.
- 테스트 실행: `npx vitest run <파일>` (개별), `npm run test:run` (전체).
- 린트 확인은 `npx eslint src`로 한다. Task 4 완료 전까지 `npm run lint`는 `android/` 빌드 산출물 때문에 334건의 무관한 에러를 낸다.
- `npx eslint src`의 기준선은 **에러 8건**이다 (`SmartTimeline.jsx` 6건, `WeatherGraph.jsx` 2건). 이 파일들은 이 작업 범위 밖이며, 8건보다 늘어나면 회귀다.
- 커밋 메시지는 기존 저장소 스타일(한 줄 요약, `feat:`/`fix:`/`docs:`/`chore:` 프리픽스)을 따른다. 커밋 시 파일을 명시적으로 지정하고 `git add .`을 쓰지 않는다.

---

### Task 1: 수집 단계 강수량 합산

15분 간격 `precipitation`은 각 구간의 누적 강수량이다. 현재 루프가 `i += 2`로 홀수 인덱스를 버려 합계가 절반이 된다. 인접 두 구간을 합쳐 30분 포인트를 만든다.

**Files:**
- Modify: `src/services/weatherService.js:175` (`processWeatherData` 안의 `precip` 매핑 한 줄)
- Test: `src/services/weatherService.test.js` (파일 끝에 describe 블록 추가)

**Interfaces:**
- Consumes: 없음 (기존 `fetchWeatherByCoords` 내부 변경).
- Produces: `weatherData.todayByHalfHour[].precip` / `weatherData.yesterdayByHalfHour[].precip` — 해당 30분 구간의 누적 강수량(mm). 48개 합이 일강수량과 일치한다. Task 3의 `computeVerification`이 이 값을 합산한다.

- [ ] **Step 1: Write the failing test**

`src/services/weatherService.test.js` 파일 끝에 추가:

```js
describe('processWeatherData precipitation accumulation', () => {
    // 15분 간격 강수량은 각 구간의 누적량이므로, 30분 포인트는 인접 두 구간의 합이어야 한다.
    const createPrecipPayload = () => {
        const length = 192;
        const start = new Date('2026-02-13T00:00:00+09:00');
        const minutelyTime = Array.from({ length }, (_, idx) => {
            const time = new Date(start.getTime() + idx * 15 * 60 * 1000);
            return time.toISOString().slice(0, 16);
        });

        return {
            current: {
                temperature_2m: 6.5,
                relative_humidity_2m: 50,
                apparent_temperature: 4.9,
                weather_code: 1,
                wind_speed_10m: 3.2,
                time: '2026-02-13T15:00'
            },
            hourly: {
                temperature_2m: Array.from({ length: 48 }, (_, i) => i),
                apparent_temperature: Array.from({ length: 48 }, (_, i) => i),
                precipitation_probability: Array.from({ length: 48 }, (_, i) => i % 100),
                precipitation: Array.from({ length: 48 }, () => 0),
                wind_speed_10m: Array.from({ length: 48 }, () => 2)
            },
            minutely_15: {
                time: minutelyTime,
                temperature_2m: Array.from({ length }, (_, i) => 5 + (i % 7)),
                apparent_temperature: Array.from({ length }, (_, i) => 4 + (i % 7)),
                // 0,1,2,0,1,2... 정수라 부동소수점 오차 없이 합을 검증할 수 있다
                precipitation: Array.from({ length }, (_, i) => i % 3),
                wind_speed_10m: Array.from({ length }, () => 2),
                weather_code: Array.from({ length }, () => 1)
            }
        };
    };

    it('sums adjacent 15-minute intervals into each 30-minute point', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: true,
            json: async () => createPrecipPayload()
        }));

        const result = await fetchWeatherByCoords(37.56, 126.97);
        // 어제 첫 포인트 = m[0] + m[1] = 0 + 1 = 1
        expect(result.yesterdayByHalfHour[0].precip).toBe(1);
        // 어제 두 번째 포인트 = m[2] + m[3] = 2 + 0 = 2
        expect(result.yesterdayByHalfHour[1].precip).toBe(2);
    });

    it('preserves the daily total across resampling', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: true,
            json: async () => createPrecipPayload()
        }));

        const result = await fetchWeatherByCoords(37.56, 126.97);
        // m[i] = i % 3 이므로 96개(32주기 x 3) 합은 96
        const expectedTotal = Array.from({ length: 96 }, (_, i) => i % 3).reduce((a, b) => a + b, 0);
        const actualTotal = result.yesterdayByHalfHour.reduce((sum, p) => sum + p.precip, 0);
        expect(actualTotal).toBe(expectedTotal);
        expect(actualTotal).toBe(96);
    });

    it('still samples temperature at the interval start (instantaneous field)', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: true,
            json: async () => createPrecipPayload()
        }));

        const result = await fetchWeatherByCoords(37.56, 126.97);
        // temp = 5 + (i % 7), 두 번째 포인트는 i=2 이므로 7
        expect(result.yesterdayByHalfHour[1].temp).toBe(7);
    });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/services/weatherService.test.js`
Expected: FAIL — 첫 두 케이스가 실패한다. `precip`이 합산되지 않아 첫 포인트는 `1`이 아니라 `0`(=m[0])이고, 총합은 96이 아니라 48이다. 세 번째 케이스(temp)는 이미 통과한다 — 회귀 가드로 유지한다.

- [ ] **Step 3: Implement the accumulation**

`src/services/weatherService.js:175`의 `precip` 한 줄을 바꾼다:

```js
                    precip: minutelyData.precipitation[i] + (minutelyData.precipitation[i + 1] ?? 0),
```

같은 `result.push({...})` 블록의 다른 필드(`temp`, `feelsLike`, `wind`, `icon`, `condition`, `prob`, `displayTime`, `fullTime`)는 순간값이거나 시각 정보이므로 변경하지 않는다.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/services/weatherService.test.js` → 전체 PASS.
Run: `npm run test:run` → 전체 PASS (기존 `todayByHalfHour` 길이·구조 테스트에 회귀 없음).
Run: `npx eslint src` → 에러 8건 (기준선 유지).

- [ ] **Step 5: Commit**

```bash
git add src/services/weatherService.js src/services/weatherService.test.js
git commit -m "fix: sum adjacent 15-minute intervals so precipitation totals are not halved"
```

---

### Task 2: 정렬 어댑터를 리샘플로 교체

폴백 스냅샷(1시간 해상도)과 실제값(30분 해상도)을 맞출 때, 현재는 실제값에서 `:00` 항목만 남기고 나머지를 버린다. 기온은 순간값이라 맞지만 강수량은 누적값이라 버려진 구간의 비가 사라진다. 필터 대신 시간 단위로 묶어 리샘플한다.

**Files:**
- Modify: `src/services/forecastVerification.js` (`alignPointsForVerification` 함수 본문 전체 교체)
- Test: `src/services/forecastVerification.test.js` (`describe('alignPointsForVerification', ...)` 블록의 케이스 교체·추가)

**Interfaces:**
- Consumes: 없음.
- Produces: `alignPointsForVerification(snapshotPoints, actualPoints): {snapshotPoints: Array, actualPoints: Array} | null` — 두 배열의 길이가 같고 같은 인덱스가 같은 시각을 가리킨다. 30분 스냅샷(길이 > 24)은 두 배열을 그대로 통과시킨다. 1시간 스냅샷은 실제값을 시간 버킷으로 리샘플하되 `temp`는 정시값, `precip`은 합계, `prob`은 최대값으로 만든다. 배열이 아니면 `null`. Task 3의 `computeVerification`이 이 결과를 받는다.

- [ ] **Step 1: Write the failing tests**

`src/services/forecastVerification.test.js`의 `describe('alignPointsForVerification', ...)` 블록 **전체를** 아래로 교체한다 (기존 `makePoints` 헬퍼와 3개 케이스가 모두 대체된다):

```js
describe('alignPointsForVerification', () => {
    // stepMinutes 간격으로 count개. precip은 포인트마다 1mm씩 둬서 합계를 검증한다.
    const makePoints = (count, stepMinutes, precipEach = 0) => Array.from({ length: count }, (_, i) => {
        const mins = i * stepMinutes;
        const h = String(Math.floor(mins / 60)).padStart(2, '0');
        const m = String(mins % 60).padStart(2, '0');
        return { displayTime: `${h}:${m}`, temp: 20, prob: 0, precip: precipEach };
    });

    it('passes 30-min snapshots through unchanged', () => {
        const result = alignPointsForVerification(makePoints(48, 30), makePoints(48, 30));
        expect(result.snapshotPoints).toHaveLength(48);
        expect(result.actualPoints).toHaveLength(48);
    });

    it('resamples 30-min actuals to the hourly snapshot resolution', () => {
        const result = alignPointsForVerification(makePoints(24, 60), makePoints(48, 30));
        expect(result.snapshotPoints).toHaveLength(24);
        expect(result.actualPoints).toHaveLength(24);
        expect(result.actualPoints.every((p) => p.displayTime.endsWith(':00'))).toBe(true);
    });

    it('sums precipitation into the hourly bucket instead of dropping it', () => {
        // 실제값 48개 x 1mm = 48mm. 리샘플 후에도 총합이 보존되어야 한다.
        const result = alignPointsForVerification(makePoints(24, 60), makePoints(48, 30, 1));
        const total = result.actualPoints.reduce((sum, p) => sum + p.precip, 0);
        expect(total).toBe(48);
        // 각 시간대는 :00과 :30 두 항목의 합이므로 2mm
        expect(result.actualPoints[0].precip).toBe(2);
    });

    it('samples temperature from the on-the-hour entry', () => {
        const actuals = makePoints(48, 30);
        actuals[0].temp = 11; // 00:00
        actuals[1].temp = 99; // 00:30 — 합산되면 안 되고 선택되어서도 안 된다
        const result = alignPointsForVerification(makePoints(24, 60), actuals);
        expect(result.actualPoints[0].temp).toBe(11);
    });

    it('takes the max probability within each hour', () => {
        const actuals = makePoints(48, 30);
        actuals[0].prob = 10;
        actuals[1].prob = 70;
        const result = alignPointsForVerification(makePoints(24, 60), actuals);
        expect(result.actualPoints[0].prob).toBe(70);
    });

    it('drops snapshot points that have no matching actual hour, keeping arrays paired', () => {
        // 실제값에서 01시대(인덱스 2,3)를 제거한다
        const actuals = makePoints(48, 30).filter((p) => !p.displayTime.startsWith('01:'));
        const result = alignPointsForVerification(makePoints(24, 60), actuals);
        expect(result.snapshotPoints).toHaveLength(23);
        expect(result.actualPoints).toHaveLength(23);
        expect(result.snapshotPoints.some((p) => p.displayTime === '01:00')).toBe(false);
    });

    it('returns null for non-array input', () => {
        expect(alignPointsForVerification(null, [])).toBeNull();
        expect(alignPointsForVerification([], undefined)).toBeNull();
    });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/services/forecastVerification.test.js`
Expected: FAIL — `sums precipitation into the hourly bucket`(현재는 `:00` 항목만 남아 총합 24), `takes the max probability within each hour`(현재는 원본 항목을 그대로 통과시켜 10), `drops snapshot points that have no matching actual hour`(현재는 스냅샷을 24개 그대로 반환)가 실패한다.

- [ ] **Step 3: Replace the filter with a resampler**

`src/services/forecastVerification.js`의 `alignPointsForVerification` 함수와 그 JSDoc 블록 전체를 아래로 교체한다:

```js
/**
 * 실제 관측 배열을 스냅샷의 시간 해상도에 맞춘다.
 * 기온처럼 순간값인 필드는 정시 항목에서 샘플링하고,
 * 강수량처럼 누적값인 필드는 같은 시간대 항목을 합산한다.
 * 폴백 스냅샷(1시간, ≤24개)일 때만 리샘플하고, 로컬 스냅샷(30분)은 그대로 통과시킨다.
 * @param {Array<{displayTime:string, temp:number, prob:number, precip:number}>} snapshotPoints
 * @param {Array<{displayTime:string, temp:number, prob:number, precip:number}>} actualPoints
 * @returns {{snapshotPoints: Array, actualPoints: Array} | null}
 */
export const alignPointsForVerification = (snapshotPoints, actualPoints) => {
    if (!Array.isArray(snapshotPoints) || !Array.isArray(actualPoints)) return null;
    if (snapshotPoints.length > 24) {
        return { snapshotPoints, actualPoints };
    }

    /** @type {Map<string, Array>} */
    const byHour = new Map();
    for (const point of actualPoints) {
        if (typeof point?.displayTime !== 'string') continue;
        const hour = point.displayTime.slice(0, 2);
        const bucket = byHour.get(hour);
        if (bucket) bucket.push(point);
        else byHour.set(hour, [point]);
    }

    const pairedSnapshot = [];
    const resampledActual = [];
    for (const snapshotPoint of snapshotPoints) {
        if (typeof snapshotPoint?.displayTime !== 'string') continue;
        const hour = snapshotPoint.displayTime.slice(0, 2);
        const bucket = byHour.get(hour);
        // 실제값이 없는 시간대는 스냅샷 쪽도 함께 버려 두 배열의 짝을 유지한다
        if (!bucket || bucket.length === 0) continue;

        const onTheHour = bucket.find((p) => p.displayTime.endsWith(':00')) ?? bucket[0];
        resampledActual.push({
            displayTime: `${hour}:00`,
            temp: onTheHour.temp,
            prob: bucket.reduce((max, p) => Math.max(max, Number(p?.prob ?? 0)), 0),
            precip: bucket.reduce((sum, p) => sum + Number(p?.precip ?? 0), 0)
        });
        pairedSnapshot.push(snapshotPoint);
    }

    return { snapshotPoints: pairedSnapshot, actualPoints: resampledActual };
};
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/services/forecastVerification.test.js` → 전체 PASS.
Run: `npm run test:run` → 전체 PASS.
Run: `npx eslint src` → 에러 8건 (기준선 유지).

- [ ] **Step 5: Commit**

```bash
git add src/services/forecastVerification.js src/services/forecastVerification.test.js
git commit -m "fix: resample actuals to snapshot resolution instead of dropping half-hour rainfall"
```

---

### Task 3: 강수 판정을 예보 강수량 기준으로 교체

`computeVerification`이 `maxProb`을 `actualPoints`에서 읽어 "최대 예보"로 표시하고 있다. 스냅샷의 강수량 총합을 예보값으로 쓰도록 바꾸고, UI도 같은 단위끼리 비교하게 한다.

**Files:**
- Modify: `src/services/forecastVerification.js:1-3` (상수), `src/services/forecastVerification.js` (`computeVerification` 본문과 JSDoc)
- Modify: `src/components/ForecastVerification.jsx:73-76` (강수 카드 좌측 항목)
- Test: `src/services/forecastVerification.test.js` (`describe('computeVerification', ...)` 블록 교체)

**Interfaces:**
- Consumes: Task 2의 `alignPointsForVerification` 결과 (길이가 같고 인덱스가 짝지어진 두 배열).
- Produces: `computeVerification({snapshotPoints, actualPoints})` 반환 객체에서 `maxProb`이 사라지고 `forecastPrecip: number`(스냅샷 강수량 총합, 소수 1자리)가 추가된다. 나머지 필드(`tempMae`, `totalPrecip`, `isTempGood`, `rainStatus`, `rainLabel`, `tempLabel`)는 이름·타입 그대로다. `RAIN_TOTAL_MM_THRESHOLD`가 `RAIN_ACTUAL_TOTAL_MM_THRESHOLD`를 대체하고, `RAIN_FORECAST_PROB_THRESHOLD`는 사라진다.

- [ ] **Step 1: Write the failing tests**

`src/services/forecastVerification.test.js`의 `describe('computeVerification', ...)` 블록 **전체를** 아래로 교체한다 (기존 3개 케이스가 대체된다):

```js
describe('computeVerification', () => {
    it('marks accurate when neither forecast nor reality had rain', () => {
        const res = computeVerification({
            snapshotPoints: [{ temp: 10, prob: 0, precip: 0 }],
            actualPoints: [{ temp: 11, prob: 0, precip: 0 }]
        });
        expect(res.rainStatus).toBe('accurate');
        expect(res.rainLabel).toBe('예보대로 맑았어요.');
    });

    it('marks accurate when both forecast and reality had rain', () => {
        const res = computeVerification({
            snapshotPoints: [{ temp: 10, prob: 0, precip: 3.0 }],
            actualPoints: [{ temp: 10, prob: 0, precip: 4.0 }]
        });
        expect(res.rainStatus).toBe('accurate');
        expect(res.rainLabel).toBe('예보대로 비가 내렸어요.');
    });

    it('marks missed when rain happened but the forecast had none', () => {
        const res = computeVerification({
            snapshotPoints: [{ temp: 10, prob: 0, precip: 0 }],
            actualPoints: [{ temp: 10, prob: 0, precip: 1.0 }]
        });
        expect(res.rainStatus).toBe('missed');
    });

    it('marks false alarm when the forecast had rain but reality did not', () => {
        const res = computeVerification({
            snapshotPoints: [{ temp: 10, prob: 0, precip: 2.0 }],
            actualPoints: [{ temp: 10, prob: 0, precip: 0 }]
        });
        expect(res.rainStatus).toBe('false_alarm');
    });

    it('reads the forecast total from the snapshot, not the actuals', () => {
        const res = computeVerification({
            snapshotPoints: [{ temp: 10, prob: 0, precip: 1.5 }, { temp: 10, prob: 0, precip: 2.0 }],
            actualPoints: [{ temp: 10, prob: 99, precip: 0.25 }, { temp: 10, prob: 99, precip: 0.25 }]
        });
        expect(res.forecastPrecip).toBe(3.5);
        expect(res.totalPrecip).toBe(0.5);
        expect(res.maxProb).toBeUndefined();
    });

    it('ignores probability entirely when deciding rain status', () => {
        // 실제값 prob이 100%여도 강수량이 없으면 비가 온 것으로 치지 않는다
        const res = computeVerification({
            snapshotPoints: [{ temp: 10, prob: 0, precip: 0 }],
            actualPoints: [{ temp: 10, prob: 100, precip: 0 }]
        });
        expect(res.rainStatus).toBe('accurate');
    });

    it('returns null for empty input', () => {
        expect(computeVerification({ snapshotPoints: [], actualPoints: [] })).toBeNull();
        expect(computeVerification({ snapshotPoints: null, actualPoints: [] })).toBeNull();
    });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/services/forecastVerification.test.js`
Expected: FAIL — `marks accurate when both...`(현재는 실제값 prob 0이라 `missed`), `marks false alarm...`(현재는 예보 prob을 안 보므로 `accurate`), `reads the forecast total from the snapshot`(`forecastPrecip`이 `undefined`, `maxProb`이 존재)가 실패한다.

- [ ] **Step 3: Rewrite the thresholds and the compute function**

`src/services/forecastVerification.js`의 1-3행 상수를 교체한다:

```js
export const RAIN_TOTAL_MM_THRESHOLD = 0.5;
export const TEMP_MAE_GOOD_THRESHOLD = 2.0;
```

(`RAIN_FORECAST_PROB_THRESHOLD`는 삭제한다. `RAIN_ACTUAL_TOTAL_MM_THRESHOLD`는 `RAIN_TOTAL_MM_THRESHOLD`로 이름이 바뀐다 — 이제 예보와 실제 양쪽에 같은 기준으로 적용되기 때문이다. 두 상수 모두 이 파일 밖에서 임포트되지 않는다.)

`computeVerification`의 JSDoc과 본문을 교체한다 (`round1` 헬퍼와 파일 끝의 `alignPointsForVerification`은 그대로 둔다):

```js
/**
 * @param {{ snapshotPoints: Array<{temp:number, precip:number}>, actualPoints: Array<{temp:number, precip:number}> }} args
 * @returns {{
 *  tempMae: number,
 *  forecastPrecip: number,
 *  totalPrecip: number,
 *  isTempGood: boolean,
 *  rainStatus: 'accurate'|'missed'|'false_alarm',
 *  rainLabel: string,
 *  tempLabel: string
 * } | null}
 */
export const computeVerification = ({ snapshotPoints, actualPoints }) => {
    if (!Array.isArray(snapshotPoints) || !Array.isArray(actualPoints) || snapshotPoints.length === 0 || actualPoints.length === 0) {
        return null;
    }

    const len = Math.min(snapshotPoints.length, actualPoints.length);
    let absTempSum = 0;
    let forecastPrecip = 0;
    let totalPrecip = 0;

    for (let i = 0; i < len; i++) {
        const s = snapshotPoints[i];
        const a = actualPoints[i];
        absTempSum += Math.abs((s?.temp ?? 0) - (a?.temp ?? 0));
        forecastPrecip += Number(s?.precip ?? 0);
        totalPrecip += Number(a?.precip ?? 0);
    }

    const tempMae = round1(absTempSum / len);
    const isTempGood = tempMae <= TEMP_MAE_GOOD_THRESHOLD;

    // 예보와 실제를 같은 단위·같은 임계값으로 비교한다
    const hasRainForecast = forecastPrecip >= RAIN_TOTAL_MM_THRESHOLD;
    const hasRealRain = totalPrecip >= RAIN_TOTAL_MM_THRESHOLD;

    /** @type {'accurate'|'missed'|'false_alarm'} */
    let rainStatus = 'accurate';
    if (!hasRainForecast && hasRealRain) rainStatus = 'missed';
    else if (hasRainForecast && !hasRealRain) rainStatus = 'false_alarm';

    const tempLabel = isTempGood ? '예보가 꽤 정확했어요.' : '예보와 차이가 컸어요.';
    const rainLabel =
        rainStatus === 'accurate'
            ? (hasRealRain ? '예보대로 비가 내렸어요.' : '예보대로 맑았어요.')
            : rainStatus === 'missed'
                ? '예보에 없던 비가 내렸어요.'
                : '비 예보가 있었지만 실제로는 거의 오지 않았어요.';

    return {
        tempMae,
        forecastPrecip: round1(forecastPrecip),
        totalPrecip: round1(totalPrecip),
        isTempGood,
        rainStatus,
        rainLabel,
        tempLabel
    };
};
```

- [ ] **Step 4: Update the card to compare like with like**

`src/components/ForecastVerification.jsx`에서 강수 카드 좌측 항목을 바꾼다. 아래 블록을

```jsx
                        <div className="comp-item">
                            <span className="sub-label">최대 예보</span>
                            <span className="comp-val">{result.maxProb}%</span>
                        </div>
```

다음으로 교체한다:

```jsx
                        <div className="comp-item">
                            <span className="sub-label">예보</span>
                            <span className="comp-val">{result.forecastPrecip}mm</span>
                        </div>
```

같은 카드의 우측 항목(`실제 기록` / `{result.totalPrecip}mm`)과 나머지 렌더 로직은 변경하지 않는다.

- [ ] **Step 5: Run tests to verify they pass**

Run: `npx vitest run src/services/forecastVerification.test.js` → 전체 PASS.
Run: `npm run test:run` → 전체 PASS.
Run: `npx eslint src` → 에러 8건 (기준선 유지).
Run: `grep -rn "maxProb\|RAIN_FORECAST_PROB_THRESHOLD\|RAIN_ACTUAL_TOTAL_MM_THRESHOLD" src/` → 결과 없음 (남은 참조가 없는지 확인).

- [ ] **Step 6: Commit**

```bash
git add src/services/forecastVerification.js src/services/forecastVerification.test.js src/components/ForecastVerification.jsx
git commit -m "fix: verify rain against the forecast snapshot instead of the actuals"
```

---

### Task 4: 스냅샷 스키마 v2 + 린트 설정

이미 저장된 스냅샷은 절반값 `precip`을 담고 있다. 스키마 버전을 올려 폐기한다. 함께 `eslint.config.js`가 `android/` 빌드 산출물을 무시하게 해서 `npm run lint`를 다시 쓸 수 있게 만든다.

**Files:**
- Modify: `src/services/forecastSnapshotStore.js:2` (`SNAPSHOT_SCHEMA_VERSION`)
- Modify: `eslint.config.js:8` (`globalIgnores`)
- Test: `src/services/forecastSnapshotStore.test.js` (파일 끝, `describe('forecastSnapshotStore', ...)` 블록 안에 케이스 추가)

**Interfaces:**
- Consumes: 없음.
- Produces: 없음 (내부 상수와 빌드 설정 변경). `getSnapshot`·`readAll`의 시그니처와 동작은 그대로이며, 버전 검사 로직도 이미 존재하므로 코드 변경 없이 상수만 올린다.

- [ ] **Step 1: Write the failing tests**

`src/services/forecastSnapshotStore.test.js`에서 마지막 케이스(`omits source field when not provided (legacy call shape)`) 뒤, 블록을 닫는 `});` 앞에 추가한다:

```js
    it('writes snapshots at schema version 2', () => {
        writeSnapshotIfAbsent('37.57:126.98', '2026-08-24', '2026-08-25T09:00:00.000Z', [
            { displayTime: '00:00', temp: 25, prob: 10, precip: 0 }
        ]);
        const stored = JSON.parse(globalThis.localStorage.getItem('FORECAST_SNAPSHOTS_V1'));
        expect(stored.schemaVersion).toBe(2);
        expect(stored.items[0].schemaVersion).toBe(2);
    });

    it('ignores snapshots written under schema version 1', () => {
        // 절반값 precip을 담은 구버전 저장분을 직접 심는다
        globalThis.localStorage.setItem('FORECAST_SNAPSHOTS_V1', JSON.stringify({
            schemaVersion: 1,
            items: [{
                schemaVersion: 1,
                bucket: '37.57:126.98',
                dateKey: '2026-08-24',
                capturedAt: '2026-08-25T09:00:00.000Z',
                points: [{ displayTime: '00:00', temp: 25, prob: 10, precip: 4.4 }]
            }]
        }));
        expect(getSnapshot('37.57:126.98', '2026-08-24')).toBeNull();
    });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/services/forecastSnapshotStore.test.js`
Expected: FAIL — `writes snapshots at schema version 2`가 실패한다 (현재 1로 기록됨). `ignores snapshots written under schema version 1`은 현재도 통과할 수 있다 — 버전을 올린 뒤에도 통과해야 하는 회귀 가드로 유지한다.

- [ ] **Step 3: Bump the schema version**

`src/services/forecastSnapshotStore.js:2`:

```js
const SNAPSHOT_SCHEMA_VERSION = 2;
```

다른 변경은 없다. `readAll`(42행)과 `getSnapshot`(103행)의 버전 검사가 구버전을 자동으로 걸러낸다. localStorage 키 이름(`FORECAST_SNAPSHOTS_V1`)은 바꾸지 않는다 — 버전은 envelope 안의 필드로 관리한다.

- [ ] **Step 4: Ignore Android build output in lint**

`eslint.config.js`의 `globalIgnores` 줄을 바꾼다:

```js
  globalIgnores(['dist', 'android']),
```

- [ ] **Step 5: Run tests and lint to verify**

Run: `npx vitest run src/services/forecastSnapshotStore.test.js` → 전체 PASS.
Run: `npm run test:run` → 전체 PASS.
Run: `npm run lint` → **에러 8건** (`SmartTimeline.jsx` 6건, `WeatherGraph.jsx` 2건만 남는다. 334건의 `android/app/build/` 산출물 에러가 사라지는지 확인한다.)

- [ ] **Step 6: Commit**

```bash
git add src/services/forecastSnapshotStore.js src/services/forecastSnapshotStore.test.js eslint.config.js
git commit -m "chore: bump snapshot schema to v2 and stop linting Android build output"
```

---

### Task 5: 통합 확인 및 릴리스 빌드

네 태스크가 함께 동작하는지 실제 앱과 실제 API로 확인한 뒤 서명된 APK를 만든다.

**Files:**
- 소스 변경 없음. 빌드 산출물만 생성된다.

**Interfaces:**
- Consumes: Task 1-4의 모든 변경.
- Produces: `android/app/build/outputs/apk/release/app-release.apk` — 서명된 릴리스 APK.

- [ ] **Step 1: Verify the full gate set**

Run: `npm run test:run` → 전체 PASS.
Run: `npm run lint` → 에러 8건 (기준선).
Run: `npm run build` → 성공.

- [ ] **Step 2: Verify in the running app**

Run: `npm run dev`

브라우저에서 `http://localhost:5173/` 접속 후 확인한다:

1. DevTools → Application → Local Storage에서 `FORECAST_SNAPSHOTS_V1`을 삭제하고 새로고침한다.
2. "✔ 어제 예보 검증" 카드의 강수 항목이 **"예보 X mm → 실제 기록 Y mm"** 로 양쪽 다 mm 단위인지 확인한다 (이전에는 좌측이 `%`였다).
3. `FORECAST_SNAPSHOTS_V1`의 `schemaVersion`이 `2`이고 항목에 `source: 'previous_runs'`가 있는지 확인한다.
4. "오늘 | 주간" 탭 전환과 기온 정확도 카드가 이전과 동일하게 동작하는지 확인한다 (회귀 없음).
5. DevTools Console에 새로운 에러가 없는지 확인한다 (`Geolocation Error: CapacitorException: Not implemented on web.`는 웹에서 항상 나오는 기존 메시지이므로 무시한다).

확인이 끝나면 dev 서버를 종료한다.

- [ ] **Step 3: Build and sign the release APK**

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleRelease --no-daemon
```

Expected: `BUILD SUCCESSFUL`. 서명은 `android/keystore.properties`(gitignore 대상, 로컬에 존재)에서 읽는다.

- [ ] **Step 4: Verify the APK is signed**

```bash
"$LOCALAPPDATA/Android/Sdk/build-tools/36.1.0/apksigner.bat" verify --print-certs \
  android/app/build/outputs/apk/release/app-release.apk
```

Expected: `Signer #1 certificate DN: CN=jh.kang, OU=mindgolem, O=mindgolem, L=bundang, ST=seongnam, C=82`

- [ ] **Step 5: Confirm the fixes are in the bundle**

```bash
grep -c "forecastPrecip\|예보대로 비가 내렸어요" android/app/src/main/assets/public/assets/*.js
```

Expected: 1 이상 (번들이 최소화되어 변수명은 바뀌지만 한글 문자열은 남는다).

- [ ] **Step 6: Mark the plan complete and commit**

```bash
sed -i 's/^- \[ \] \*\*Step/- [x] **Step/' docs/superpowers/plans/2026-08-25-verification-precipitation-semantics.md
git add docs/superpowers/plans/2026-08-25-verification-precipitation-semantics.md
git commit -m "docs: mark verification precipitation plan as executed"
```
