# 주간 상세 — 1단계: 데이터 계층 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 주간 상세 화면이 필요로 하는 값 — 요일별 시간 기온과 6시간 강수 구간, 그리고 일교차 막대의 좌표 — 을 한 번의 API 요청과 순수 함수로 준비한다.

**Architecture:** 기존 daily 전용 호출에 `hourly`를 더해 한 번의 요청으로 168포인트를 받고, 각 날짜 객체에 `hourlyTemps`와 `precipBuckets`를 붙인다. 화면 좌표 계산은 `src/services/weeklyDetail.js`의 순수 함수로 분리해 vitest로 검증한다. 이 단계는 화면을 바꾸지 않는다.

**Tech Stack:** Vitest, Open-Meteo (무료, 키 없음).

**Spec:** `docs/superpowers/specs/2026-08-25-weekly-detail-and-timeline-design.md` (이 계획은 스펙의 "구현 단계" 표에서 1단계에 해당한다)

## Global Constraints

- $0 원칙: 백엔드 서버 금지, 유료 API 키 금지. **네트워크 호출 수를 늘리지 않는다** — 기존 daily 호출 하나에 `hourly` 파라미터를 더하는 것이 전부다.
- 이 단계는 **화면을 바꾸지 않는다.** 컴포넌트 파일을 수정하지 않는다.
- `fetchDailyForecast`의 기존 반환 필드(`dateKey`, `dayLabel`, `icon`, `condition`, `tempMax`, `tempMin`, `prob`)는 이름도 의미도 그대로 둔다. 필드를 더하기만 한다.
- 6시간 구간 라벨은 `['새벽', '오전', '오후', '밤']` 순서 고정. 각 구간의 값은 그 6시간의 **최댓값**이다(평균 아님).
- 구간 경계는 00–06, 06–12, 12–18, 18–24.
- 부가 기능 원칙: hourly가 없거나 짧으면 `hourlyTemps`·`precipBuckets`를 `null`로 두고 daily 부분은 정상 반환한다. 메인 날씨 표시를 막지 않는다. 에러 UI 없음.
- 테스트 실행: `npx vitest run <파일>` (개별), `npm run test:run` (전체).
- 린트 확인은 `npm run lint`. **기준선은 에러 2건** (`src/components/WeatherGraph.jsx`의 `react-hooks/rules-of-hooks`). 이 파일은 3단계에서 다루므로 이 계획에서는 건드리지 않는다. 2건보다 늘어나면 회귀다.
- 커밋 메시지는 한 줄 요약에 `feat:`/`fix:`/`docs:`/`chore:` 프리픽스. 커밋 시 파일을 명시적으로 지정하고 `git add .`을 쓰지 않는다.

---

### Task 1: `buildPrecipBuckets` — 6시간 강수 구간 집계

24개의 시간별 강수확률을 6시간씩 네 구간으로 묶는다. 각 구간은 그 시간대에 비를 만날 가능성을 묻는 값이므로 평균이 아니라 최댓값을 쓴다.

**Files:**
- Create: `src/services/weeklyDetail.js`
- Test: `src/services/weeklyDetail.test.js`

**Interfaces:**
- Consumes: 없음.
- Produces:
  - `BUCKET_LABELS` — `['새벽', '오전', '오후', '밤']` (export)
  - `buildPrecipBuckets(hourlyProbs)` → `Array<{label: string, prob: number}>` 길이 4, 또는 `null`. `hourlyProbs`가 배열이 아니거나 길이가 24 미만이면 `null`. Task 2의 `fetchDailyForecast`가 이것을 호출한다.

- [x] **Step 1: Write the failing tests**

`src/services/weeklyDetail.test.js` 생성:

```js
import { describe, expect, it } from 'vitest';
import { BUCKET_LABELS, buildPrecipBuckets } from './weeklyDetail';

// 0..23 이 순서대로 들어가면 구간 최댓값은 5, 11, 17, 23 이 된다
const ramp = () => Array.from({ length: 24 }, (_, h) => h);

describe('buildPrecipBuckets', () => {
    it('labels the four six-hour buckets in order', () => {
        expect(BUCKET_LABELS).toEqual(['새벽', '오전', '오후', '밤']);
        expect(buildPrecipBuckets(ramp()).map((b) => b.label)).toEqual(['새벽', '오전', '오후', '밤']);
    });

    it('takes the maximum within each bucket, not the average', () => {
        const result = buildPrecipBuckets(ramp());
        expect(result.map((b) => b.prob)).toEqual([5, 11, 17, 23]);
    });

    it('reports a spike even when the rest of the bucket is dry', () => {
        const probs = Array.from({ length: 24 }, () => 0);
        probs[15] = 90; // 오후 구간(12-18) 한복판
        const result = buildPrecipBuckets(probs);
        expect(result[2].prob).toBe(90);
        expect(result[0].prob).toBe(0);
        expect(result[3].prob).toBe(0);
    });

    it('rounds fractional probabilities', () => {
        const probs = Array.from({ length: 24 }, () => 0);
        probs[3] = 42.6;
        expect(buildPrecipBuckets(probs)[0].prob).toBe(43);
    });

    it('treats null entries as zero rather than breaking', () => {
        const probs = Array.from({ length: 24 }, () => null);
        probs[1] = 30;
        const result = buildPrecipBuckets(probs);
        expect(result[0].prob).toBe(30);
        expect(result[1].prob).toBe(0);
    });

    it('returns null without a full day of hours', () => {
        expect(buildPrecipBuckets(null)).toBeNull();
        expect(buildPrecipBuckets([])).toBeNull();
        expect(buildPrecipBuckets(Array.from({ length: 23 }, () => 0))).toBeNull();
    });
});
```

- [x] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/services/weeklyDetail.test.js`
Expected: FAIL — `weeklyDetail.js` 모듈이 없어 import 에러가 난다.

- [x] **Step 3: Implement**

`src/services/weeklyDetail.js` 생성:

```js
// 주간 상세 화면이 쓰는 계산들. 순수 함수라 vitest로 직접 검증된다.

/** 6시간 구간 라벨. 00-06, 06-12, 12-18, 18-24 순서에 대응한다. */
export const BUCKET_LABELS = ['새벽', '오전', '오후', '밤'];

const HOURS_PER_BUCKET = 6;

/**
 * 하루치 시간별 강수확률을 6시간 네 구간으로 묶는다.
 * 각 구간은 최댓값을 쓴다 — "그 시간대에 비를 만날 가능성"을 묻는 값이므로
 * 한 시간이라도 높으면 높게 잡아야 한다.
 * @param {Array<number|null>} hourlyProbs 길이 24 이상
 * @returns {Array<{label: string, prob: number}> | null}
 */
export const buildPrecipBuckets = (hourlyProbs) => {
    if (!Array.isArray(hourlyProbs) || hourlyProbs.length < 24) return null;

    return BUCKET_LABELS.map((label, bucket) => {
        let max = 0;
        for (let h = bucket * HOURS_PER_BUCKET; h < (bucket + 1) * HOURS_PER_BUCKET; h++) {
            const value = Number(hourlyProbs[h] ?? 0);
            if (Number.isFinite(value) && value > max) max = value;
        }
        return { label, prob: Math.round(max) };
    });
};
```

- [x] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/services/weeklyDetail.test.js` → 전체 PASS.
Run: `npm run test:run` → 전체 PASS.
Run: `npm run lint` → 에러 2건 (기준선 유지).

- [x] **Step 5: Commit**

```bash
git add src/services/weeklyDetail.js src/services/weeklyDetail.test.js
git commit -m "feat: aggregate hourly precipitation probability into six-hour buckets"
```

---

### Task 2: `fetchDailyForecast`에 시간별 데이터 합류

같은 요청에 `hourly`를 더해 7일치 시간별 기온과 강수확률을 함께 받고, 각 날짜에 그 날의 몫을 잘라 붙인다. 요청 수는 늘지 않는다.

**Files:**
- Modify: `src/services/weatherService.js:245` (URL), `src/services/weatherService.js:252-270` (검증과 반환 객체)
- Test: `src/services/weatherService.test.js` (기존 `describe('fetchDailyForecast', ...)` 블록 안에 케이스 추가)

**Interfaces:**
- Consumes: Task 1의 `buildPrecipBuckets(hourlyProbs)`.
- Produces: `fetchDailyForecast`가 반환하는 각 날짜 객체에 두 필드가 추가된다. 2·3단계의 주간 탭과 그래프가 이것을 소비한다.
  - `hourlyTemps: number[] | null` — 그 날 00시부터 23시까지 24개, 소수 1자리 반올림
  - `precipBuckets: Array<{label: string, prob: number}> | null` — 길이 4

- [x] **Step 1: Write the failing tests**

