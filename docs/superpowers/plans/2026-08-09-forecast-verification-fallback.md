# Forecast Verification Fallback (Previous Runs API) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 어제 앱을 열지 않아 로컬 예보 스냅샷이 없어도, Open-Meteo Previous Runs API로 "어제 시점 발표 예보"를 받아와 예보 검증 카드를 표시한다.

**Architecture:** 로컬 스냅샷(30분 해상도)을 우선 사용하고, 없을 때만 Previous Runs API(1시간 해상도)를 폴백으로 호출한다. 폴백 결과는 기존 스냅샷 저장소에 `source: 'previous_runs'`로 저장해 같은 날 재호출을 막는다. 해상도가 다른 두 경로는 검증 직전 정렬 어댑터로 통일한다.

**Tech Stack:** React 19 (hooks), Vitest, Open-Meteo Previous Runs API (무료, 키 없음), localStorage.

**Spec:** `docs/superpowers/specs/2026-08-09-forecast-verification-fallback-design.md`

## Global Constraints

- $0 원칙: 백엔드 서버 금지, 유료 API 키 금지. Open-Meteo 무료 엔드포인트만 사용.
- 검증은 부가 기능: 폴백 실패가 메인 날씨 표시를 절대 방해하지 않는다. 에러 UI 없음, `console.warn`만.
- 판정 임계값 변경 금지: 기온 MAE 2.0°, 강수확률 40%, 강수량 0.5mm (`src/services/forecastVerification.js` 상수).
- 스냅샷 스키마 버전(`SNAPSHOT_SCHEMA_VERSION = 1`)은 올리지 않는다 — `source`는 additive optional 필드.
- 테스트 실행 명령: `npx vitest run <파일>` (개별), `npm run test:run` (전체).
- 커밋 메시지는 기존 저장소 스타일(한 줄 요약, `feat:`/`fix:`/`docs:` 프리픽스)을 따른다.
- 주의: 이 저장소에는 사용자가 스테이징해 둔 무관한 파일들이 있다(`Codex_enhancement.md`, `android/*`, `package-lock.json`). 커밋 시 **반드시 파일을 명시적으로 지정**하고 `git add .`을 쓰지 않는다.

---

### Task 1: `previousForecastService` — Previous Runs API 호출 서비스

**Files:**
- Modify: `src/services/weatherService.js:137` (`const fetchWithTimeout` → `export const fetchWithTimeout`)
- Create: `src/services/previousForecastService.js`
- Test: `src/services/previousForecastService.test.js`

**Interfaces:**
- Consumes: `fetchWithTimeout(resource, options)` — `weatherService.js`에 이미 존재하는 8초 타임아웃 fetch 래퍼 (이 태스크에서 export로 전환).
- Produces: `fetchYesterdayForecast(lat: number, lon: number): Promise<{dateKey: string, points: Array<{displayTime: string, temp: number, prob: number, precip: number}>} | null>` — 어제 24개(1시간 간격) 포인트. 실패 시 null.

- [ ] **Step 1: Write the failing test**

`src/services/previousForecastService.test.js` 생성:

```js
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchYesterdayForecast } from './previousForecastService';

// past_days=1&forecast_days=1 응답: 앞 24개 = 어제, 뒤 24개 = 오늘
const makeHourly = () => {
    const time = [];
    for (const day of ['2026-08-08', '2026-08-09']) {
        for (let h = 0; h < 24; h++) {
            time.push(`${day}T${String(h).padStart(2, '0')}:00`);
        }
    }
    return {
        time,
        temperature_2m_previous_day1: Array(48).fill(25.4),
        precipitation_previous_day1: Array(48).fill(0),
        precipitation_probability_previous_day1: Array(48).fill(10)
    };
};

const mockFetch = (payload, ok = true) => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok, json: async () => payload });
};

afterEach(() => {
    vi.restoreAllMocks();
});

describe('fetchYesterdayForecast', () => {
    it('extracts yesterday as 24 hourly snapshot-shaped points', async () => {
        mockFetch({ hourly: makeHourly() });
        const result = await fetchYesterdayForecast(37.57, 126.98);
        expect(result.dateKey).toBe('2026-08-08');
        expect(result.points).toHaveLength(24);
        expect(result.points[0]).toEqual({ displayTime: '00:00', temp: 25, prob: 10, precip: 0 });
        expect(result.points[23].displayTime).toBe('23:00');
    });

    it('requests the previous-runs endpoint with previous_day1 variables', async () => {
        mockFetch({ hourly: makeHourly() });
        await fetchYesterdayForecast(37.57, 126.98);
        const url = globalThis.fetch.mock.calls[0][0];
        expect(url).toContain('previous-runs-api.open-meteo.com');
        expect(url).toContain('temperature_2m_previous_day1');
        expect(url).toContain('past_days=1');
    });

    it('returns null when hourly block is missing', async () => {
        mockFetch({});
        expect(await fetchYesterdayForecast(37.57, 126.98)).toBeNull();
    });

    it('returns null on non-ok HTTP response', async () => {
        mockFetch({ hourly: makeHourly() }, false);
        expect(await fetchYesterdayForecast(37.57, 126.98)).toBeNull();
    });

    it('returns null when a yesterday temperature is not a number', async () => {
        const hourly = makeHourly();
        hourly.temperature_2m_previous_day1[3] = null;
        mockFetch({ hourly });
        expect(await fetchYesterdayForecast(37.57, 126.98)).toBeNull();
    });

    it('returns null when fetch rejects (network error)', async () => {
        globalThis.fetch = vi.fn().mockRejectedValue(new Error('network down'));
        expect(await fetchYesterdayForecast(37.57, 126.98)).toBeNull();
    });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/services/previousForecastService.test.js`
Expected: FAIL — `previousForecastService.js` 모듈이 없어 import 에러.

- [ ] **Step 3: Export `fetchWithTimeout` and write the service**

`src/services/weatherService.js:137`에서 `const fetchWithTimeout = async (...)` 을 `export const fetchWithTimeout = async (...)` 으로 변경 (본문 수정 없음).

`src/services/previousForecastService.js` 생성:

```js
// 어제 시점에 발표됐던 예보 조회 (Open-Meteo Previous Runs API)
// 로컬 스냅샷이 없을 때 예보 검증의 폴백 데이터로 사용된다.
import { fetchWithTimeout } from './weatherService';

/**
 * @param {number} lat
 * @param {number} lon
 * @returns {Promise<{dateKey: string, points: Array<{displayTime:string, temp:number, prob:number, precip:number}>} | null>}
 */
export const fetchYesterdayForecast = async (lat, lon) => {
    const url = `https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m_previous_day1,precipitation_previous_day1,precipitation_probability_previous_day1&past_days=1&forecast_days=1&timezone=Asia%2FSeoul`;

    try {
        const response = await fetchWithTimeout(url);
        if (!response.ok) return null;
        const data = await response.json();

        const hourly = data?.hourly;
        if (!hourly || !Array.isArray(hourly.time) || hourly.time.length < 24) return null;
        const temps = hourly.temperature_2m_previous_day1;
        const precips = hourly.precipitation_previous_day1;
        const probs = hourly.precipitation_probability_previous_day1;
        if (![temps, precips, probs].every((arr) => Array.isArray(arr) && arr.length >= 24)) return null;

        // past_days=1 이므로 앞 24개 항목이 어제 (KST 고정)
        const dateKey = hourly.time[0].slice(0, 10);
        const points = [];
        for (let i = 0; i < 24; i++) {
            if (typeof temps[i] !== 'number' || !Number.isFinite(temps[i])) return null;
            points.push({
                displayTime: hourly.time[i].slice(11, 16),
                temp: Math.round(temps[i]),
                prob: Number(probs[i] ?? 0),
                precip: Number(precips[i] ?? 0)
            });
        }
        return { dateKey, points };
    } catch (error) {
        console.warn('Previous runs fetch failed:', error);
        return null;
    }
};
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/services/previousForecastService.test.js` → 전체 PASS.
Run: `npm run test:run` → 기존 테스트 회귀 없음 확인.

- [ ] **Step 5: Commit**

```bash
git add src/services/previousForecastService.js src/services/previousForecastService.test.js src/services/weatherService.js
git commit -m "feat: add Previous Runs API service for yesterday's forecast"
```