`src/services/weatherService.test.js`의 `describe('fetchDailyForecast', ...)` 블록 안, 마지막 케이스 뒤이자 블록을 닫는 `});` 앞에 추가한다. (이 블록에는 이미 `makeDaily`와 `mockFetch` 헬퍼가 정의돼 있으므로 그대로 쓴다.)

```js
    // 7일 x 24시간. 기온은 0..167 이라 잘라낸 구간을 인덱스로 확인할 수 있고,
    // 확률은 매일 0..23 이 반복돼 구간 최댓값이 5, 11, 17, 23 으로 고정된다.
    const makeHourly = () => ({
        time: Array.from({ length: 168 }, (_, i) => `h${i}`),
        temperature_2m: Array.from({ length: 168 }, (_, i) => i),
        precipitation_probability: Array.from({ length: 168 }, (_, i) => i % 24)
    });

    it('requests hourly temperature and precipitation probability in the same call', async () => {
        mockFetch({ daily: makeDaily(), hourly: makeHourly() });
        await fetchDailyForecast(37.57, 126.98);
        const url = globalThis.fetch.mock.calls[0][0];

        expect(url).toContain('hourly=temperature_2m,precipitation_probability');
        // 요청은 여전히 한 번뿐이다
        expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    });

    it('slices each day its own 24 hours of temperature', async () => {
        mockFetch({ daily: makeDaily(), hourly: makeHourly() });
        const result = await fetchDailyForecast(37.57, 126.98);

        expect(result[0].hourlyTemps).toHaveLength(24);
        expect(result[0].hourlyTemps[0]).toBe(0);
        expect(result[0].hourlyTemps[23]).toBe(23);
        // 둘째 날은 인덱스 24부터
        expect(result[1].hourlyTemps[0]).toBe(24);
        expect(result[6].hourlyTemps[23]).toBe(167);
    });

    it('rounds hourly temperatures to one decimal', async () => {
        const hourly = makeHourly();
        hourly.temperature_2m = Array.from({ length: 168 }, () => 21.4567);
        mockFetch({ daily: makeDaily(), hourly });
        const result = await fetchDailyForecast(37.57, 126.98);

        expect(result[0].hourlyTemps[0]).toBe(21.5);
    });

    it('attaches six-hour precipitation buckets to each day', async () => {
        mockFetch({ daily: makeDaily(), hourly: makeHourly() });
        const result = await fetchDailyForecast(37.57, 126.98);

        expect(result[0].precipBuckets).toHaveLength(4);
        expect(result[0].precipBuckets.map((b) => b.label)).toEqual(['새벽', '오전', '오후', '밤']);
        expect(result[0].precipBuckets.map((b) => b.prob)).toEqual([5, 11, 17, 23]);
        expect(result[3].precipBuckets.map((b) => b.prob)).toEqual([5, 11, 17, 23]);
    });

    it('keeps the daily fields untouched when hourly is present', async () => {
        mockFetch({ daily: makeDaily(), hourly: makeHourly() });
        const result = await fetchDailyForecast(37.57, 126.98);

        expect(result[0].dayLabel).toBe('오늘');
        expect(result[0].tempMax).toBe(33);
        expect(result[0].tempMin).toBe(25);
        expect(result[0].prob).toBe(10);
        expect(result[0].icon).toBe('Sun');
    });

    it('returns null hourly fields when the hourly block is missing', async () => {
        mockFetch({ daily: makeDaily() });
        const result = await fetchDailyForecast(37.57, 126.98);

        expect(result).toHaveLength(7);
        expect(result[0].hourlyTemps).toBeNull();
        expect(result[0].precipBuckets).toBeNull();
        // daily 부분은 정상이어야 한다
        expect(result[0].tempMax).toBe(33);
    });

    it('returns null hourly fields when the hourly block is too short', async () => {
        const hourly = makeHourly();
        hourly.temperature_2m = hourly.temperature_2m.slice(0, 100);
        mockFetch({ daily: makeDaily(), hourly });
        const result = await fetchDailyForecast(37.57, 126.98);

        expect(result[0].hourlyTemps).toBeNull();
        expect(result[0].precipBuckets).toBeNull();
        expect(result[0].tempMax).toBe(33);
    });
```

- [x] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/services/weatherService.test.js`
Expected: FAIL — URL에 `hourly=`가 없고, 반환 객체에 `hourlyTemps`·`precipBuckets`가 없어 `undefined`가 나온다. 마지막 두 케이스(누락·짧음)는 `undefined`가 `null`이 아니므로 역시 실패한다.

- [x] **Step 3: Import the bucket builder**

`src/services/weatherService.js` 파일 맨 위, 기존 import가 없다면 첫 줄에 추가한다:

```js
import { buildPrecipBuckets } from './weeklyDetail';
```

- [x] **Step 4: Add hourly to the request URL**

`src/services/weatherService.js:245`의 URL을 교체한다. `daily=`와 `timezone=` 사이에 `hourly=`를 넣는다:

```js
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&hourly=temperature_2m,precipitation_probability&timezone=Asia%2FSeoul&forecast_days=7`;
```

- [x] **Step 5: Attach the per-day slices**

`src/services/weatherService.js`에서 `sameLength` 검사 뒤(256행 다음)에 hourly 검증을 추가한다:

```js
        // 시간별 블록은 선택 사항이다. 없거나 짧으면 daily 부분만 정상 반환한다.
        const hourly = data?.hourly;
        const expectedHours = daily.time.length * 24;
        const hasHourly =
            Boolean(hourly) &&
            Array.isArray(hourly.temperature_2m) &&
            hourly.temperature_2m.length >= expectedHours &&
            Array.isArray(hourly.precipitation_probability) &&
            hourly.precipitation_probability.length >= expectedHours;
```

그리고 반환 객체(261-269행)에 두 필드를 더한다. 기존 필드는 그대로 둔다:

```js
        return daily.time.map((dateKey, i) => {
            const info = getWeatherDescription(weather_code[i]);
            const dayIdx = new Date(`${dateKey}T00:00:00`).getDay();
            const start = i * 24;
            return {
                dateKey,
                dayLabel: i === 0 ? '오늘' : DAY_LABELS[dayIdx],
                icon: info.icon,
                condition: info.description,
                tempMax: Math.round(temperature_2m_max[i]),
                tempMin: Math.round(temperature_2m_min[i]),
                prob: Number(precipitation_probability_max?.[i] ?? 0),
                hourlyTemps: hasHourly
                    ? hourly.temperature_2m.slice(start, start + 24).map((t) => Math.round(Number(t) * 10) / 10)
                    : null,
                precipBuckets: hasHourly
                    ? buildPrecipBuckets(hourly.precipitation_probability.slice(start, start + 24))
                    : null
            };
        });
```

- [x] **Step 6: Run tests to verify they pass**

Run: `npx vitest run src/services/weatherService.test.js` → 전체 PASS.
Run: `npm run test:run` → 전체 PASS (기존 주간 예보·검증 테스트에 회귀 없음).
Run: `npm run lint` → 에러 2건 (기준선 유지).

- [x] **Step 7: Verify against the live API**

목 데이터만으로는 실제 응답 모양을 확인할 수 없다. 실제 호출로 한 번 확인한다:

```bash
curl -s "https://api.open-meteo.com/v1/forecast?latitude=37.57&longitude=126.98&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&hourly=temperature_2m,precipitation_probability&timezone=Asia%2FSeoul&forecast_days=7" \
  -o /tmp/live.json -w "size=%{size_download}\n"
node -e "
const d = require('/tmp/live.json');
console.log('daily 길이 :', d.daily.time.length);
console.log('hourly 길이:', d.hourly.time.length, '(168이어야 함)');
console.log('temp nulls :', d.hourly.temperature_2m.filter(v => v === null).length);
console.log('prob nulls :', d.hourly.precipitation_probability.filter(v => v === null).length);
"
```

Expected: `daily 길이 7`, `hourly 길이 168`, null 0개, 응답 크기 6KB 미만.

- [x] **Step 8: Commit**

```bash
git add src/services/weatherService.js src/services/weatherService.test.js
git commit -m "feat: fetch hourly detail alongside the daily forecast in one request"
```

---

### Task 3: `buildRangeAxis` — 일교차 막대 좌표

한 주 전체가 공통 온도축을 쓰도록 각 날의 막대 위치와 폭을 백분율로 계산한다. 막대 폭이 곧 그 날의 일교차이므로 세로로 훑으면 어느 날 일교차가 큰지 보인다.

**Files:**
- Modify: `src/services/weeklyDetail.js` (파일 끝에 함수 추가)
- Test: `src/services/weeklyDetail.test.js` (파일 끝에 describe 블록 추가)

**Interfaces:**
- Consumes: 없음.
- Produces: `buildRangeAxis(days)` → `{domainMin: number, domainMax: number, bars: Array<{left: number, width: number}>} | null`. `bars`는 입력 `days`와 같은 순서·같은 길이다. 2단계의 `WeeklyForecast`가 이것을 소비한다.