---

### Task 2: 스냅샷 저장소 `source` 필드 + 정렬 어댑터

**Files:**
- Modify: `src/services/forecastSnapshotStore.js:107-129` (`writeSnapshotIfAbsent`에 5번째 파라미터 `source` 추가)
- Modify: `src/services/forecastVerification.js` (`alignPointsForVerification` 추가)
- Test: `src/services/forecastSnapshotStore.test.js`, `src/services/forecastVerification.test.js` (기존 파일에 케이스 추가)

**Interfaces:**
- Consumes: 기존 `writeSnapshotIfAbsent(bucket, dateKey, capturedAt, points)`, `getSnapshot(bucket, dateKey)`.
- Produces:
  - `writeSnapshotIfAbsent(bucket, dateKey, capturedAt, points, source?)` — source가 truthy면 저장 항목에 `source` 필드 포함. 기존 4-인자 호출은 동작 불변.
  - `alignPointsForVerification(snapshotPoints, actualPoints): {snapshotPoints, actualPoints} | null` — 스냅샷이 1시간 해상도(길이 ≤ 24)면 actualPoints를 정시(`:00`) 항목만으로 필터. 30분 해상도면 무변형 통과. 배열이 아니면 null.

- [ ] **Step 1: Write the failing tests**

`src/services/forecastSnapshotStore.test.js`의 `describe('forecastSnapshotStore', ...)` 블록 안에 추가 (이 파일은 beforeEach에서 인메모리 localStorage를 주입함 — 기존 패턴 그대로 활용):

```js
    it('persists optional source field on fallback snapshots', () => {
        const points = [{ displayTime: '00:00', temp: 25, prob: 10, precip: 0 }];
        writeSnapshotIfAbsent('37.57:126.98', '2026-08-08', '2026-08-09T09:00:00.000Z', points, 'previous_runs');
        const snap = getSnapshot('37.57:126.98', '2026-08-08');
        expect(snap.source).toBe('previous_runs');
        expect(snap.points).toHaveLength(1);
    });

    it('omits source field when not provided (legacy call shape)', () => {
        const points = [{ displayTime: '00:00', temp: 25, prob: 10, precip: 0 }];
        writeSnapshotIfAbsent('37.57:126.98', '2026-08-07', '2026-08-08T09:00:00.000Z', points);
        const snap = getSnapshot('37.57:126.98', '2026-08-07');
        expect('source' in snap).toBe(false);
    });
```

`src/services/forecastVerification.test.js`에 describe 블록 추가 (import에 `alignPointsForVerification` 추가):

```js
describe('alignPointsForVerification', () => {
    const makePoints = (count, stepMinutes) => Array.from({ length: count }, (_, i) => {
        const mins = i * stepMinutes;
        const h = String(Math.floor(mins / 60)).padStart(2, '0');
        const m = String(mins % 60).padStart(2, '0');
        return { displayTime: `${h}:${m}`, temp: 20, prob: 0, precip: 0 };
    });

    it('passes 30-min snapshots through unchanged', () => {
        const result = alignPointsForVerification(makePoints(48, 30), makePoints(48, 30));
        expect(result.snapshotPoints).toHaveLength(48);
        expect(result.actualPoints).toHaveLength(48);
    });

    it('filters actuals to on-the-hour entries for hourly snapshots', () => {
        const result = alignPointsForVerification(makePoints(24, 60), makePoints(48, 30));
        expect(result.actualPoints).toHaveLength(24);
        expect(result.actualPoints.every((p) => p.displayTime.endsWith(':00'))).toBe(true);
    });

    it('returns null for non-array input', () => {
        expect(alignPointsForVerification(null, [])).toBeNull();
        expect(alignPointsForVerification([], undefined)).toBeNull();
    });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/services/forecastSnapshotStore.test.js src/services/forecastVerification.test.js`
Expected: FAIL — `source` 필드 없음, `alignPointsForVerification` export 없음.

- [ ] **Step 3: Implement**

`forecastSnapshotStore.js`의 `writeSnapshotIfAbsent`:

```js
export const writeSnapshotIfAbsent = (bucket, dateKey, capturedAt, points, source) => {
    if (!bucket || !dateKey || !capturedAt || !Array.isArray(points)) return;
    const items = readAll();
    const exists = items.some((it) => it?.bucket === bucket && it?.dateKey === dateKey);
    if (exists) return;

    /** @type {SnapshotPoint[]} */
    const mapped = points.map((p) => ({
        displayTime: p.displayTime,
        temp: p.temp,
        prob: p.prob,
        precip: p.precip ?? 0
    }));

    items.push({
        schemaVersion: SNAPSHOT_SCHEMA_VERSION,
        bucket,
        dateKey,
        capturedAt,
        points: mapped,
        ...(source ? { source } : {})
    });
    writeAll(items);
};
```

`forecastVerification.js` 끝에 추가:

```js
/**
 * 스냅샷과 실제 데이터의 해상도를 맞춘다.
 * 폴백 스냅샷(1시간, ≤24개)이면 실제 30분 데이터에서 정시 항목만 남긴다.
 * @param {Array<{displayTime:string}>} snapshotPoints
 * @param {Array<{displayTime:string}>} actualPoints
 * @returns {{snapshotPoints: Array, actualPoints: Array} | null}
 */
export const alignPointsForVerification = (snapshotPoints, actualPoints) => {
    if (!Array.isArray(snapshotPoints) || !Array.isArray(actualPoints)) return null;
    if (snapshotPoints.length > 24) {
        return { snapshotPoints, actualPoints };
    }
    const hourlyActuals = actualPoints.filter(
        (p) => typeof p?.displayTime === 'string' && p.displayTime.endsWith(':00')
    );
    return { snapshotPoints, actualPoints: hourlyActuals };
};
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/services/forecastSnapshotStore.test.js src/services/forecastVerification.test.js` → PASS.

- [ ] **Step 5: Commit**

```bash
git add src/services/forecastSnapshotStore.js src/services/forecastSnapshotStore.test.js src/services/forecastVerification.js src/services/forecastVerification.test.js
git commit -m "feat: snapshot source field and resolution-aligning adapter for verification"
```

---

### Task 3: `useForecastVerification` 훅 + App/컴포넌트 통합

**Files:**
- Create: `src/hooks/useForecastVerification.js`
- Modify: `src/App.jsx:11` (import 정리), `src/App.jsx:68-75` (`verificationSnapshot` useMemo 제거 → 훅 호출)
- Modify: `src/components/ForecastVerification.jsx:6-12` (검증 전 정렬 적용)

**Interfaces:**
- Consumes: Task 1의 `fetchYesterdayForecast`, Task 2의 `writeSnapshotIfAbsent(..., source)`와 `alignPointsForVerification`, 기존 `getSnapshot`/`makeLocationBucket`/`getDateKeyFromApiTime`/`shiftDateKey`.
- Produces: `useForecastVerification(weatherData): ForecastSnapshot | null` — App.jsx가 기존 `verificationSnapshot`과 동일한 방식으로 `<ForecastVerification snapshot={...}>`에 전달.

- [ ] **Step 1: Write the hook**

(참고: 이 저장소에는 컴포넌트/훅 테스트 인프라(@testing-library, jsdom)가 없다. 훅의 협력 로직은 Task 1·2의 서비스 단위 테스트로 커버되며, 이 태스크는 수동 검증(Step 4)으로 확인한다. 테스트 인프라 도입은 범위 외.)

`src/hooks/useForecastVerification.js` 생성:

```js
import { useEffect, useMemo, useState } from 'react';
import { getDateKeyFromApiTime, getSnapshot, makeLocationBucket, shiftDateKey, writeSnapshotIfAbsent } from '../services/forecastSnapshotStore';
import { fetchYesterdayForecast } from '../services/previousForecastService';

/**
 * 어제 예보 스냅샷을 반환한다.
 * 1) 로컬 스냅샷이 있으면 그대로 (30분 해상도)
 * 2) 없으면 Previous Runs API 폴백 → 스냅샷 저장소에 source와 함께 저장 (1시간 해상도)
 * 실패 시 null (검증 카드는 스냅샷 없음 상태로 동작).
 */
export const useForecastVerification = (weatherData) => {
    const [fallbackSnapshot, setFallbackSnapshot] = useState(null);

    const keys = useMemo(() => {
        if (!weatherData?.location || !weatherData?.current?.timeStr) return null;
        const bucket = makeLocationBucket(weatherData.location.lat, weatherData.location.lon);
        const todayKey = getDateKeyFromApiTime(weatherData.current.timeStr);
        const yesterdayKey = todayKey ? shiftDateKey(todayKey, -1) : null;
        if (!bucket || !yesterdayKey) return null;
        return { bucket, yesterdayKey, lat: weatherData.location.lat, lon: weatherData.location.lon };
    }, [weatherData]);

    const localSnapshot = useMemo(
        () => (keys ? getSnapshot(keys.bucket, keys.yesterdayKey) : null),
        [keys]
    );

    useEffect(() => {
        if (!keys || localSnapshot) return;
        let cancelled = false;
        (async () => {
            const result = await fetchYesterdayForecast(keys.lat, keys.lon);
            if (cancelled || !result) return;
            // KST 고정이므로 보통 일치하지만, 날짜가 어긋나면 잘못된 검증 대신 표시 안 함
            if (result.dateKey !== keys.yesterdayKey) return;
            writeSnapshotIfAbsent(keys.bucket, keys.yesterdayKey, new Date().toISOString(), result.points, 'previous_runs');
            setFallbackSnapshot(getSnapshot(keys.bucket, keys.yesterdayKey));
        })();
        return () => {
            cancelled = true;
        };
    }, [keys, localSnapshot]);

    return localSnapshot ?? fallbackSnapshot;
};
```

- [ ] **Step 2: Wire into App.jsx**

`src/App.jsx`:
- import 교체: 11행의 `import { getDateKeyFromApiTime, getSnapshot, makeLocationBucket, shiftDateKey } from './services/forecastSnapshotStore';` 를 삭제하고 `import { useForecastVerification } from './hooks/useForecastVerification';` 추가.
- 68-75행의 `verificationSnapshot` useMemo 전체를 다음 한 줄로 교체:

```js
    const verificationSnapshot = useForecastVerification(weatherData);
```

- 1행의 `useMemo` import는 `briefingMessage`가 계속 사용하므로 유지.
- `<ForecastVerification snapshot={verificationSnapshot} actualYesterday={...}>` 렌더 부분(154-157행)은 변경 없음.

- [ ] **Step 3: Apply alignment in ForecastVerification component**

`src/components/ForecastVerification.jsx` 상단 import에 `alignPointsForVerification` 추가하고 6-12행의 useMemo를 교체:

```js
import { alignPointsForVerification, computeVerification } from '../services/forecastVerification';

const ForecastVerification = ({ snapshot, actualYesterday }) => {
    const result = useMemo(() => {
        if (!snapshot?.points || !Array.isArray(actualYesterday) || actualYesterday.length === 0) return null;
        const aligned = alignPointsForVerification(snapshot.points, actualYesterday);
        if (!aligned) return null;
        return computeVerification({
            snapshotPoints: aligned.snapshotPoints,
            actualPoints: aligned.actualPoints
        });
    }, [actualYesterday, snapshot]);
```

나머지 렌더 로직은 변경 없음.

- [ ] **Step 4: Verify — lint, full tests, manual check**

Run: `npm run lint` → 에러 없음.
Run: `npm run test:run` → 전체 PASS.
Manual: `npm run dev` 실행 후 브라우저에서:
1. DevTools → Application → Local Storage에서 `FORECAST_SNAPSHOTS_V1` 삭제 (어제 앱 안 켠 상황 재현).
2. 새로고침 → "✔ 어제 예보 검증" 카드가 수치와 함께 표시되는지 확인 (폴백 동작).
3. Local Storage에서 `FORECAST_SNAPSHOTS_V1`에 `source: 'previous_runs'` 항목이 생겼는지 확인.
4. 다시 새로고침 → Network 탭에 previous-runs 호출이 **없는지** 확인 (저장된 폴백 재사용).

- [ ] **Step 5: Commit**

```bash
git add src/hooks/useForecastVerification.js src/App.jsx src/components/ForecastVerification.jsx
git commit -m "feat: forecast verification works without yesterday's app launch via Previous Runs fallback"
```