- [x] **Step 1: Write the failing tests**

`src/services/weeklyDetail.test.js` 파일 끝에 추가한다 (파일 맨 위 import에 `buildRangeAxis`를 더한다):

```js
describe('buildRangeAxis', () => {
    const day = (tempMin, tempMax) => ({ tempMin, tempMax });

    // 2026-08-25 서울 실측 (여름). 목업의 하드코딩 축은 이 주에서 7일 중 4일이 넘쳤다.
    const SUMMER = [
        day(23.8, 30.2), day(23.9, 30.1), day(23.3, 28.9), day(23.7, 28.9),
        day(24.0, 27.4), day(22.0, 26.5), day(19.9, 28.0)
    ];
    // 2026-01-10~16 서울 실측 (겨울). 목업 축에서는 전부 화면 왼쪽 밖이었다.
    const WINTER = [
        day(-5.0, 4.1), day(-9.5, -5.0), day(-10.7, 0.3), day(-8.5, 1.0),
        day(-10.6, -0.4), day(-1.4, 7.2), day(-1.7, 6.2)
    ];

    const allInside = (axis) => axis.bars.every((b) => b.left >= 0 && b.left + b.width <= 100 + 1e-9);

    it('derives the domain from the week, padded by a degree on each side', () => {
        const axis = buildRangeAxis(SUMMER);
        expect(axis.domainMin).toBe(18); // floor(19.9) - 1
        expect(axis.domainMax).toBe(32); // ceil(30.2) + 1
    });

    it('keeps every summer bar inside the track', () => {
        expect(allInside(buildRangeAxis(SUMMER))).toBe(true);
    });

    it('keeps every winter bar inside the track', () => {
        const axis = buildRangeAxis(WINTER);
        expect(axis.domainMin).toBe(-12);
        expect(axis.domainMax).toBe(9);
        expect(allInside(axis)).toBe(true);
    });

    it('makes the widest bar the day with the largest swing', () => {
        const axis = buildRangeAxis(SUMMER);
        const widest = axis.bars.indexOf(axis.bars.reduce((a, b) => (b.width > a.width ? b : a)));
        // 8/31: 19.9~28.0 = 8.1° 로 이 주에서 가장 큼
        expect(widest).toBe(6);
    });

    it('returns one bar per day, in order', () => {
        expect(buildRangeAxis(SUMMER).bars).toHaveLength(7);
    });

    it('still shows a visible bar when a day has no swing at all', () => {
        const axis = buildRangeAxis([day(20, 20), day(15, 25)]);
        expect(axis.bars[0].width).toBeGreaterThan(0);
        expect(allInside(axis)).toBe(true);
    });

    it('handles a week where every day is identical', () => {
        const axis = buildRangeAxis([day(20, 20), day(20, 20)]);
        expect(Number.isFinite(axis.bars[0].left)).toBe(true);
        expect(Number.isFinite(axis.bars[0].width)).toBe(true);
        expect(allInside(axis)).toBe(true);
    });

    it('returns null for unusable input', () => {
        expect(buildRangeAxis(null)).toBeNull();
        expect(buildRangeAxis([])).toBeNull();
        expect(buildRangeAxis([{ tempMin: null, tempMax: 20 }])).toBeNull();
    });
});
```

- [x] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/services/weeklyDetail.test.js`
Expected: FAIL — `buildRangeAxis`가 export되지 않아 `is not a function` 에러가 난다.

- [x] **Step 3: Implement**

`src/services/weeklyDetail.js` 파일 끝에 추가한다:

```js
/** 아무리 일교차가 0이어도 막대가 보이도록 하는 최소 폭 (%) */
const MIN_BAR_WIDTH = 2;

/**
 * 한 주의 최저~최고를 공통 축으로 삼아 각 날의 막대 좌표를 낸다.
 * 막대 폭이 그 날의 일교차이므로, 세로로 훑으면 일교차가 큰 날이 보인다.
 * 축을 고정값으로 두면 겨울에 전부 화면 밖으로 나가므로 매번 계산한다.
 * @param {Array<{tempMin: number, tempMax: number}>} days
 * @returns {{domainMin: number, domainMax: number, bars: Array<{left: number, width: number}>} | null}
 */
export const buildRangeAxis = (days) => {
    if (!Array.isArray(days) || days.length === 0) return null;

    const mins = days.map((d) => Number(d?.tempMin));
    const maxs = days.map((d) => Number(d?.tempMax));
    if (![...mins, ...maxs].every(Number.isFinite)) return null;

    // 양쪽 1°씩 여유를 둔다. 이 여유 때문에 span은 언제나 2 이상이라 0으로 나눌 일이 없다.
    const domainMin = Math.floor(Math.min(...mins)) - 1;
    const domainMax = Math.ceil(Math.max(...maxs)) + 1;
    const span = domainMax - domainMin;

    const bars = days.map((_, i) => {
        const width = Math.max(MIN_BAR_WIDTH, ((maxs[i] - mins[i]) / span) * 100);
        const left = Math.min(((mins[i] - domainMin) / span) * 100, 100 - width);
        return { left, width };
    });

    return { domainMin, domainMax, bars };
};
```

- [x] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/services/weeklyDetail.test.js` → 전체 PASS.
Run: `npm run test:run` → 전체 PASS.
Run: `npm run lint` → 에러 2건 (기준선 유지).

- [x] **Step 5: Commit**

```bash
git add src/services/weeklyDetail.js src/services/weeklyDetail.test.js
git commit -m "feat: compute a shared temperature axis for the weekly range bars"
```

---

### Task 4: 실제 데이터로 1단계 마무리 확인

화면 변화가 없는 단계이므로, 실제 API 응답이 계획대로 흘러 나오는지 한 번 확인하고 끝낸다.

**Files:**
- 소스 변경 없음.

**Interfaces:**
- Consumes: Task 1-3의 모든 결과.
- Produces: 없음.

- [x] **Step 1: Verify the gates**

Run: `npm run test:run` → 전체 PASS.
Run: `npm run lint` → 에러 2건 (기준선).
Run: `npm run build` → 성공.

- [x] **Step 2: Run the real pipeline end to end**

목 데이터가 아니라 실제 응답으로 두 파생 필드가 만들어지는지 확인한다. 임시 테스트 파일을 만들어 실행하고 지운다:

```bash
cat > src/services/__live_tmp.test.js <<'EOF'
import { describe, expect, it } from 'vitest';
import { fetchDailyForecast } from './weatherService';
import { buildRangeAxis } from './weeklyDetail';

describe('LIVE: weekly data layer', () => {
    it('produces hourly temps, buckets and an axis from the real API', async () => {
        const days = await fetchDailyForecast(37.5665, 126.978);
        expect(days).toHaveLength(7);

        console.log('요일       최저~최고    구간(새벽/오전/오후/밤)   시간기온 개수');
        days.forEach((d) => {
            console.log(
                `${d.dayLabel.padEnd(4)} ${String(d.tempMin).padStart(4)}~${String(d.tempMax).padStart(4)}°   ` +
                d.precipBuckets.map((b) => String(b.prob).padStart(3) + '%').join(' ') +
                `   ${d.hourlyTemps.length}`
            );
        });

        days.forEach((d) => {
            expect(d.hourlyTemps).toHaveLength(24);
            expect(d.precipBuckets).toHaveLength(4);
        });

        const axis = buildRangeAxis(days);
        console.log(`공통축 ${axis.domainMin}° ~ ${axis.domainMax}°`);
        axis.bars.forEach((b, i) => {
            console.log(`  ${days[i].dayLabel.padEnd(4)} left=${b.left.toFixed(1)}% width=${b.width.toFixed(1)}%`);
            expect(b.left).toBeGreaterThanOrEqual(0);
            expect(b.left + b.width).toBeLessThanOrEqual(100.000001);
        });
    }, 30000);
});
EOF
npx vitest run src/services/__live_tmp.test.js
rm src/services/__live_tmp.test.js
```

Expected: 7일 모두 `hourlyTemps` 24개·`precipBuckets` 4개, 모든 막대가 트랙 안. 확인 후 임시 파일을 반드시 지운다.

- [x] **Step 3: Confirm the temp file is gone and the suite is clean**

Run: `git status --short` → `src/services/__live_tmp.test.js`가 보이지 않아야 한다.
Run: `npm run test:run` → 전체 PASS.

- [x] **Step 4: Mark the plan complete and commit**

```bash
sed -i 's/^- \[ \] \*\*Step/- [x] **Step/' docs/superpowers/plans/2026-08-25-weekly-data-layer.md
git add docs/superpowers/plans/2026-08-25-weekly-data-layer.md
git commit -m "docs: mark the weekly data layer plan as executed"
```
