# 주간 상세 — 3단계: 그래프와 30분 스트립 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 그래프를 두 계열을 받는 범용 컴포넌트로 바꾸고 격자·축 라벨·고정 판독부·차이값을 더한 뒤, 주간 펼침에 기온 비교 그래프를 붙이고 오늘 탭에 30분 스트립을 놓는다.

**Architecture:** 어떤 두 계열을 비교할지는 `weeklyDetail.js`의 순수 함수가 정하고, `WeatherGraph`는 받은 계열을 그리기만 한다. 해상도(48포인트 vs 24포인트)는 계열 길이에서 나오므로 컴포넌트가 알 필요가 없다. 30분 스트립은 이미 있는 `todayByHalfHour`를 그대로 읽는다.

**Tech Stack:** React 19, Vitest, lucide-react.

**Spec:** `docs/superpowers/specs/2026-08-25-weekly-detail-and-timeline-design.md` (스펙 "구현 단계" 표의 3단계)

## Global Constraints

- $0 원칙: **새 네트워크 호출을 추가하지 않는다.** 필요한 값은 모두 `weatherData`에 있다.
- 1·2단계가 만든 `buildPrecipBuckets`·`buildRangeAxis`와 `fetchDailyForecast`의 동작은 **바꾸지 않는다.** `weeklyDetail.js`에는 함수를 더하기만 한다.
- **훅은 컴포넌트 최상단에, early return보다 먼저 호출한다.** 저장소에 남은 린트 에러 2건이 정확히 그 실수이며, 이 단계에서 없애는 것이 목표다.
- 그래프는 계열이 **정확히 두 개**일 때만 그린다. 그보다 적으면 `null`을 반환한다.
- 오늘 탭의 그래프는 **현재 위치(브리핑 카드 안)를 유지한다.** 밖으로 꺼내지 않는다.
- 30분 스트립은 **하루 전체(48칸)** 를 담고 현재 시각으로 스크롤한다. "지금부터 자정까지"로 자르지 않는다 — 밤에 비어버려 `SmartTimeline`에서 이미 고친 문제를 되풀이하게 된다.
- 부가 기능 원칙: 데이터가 없으면 해당 영역을 렌더하지 않는다. 에러 UI 없음. 메인 날씨 표시를 막지 않는다.
- 테스트 실행: `npx vitest run <파일>` (개별), `npm run test:run` (전체). **시작 기준선은 87개 통과**다.
- 린트는 `npm run lint`. **시작 기준선은 에러 2건**(`src/components/WeatherGraph.jsx`). Task 2에서 0건이 되고, 그 뒤로는 **0건이 기준선**이다.
- 커밋 메시지는 한 줄 요약에 `feat:`/`fix:`/`docs:`/`chore:` 프리픽스. 커밋 시 파일을 명시적으로 지정하고 `git add .`을 쓰지 않는다.
- 저장소에 컴포넌트 테스트 인프라(@testing-library, jsdom)가 없다. 순수 함수는 vitest로, 화면은 **실제 브라우저 DOM 측정**으로 검증한다. 이 세션에서 좁은 폭 레이아웃이 두 번 깨졌고 두 번 다 측정이 잡았다.

## 소비하는 인터페이스 (1·2단계에서 이미 존재)

```js
// weatherData.dailyForecast 의 각 원소
// { dateKey, dayLabel, icon, condition, tempMax, tempMin, prob,
//   hourlyTemps: number[24] | null, precipBuckets: [{label, prob}] x4 | null }

// weatherData.todayByHalfHour / yesterdayByHalfHour 의 각 원소 (48개)
// { fullTime, displayTime, temp, feelsLike, prob, precip, wind, icon, condition }
//   displayTime 은 "HH:MM" 이고 00:00 부터 23:30 까지 30분 간격이다.

// App.jsx
// currentHourIndex = weatherData.currentLocHour * 2   (todayByHalfHour 기준 인덱스)
```

---

### Task 1: `buildComparisonSeries` — 무엇과 무엇을 비교할지 정하는 함수

주간 행을 펼쳤을 때 그래프가 어떤 두 계열을 그릴지 결정한다. 오늘 행에는 "선택한 요일"이 없으므로 어제와 비교한다. 색과 선 모양은 표현이므로 여기서 정하지 않는다 — 컴포넌트가 첫 계열을 주 색, 둘째 계열을 점선으로 그린다.

**Files:**
- Modify: `src/services/weeklyDetail.js` (파일 끝에 함수 추가)
- Test: `src/services/weeklyDetail.test.js` (파일 끝에 describe 블록 추가)

**Interfaces:**
- Consumes: 없음.
- Produces: `buildComparisonSeries({ days, index, todayByHalfHour, yesterdayByHalfHour })` →
  `{ series: [{key: string, label: string, points: number[]}, {…}], timeLabels: string[] } | null`.
  `series`는 항상 길이 2이고 두 `points`의 길이가 같다. `timeLabels`도 같은 길이다. Task 3의 `WeeklyForecast`가 이것을 `WeatherGraph`에 넘긴다.

- [ ] **Step 1: Write the failing tests**

`src/services/weeklyDetail.test.js` 파일 끝에 추가한다 (맨 위 import에 `buildComparisonSeries`를 더한다):

```js
describe('buildComparisonSeries', () => {
    const halfHour = (count, base) =>
        Array.from({ length: count }, (_, i) => ({
            displayTime: `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`,
            temp: base + i
        }));

    const week = () => [
        { dateKey: '2026-08-26', dayLabel: '오늘', hourlyTemps: Array.from({ length: 24 }, (_, h) => 20 + h) },
        { dateKey: '2026-08-27', dayLabel: '목', hourlyTemps: Array.from({ length: 24 }, (_, h) => 10 + h) },
        { dateKey: '2026-08-28', dayLabel: '금', hourlyTemps: null }
    ];

    it('compares today against yesterday for the first row', () => {
        const result = buildComparisonSeries({
            days: week(),
            index: 0,
            todayByHalfHour: halfHour(48, 20),
            yesterdayByHalfHour: halfHour(48, 15)
        });

        expect(result.series).toHaveLength(2);
        expect(result.series[0].label).toBe('오늘');
        expect(result.series[1].label).toBe('어제');
        expect(result.series[0].points).toHaveLength(48);
        expect(result.series[1].points).toHaveLength(48);
        expect(result.series[0].points[0]).toBe(20);
        expect(result.series[1].points[0]).toBe(15);
        expect(result.timeLabels[0]).toBe('00:00');
        expect(result.timeLabels[47]).toBe('23:30');
    });

    it('compares today against the chosen day for any other row', () => {
        const result = buildComparisonSeries({
            days: week(),
            index: 1,
            todayByHalfHour: halfHour(48, 20),
            yesterdayByHalfHour: halfHour(48, 15)
        });

        expect(result.series[0].label).toBe('오늘');
        expect(result.series[1].label).toBe('목');
        expect(result.series[0].points).toHaveLength(24);
        expect(result.series[1].points).toHaveLength(24);
        expect(result.series[0].points[0]).toBe(20); // days[0].hourlyTemps
        expect(result.series[1].points[0]).toBe(10); // days[1].hourlyTemps
        expect(result.timeLabels).toHaveLength(24);
        expect(result.timeLabels[0]).toBe('00:00');
        expect(result.timeLabels[23]).toBe('23:00');
    });

    it('uses the shorter length when the two half-hour arrays disagree', () => {
        const result = buildComparisonSeries({
            days: week(),
            index: 0,
            todayByHalfHour: halfHour(48, 20),
            yesterdayByHalfHour: halfHour(30, 15)
        });

        expect(result.series[0].points).toHaveLength(30);
        expect(result.series[1].points).toHaveLength(30);
        expect(result.timeLabels).toHaveLength(30);
    });

    it('returns null when the chosen day has no hourly temperatures', () => {
        expect(
            buildComparisonSeries({
                days: week(),
                index: 2,
                todayByHalfHour: halfHour(48, 20),
                yesterdayByHalfHour: halfHour(48, 15)
            })
        ).toBeNull();
    });

    it('returns null when yesterday is missing on the first row', () => {
        expect(
            buildComparisonSeries({
                days: week(),
                index: 0,
                todayByHalfHour: halfHour(48, 20),
                yesterdayByHalfHour: null
            })
        ).toBeNull();
    });

    it('returns null for an index that is not in the week', () => {
        expect(
            buildComparisonSeries({
                days: week(),
                index: 9,
                todayByHalfHour: halfHour(48, 20),
                yesterdayByHalfHour: halfHour(48, 15)
            })
        ).toBeNull();
        expect(
            buildComparisonSeries({ days: null, index: 0, todayByHalfHour: [], yesterdayByHalfHour: [] })
        ).toBeNull();
    });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/services/weeklyDetail.test.js`
Expected: FAIL — `buildComparisonSeries`가 export되지 않아 `is not a function` 에러가 난다.

- [ ] **Step 3: Implement**

`src/services/weeklyDetail.js` 파일 끝에 추가한다:

```js
/**
 * 주간 행을 펼쳤을 때 그래프가 그릴 두 계열을 고른다.
 * 오늘 행에는 "선택한 요일"이 없으므로 어제와 비교한다 — 이 앱의 정체성이기도 하고
 * 그 데이터는 이미 받아와 있다.
 * 색과 선 모양은 표현이라 여기서 정하지 않는다.
 * @param {{
 *   days: Array<{dateKey: string, dayLabel: string, hourlyTemps: number[]|null}>,
 *   index: number,
 *   todayByHalfHour: Array<{displayTime: string, temp: number}>,
 *   yesterdayByHalfHour: Array<{displayTime: string, temp: number}>
 * }} args
 * @returns {{series: Array<{key: string, label: string, points: number[]}>, timeLabels: string[]} | null}
 */
export const buildComparisonSeries = ({ days, index, todayByHalfHour, yesterdayByHalfHour }) => {
    if (!Array.isArray(days) || !days[index]) return null;

    if (index === 0) {
        if (!Array.isArray(todayByHalfHour) || !Array.isArray(yesterdayByHalfHour)) return null;
        const len = Math.min(todayByHalfHour.length, yesterdayByHalfHour.length);
        if (len === 0) return null;
        return {
            series: [
                { key: 'today', label: '오늘', points: todayByHalfHour.slice(0, len).map((p) => Number(p?.temp ?? 0)) },
                { key: 'yesterday', label: '어제', points: yesterdayByHalfHour.slice(0, len).map((p) => Number(p?.temp ?? 0)) }
            ],
            timeLabels: todayByHalfHour.slice(0, len).map((p) => String(p?.displayTime ?? ''))
        };
    }

    const todayTemps = days[0]?.hourlyTemps;
    const otherTemps = days[index]?.hourlyTemps;
    if (!Array.isArray(todayTemps) || !Array.isArray(otherTemps)) return null;
    const len = Math.min(todayTemps.length, otherTemps.length);
    if (len === 0) return null;

    return {
        series: [
            { key: 'today', label: '오늘', points: todayTemps.slice(0, len) },
            { key: days[index].dateKey, label: days[index].dayLabel, points: otherTemps.slice(0, len) }
        ],
        timeLabels: Array.from({ length: len }, (_, h) => `${String(h).padStart(2, '0')}:00`)
    };
};
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/services/weeklyDetail.test.js` → 전체 PASS.
Run: `npm run test:run` → 전체 PASS (87 + 6 = **93개**).
Run: `npm run lint` → 에러 2건 (아직 기준선 — Task 2에서 없앤다).

- [ ] **Step 5: Commit**

```bash
git add src/services/weeklyDetail.js src/services/weeklyDetail.test.js
git commit -m "feat: choose which two temperature series a weekly row compares"
```

---

### Task 2: `WeatherGraph` 범용화와 개선

두 배열(`today`/`yesterday`)만 받던 것을 계열 배열을 받도록 바꾼다. 포인트 개수를 계열에서 읽으므로 48이든 24든 같은 코드로 그려진다. 함께 격자선·축 라벨·고정 판독부·차이값·면적을 더하고, 훅을 early return 앞으로 올려 남아 있던 린트 에러 2건을 없앤다.

**Files:**
- Modify: `src/components/WeatherGraph.jsx` (전체 교체)
- Modify: `src/App.jsx:137-141` (그래프 호출부를 새 인터페이스로)
- Modify: `src/App.css` (판독부 스타일 추가)

**Interfaces:**
- Consumes: Task 1의 `buildComparisonSeries` 결과 모양 (`series`, `timeLabels`).
- Produces:
  ```jsx
  <WeatherGraph
      series={[{key, label, points: number[]}, {key, label, points: number[]}]}
      timeLabels={string[]}
      markerIndex={number | null}   // 현재 시각 세로선. null이면 그리지 않는다
      title={string | undefined}    // 없으면 제목을 렌더하지 않는다
  />
  ```
  Task 3의 `WeeklyForecast`가 같은 인터페이스로 호출한다.

- [ ] **Step 1: Replace the component**

`src/components/WeatherGraph.jsx` 전체를 아래로 교체한다. **훅 두 개가 early return보다 위에 있다는 점에 주의한다** — 그것이 이 파일에 남아 있던 린트 에러 2건의 원인이다.

```jsx
import { useRef, useState } from 'react';

const WIDTH = 1000;
const HEIGHT = 320;
const PAD_X = 46;
const PAD_TOP = 22;
const PAD_BOTTOM = 44;
const GRID_STEP = 5; // 격자선 간격 (°)

const PRIMARY = '#4facfe';
const SECONDARY = '#94a3b8';
const WARM = '#ff8a80';
const COOL = '#64b5f6';

const round1 = (n) => Math.round(n * 10) / 10;

const WeatherGraph = ({ series, timeLabels, markerIndex = null, title }) => {
    // 훅은 early return보다 먼저.
    const [hoverIndex, setHoverIndex] = useState(null);
    const svgRef = useRef(null);

    const usable =
        Array.isArray(series) &&
        series.length === 2 &&
        series.every((s) => Array.isArray(s?.points) && s.points.length > 0);
    if (!usable) return null;

    // 포인트 개수는 계열에서 나온다 — 48이든 24든 같은 코드로 그려진다.
    const count = Math.min(series[0].points.length, series[1].points.length);
    if (count < 2) return null;

    const values = [...series[0].points.slice(0, count), ...series[1].points.slice(0, count)];
    const lo = Math.min(...values) - 2;
    const hi = Math.max(...values) + 2;
    const span = hi - lo;

    const getX = (i) => PAD_X + (i / (count - 1)) * (WIDTH - PAD_X * 2);
    const getY = (t) => HEIGHT - PAD_BOTTOM - ((t - lo) / span) * (HEIGHT - PAD_TOP - PAD_BOTTOM);
    const toPath = (points) =>
        points
            .slice(0, count)
            .map((t, i) => `${i === 0 ? 'M' : 'L'} ${getX(i)} ${getY(t)}`)
            .join(' ');

    // 5°의 배수 중 범위 안에 드는 값에 격자선을 긋는다
    const gridLines = [];
    for (let t = Math.ceil(lo / GRID_STEP) * GRID_STEP; t <= hi; t += GRID_STEP) gridLines.push(t);

    // x축 라벨은 0%, 25%, 50%, 75%, 100% 위치 다섯 곳
    const labelIdx = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (count - 1)));

    const readIndex =
        hoverIndex ?? (markerIndex != null && markerIndex >= 0 && markerIndex < count ? markerIndex : count - 1);
    const primaryValue = series[0].points[readIndex];
    const secondaryValue = series[1].points[readIndex];
    const delta = primaryValue - secondaryValue;

    const pick = (e) => {
        if (!svgRef.current) return;
        const rect = svgRef.current.getBoundingClientRect();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const svgX = (clientX - rect.left) * (WIDTH / rect.width);
        const inner = WIDTH - PAD_X * 2;
        let rel = svgX - PAD_X;
        if (rel < 0) rel = 0;
        if (rel > inner) rel = inner;
        setHoverIndex(Math.round((rel / inner) * (count - 1)));
    };

    const clear = () => setHoverIndex(null);

    return (
        <div className="graph-container fade-in">
            {title && <h3 className="graph-title">{title}</h3>}

            {/* 판독부는 그래프 밖 고정 위치에 둔다 — 폰에서 툴팁은 손가락에 가린다 */}
            <div className="graph-readout">
                <span className="graph-readout-time">{timeLabels?.[readIndex] ?? ''}</span>
                <span className="graph-readout-values">
                    <span className="graph-readout-primary">{round1(primaryValue)}°</span>
                    <span className="graph-readout-secondary">
                        {series[1].label} {round1(secondaryValue)}°
                    </span>
                    <span className="graph-readout-delta" style={{ color: delta >= 0 ? WARM : COOL }}>
                        {delta >= 0 ? '+' : '−'}
                        {round1(Math.abs(delta))}°
                    </span>
                </span>
            </div>

            <div
                className="svg-wrapper"
                ref={svgRef}
                onPointerMove={pick}
                onPointerLeave={clear}
                onTouchMove={pick}
                onTouchEnd={clear}
            >
                <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="weather-svg">
                    <rect width={WIDTH} height={HEIGHT} fill="transparent" />

                    {gridLines.map((t) => (
                        <g key={`grid-${t}`}>
                            <line
                                x1={PAD_X}
                                x2={WIDTH - PAD_X}
                                y1={getY(t)}
                                y2={getY(t)}
                                stroke="rgba(255,255,255,0.08)"
                                strokeWidth="2"
                            />
                            <text x="6" y={getY(t) - 6} fill="rgba(255,255,255,0.4)" fontSize="20">
                                {t}°
                            </text>
                        </g>
                    ))}

                    {labelIdx.map((i) => (
                        <text
                            key={`xlab-${i}`}
                            x={getX(i)}
                            y={HEIGHT - 12}
                            fill="rgba(255,255,255,0.4)"
                            fontSize="20"
                            textAnchor="middle"
                        >
                            {timeLabels?.[i] ?? ''}
                        </text>
                    ))}

                    <path
                        d={`${toPath(series[0].points)} L ${getX(count - 1)} ${HEIGHT - PAD_BOTTOM} L ${getX(0)} ${HEIGHT - PAD_BOTTOM} Z`}
                        fill={PRIMARY}
                        opacity="0.08"
                    />

                    <path
                        d={toPath(series[1].points)}
                        fill="none"
                        stroke={SECONDARY}
                        strokeWidth="4"
                        strokeDasharray="8 8"
                        opacity="0.7"
                    />
                    <path
                        d={toPath(series[0].points)}
                        fill="none"
                        stroke={PRIMARY}
                        strokeWidth="6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />

                    {markerIndex != null && markerIndex >= 0 && markerIndex < count && hoverIndex === null && (
                        <line
                            x1={getX(markerIndex)}
                            x2={getX(markerIndex)}
                            y1={PAD_TOP}
                            y2={HEIGHT - PAD_BOTTOM}
                            stroke="white"
                            strokeWidth="2"
                            strokeDasharray="4 4"
                            opacity="0.5"
                        />
                    )}

                    <line
                        x1={getX(readIndex)}
                        x2={getX(readIndex)}
                        y1={PAD_TOP}
                        y2={HEIGHT - PAD_BOTTOM}
                        stroke="white"
                        strokeWidth="2"
                        opacity="0.6"
                    />
                    <circle
                        cx={getX(readIndex)}
                        cy={getY(secondaryValue)}
                        r="7"
                        fill="#0f172a"
                        stroke={SECONDARY}
                        strokeWidth="3"
                    />
                    <circle cx={getX(readIndex)} cy={getY(primaryValue)} r="9" fill={PRIMARY} />
                </svg>
            </div>

            <div className="legend">
                <span className="legend-item">
                    <span className="dot blue"></span>
                    {series[0].label}
                </span>
                <span className="legend-item">
                    <span className="dot gray"></span>
                    {series[1].label}
                </span>
            </div>
        </div>
    );
};

export default WeatherGraph;
```

- [ ] **Step 2: Update the today-tab call site**

`src/App.jsx`의 137-141행을 교체한다. 그래프는 브리핑 카드 안 현재 위치를 유지한다 — 감싸는 `{showGraph && (...)}` 와 `<div id="weather-graph-content">` 는 그대로 둔다.

기존:

```jsx
                                        <WeatherGraph
                                            today={weatherData?.todayByHalfHour}
                                            yesterday={weatherData?.yesterdayByHalfHour}
                                            currentIndex={currentHourIndex}
                                        />
```

교체 후:

```jsx
                                        <WeatherGraph
                                            title="24시간 기온 비교"
                                            series={todayVsYesterday?.series}
                                            timeLabels={todayVsYesterday?.timeLabels}
                                            markerIndex={currentHourIndex}
                                        />
```

그리고 `src/App.jsx`의 import에 순수 함수를 더한다. 11행 근처의 hooks import 아래에 넣는다:

```jsx
import { buildComparisonSeries } from './services/weeklyDetail';
```

`verificationSnapshot` 을 만드는 줄(70행) 바로 아래에 계열을 만든다:

```jsx
    const todayVsYesterday = buildComparisonSeries({
        days: weatherData?.dailyForecast ?? [{}],
        index: 0,
        todayByHalfHour: weatherData?.todayByHalfHour,
        yesterdayByHalfHour: weatherData?.yesterdayByHalfHour
    });
```

`days`에 `[{}]`를 넘기는 이유: 오늘 탭 그래프는 `days`를 쓰지 않지만(`index === 0` 분기는 반나절 배열만 본다) 함수가 `days[index]`의 존재를 확인하므로 빈 객체 하나로 충분하다. `dailyForecast`가 있으면 그대로 쓴다.

- [ ] **Step 3: Add the readout styles**

`src/App.css`의 `.graph-title` 규칙(575행 근처) 뒤에 추가한다:

```css
.graph-readout {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin-bottom: 10px;
    min-height: 40px;
}

.graph-readout-time {
    font-size: 0.7rem;
    letter-spacing: 0.08em;
    opacity: 0.5;
}

.graph-readout-values {
    display: flex;
    align-items: baseline;
    gap: 10px;
    flex-wrap: wrap;
}

.graph-readout-primary {
    font-size: 1.4rem;
    font-weight: 700;
}

.graph-readout-secondary {
    font-size: 0.8rem;
    opacity: 0.65;
}

.graph-readout-delta {
    font-size: 0.8rem;
    font-weight: 700;
}
```

- [ ] **Step 4: Run the gates**

Run: `npm run test:run` → **93개 통과**.
Run: `npm run lint` → **에러 0건.** 이 태스크의 목표 중 하나다. 2건이 남아 있으면 훅을 early return 뒤에 두었다는 뜻이다.
Run: `npm run build` → 성공.

- [ ] **Step 5: Measure the graph in a real browser**

`npm run dev` 후 `http://localhost:5173/` 에서 "오늘" 탭의 브리핑 카드("오늘의 날씨 톡!")를 눌러 그래프를 펼치고, 콘솔에서 실행한다:

```js
const svg = document.querySelector('.weather-svg');
const readout = document.querySelector('.graph-readout');
const before = {
    time: readout.querySelector('.graph-readout-time').textContent,
    primary: readout.querySelector('.graph-readout-primary').textContent,
    delta: readout.querySelector('.graph-readout-delta').textContent
};
// 격자선과 축 라벨이 실제로 그려졌는지
const texts = [...svg.querySelectorAll('text')].map((t) => t.textContent);
const gridLabels = texts.filter((t) => t.endsWith('°'));
const timeLabelsDrawn = texts.filter((t) => t.includes(':'));

// 그래프를 문질렀을 때 판독부가 따라 바뀌는지
const r = svg.getBoundingClientRect();
svg.parentElement.dispatchEvent(new PointerEvent('pointermove', {
    clientX: r.left + r.width * 0.2, clientY: r.top + r.height / 2, bubbles: true
}));
await new Promise((res) => setTimeout(res, 200));
const after = {
    time: readout.querySelector('.graph-readout-time').textContent,
    primary: readout.querySelector('.graph-readout-primary').textContent,
    delta: readout.querySelector('.graph-readout-delta').textContent
};
console.log(JSON.stringify({
    gridLabelCount: gridLabels.length, gridLabels,
    timeLabelCount: timeLabelsDrawn.length, timeLabelsDrawn,
    readoutBefore: before, readoutAfter: after,
    readoutChanged: before.time !== after.time,
    readoutHeight: Math.round(readout.getBoundingClientRect().height),
    legend: [...document.querySelectorAll('.legend-item')].map((l) => l.textContent.trim())
}, null, 2));
```

Expected: 격자 라벨 2개 이상(모두 `°`로 끝남), 시각 라벨 5개, 문지른 뒤 판독부의 시각과 값이 바뀜(`readoutChanged: true`), 범례가 `["오늘", "어제"]`, 판독부 높이가 한 줄 분량(대략 40~60px — 훨씬 크면 줄바꿈이 났다는 뜻).

확인이 끝나면 dev 서버를 종료한다. 콘솔 출력을 리포트에 붙인다.

- [ ] **Step 6: Commit**

```bash
git add src/components/WeatherGraph.jsx src/App.jsx src/App.css
git commit -m "feat: generalize the graph to two series and give it a fixed readout"
```

---

### Task 3: 주간 펼침에 그래프 붙이기

2단계가 만든 아코디언 안에 6시간 구간 아래로 기온 비교 그래프를 넣는다.

**Files:**
- Modify: `src/components/WeeklyForecast.jsx` (props 추가, 펼침 영역에 그래프)
- Modify: `src/App.jsx:186` (`<WeeklyForecast>` 에 반나절 배열 전달)

**Interfaces:**
- Consumes: Task 1의 `buildComparisonSeries`, Task 2의 `<WeatherGraph series timeLabels markerIndex title />`.
- Produces: 없음 (최종 소비자).

- [ ] **Step 1: Pass the half-hour arrays from App**

`src/App.jsx:186`의 한 줄을 교체한다:

기존:

```jsx
                                    <WeeklyForecast days={weatherData?.dailyForecast} />
```

교체 후:

```jsx
                                    <WeeklyForecast
                                        days={weatherData?.dailyForecast}
                                        todayByHalfHour={weatherData?.todayByHalfHour}
                                        yesterdayByHalfHour={weatherData?.yesterdayByHalfHour}
                                    />
```

- [ ] **Step 2: Render the graph inside the expanded row**

`src/components/WeeklyForecast.jsx`에서 세 곳을 고친다.

첫째, 맨 위 import에 두 줄을 더한다:

```jsx
import { buildComparisonSeries, buildRangeAxis } from '../services/weeklyDetail';
import WeatherGraph from './WeatherGraph';
```

(기존 `import { buildRangeAxis } from '../services/weeklyDetail';` 는 위 첫 줄로 대체된다.)

둘째, 컴포넌트 시그니처에 새 props를 받는다:

```jsx
const WeeklyForecast = ({ days, todayByHalfHour, yesterdayByHalfHour }) => {
```

셋째, 펼침 영역의 `</ul>` 와 `</div>` 사이에 그래프를 더한다. 기존:

```jsx
                            {isOpen && (
                                <div id={panelId} className="weekly-detail">
                                    <ul className="weekly-buckets">
                                        {day.precipBuckets.map((bucket) => (
                                            <li key={bucket.label} className="weekly-bucket">
                                                <span className="weekly-bucket-label">{bucket.label}</span>
                                                <span className="weekly-bucket-prob">{bucket.prob}%</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
```

교체 후:

```jsx
                            {isOpen && (
                                <div id={panelId} className="weekly-detail">
                                    <ul className="weekly-buckets">
                                        {day.precipBuckets.map((bucket) => (
                                            <li key={bucket.label} className="weekly-bucket">
                                                <span className="weekly-bucket-label">{bucket.label}</span>
                                                <span className="weekly-bucket-prob">{bucket.prob}%</span>
                                            </li>
                                        ))}
                                    </ul>
                                    {(() => {
                                        const comparison = buildComparisonSeries({
                                            days,
                                            index: i,
                                            todayByHalfHour,
                                            yesterdayByHalfHour
                                        });
                                        if (!comparison) return null;
                                        return (
                                            <WeatherGraph
                                                series={comparison.series}
                                                timeLabels={comparison.timeLabels}
                                                markerIndex={null}
                                            />
                                        );
                                    })()}
                                </div>
                            )}
```

그래프는 펼쳐졌을 때만 만들어진다 — 닫힌 행에서는 `buildComparisonSeries`조차 호출되지 않는다.

- [ ] **Step 3: Run the gates**

Run: `npm run test:run` → 93개 통과.
Run: `npm run lint` → **에러 0건**.
Run: `npm run build` → 성공.

- [ ] **Step 4: Drive the weekly graph in a real browser**

`npm run dev` 후 "주간" 탭에서 콘솔에 실행한다:

```js
const rows = [...document.querySelectorAll('.weekly-row')];
const wait = () => new Promise((r) => setTimeout(r, 300));
const readLegend = () => [...document.querySelectorAll('.weekly-detail .legend-item')].map((l) => l.textContent.trim());
const pointCount = () => {
    const p = document.querySelector('.weekly-detail .weather-svg path[stroke]');
    return p ? (p.getAttribute('d').match(/L /g) || []).length + 1 : 0;
};

rows[0].click(); await wait();
const todayRow = { legend: readLegend(), points: pointCount() };

rows[0].click(); await wait();
rows[2].click(); await wait();
const otherRow = { legend: readLegend(), points: pointCount() };

console.log(JSON.stringify({
    todayRow,   // 범례 ["오늘","어제"], 포인트 48
    otherRow,   // 범례 ["오늘", 그 요일], 포인트 24
    todayIsYesterday: todayRow.legend[1] === '어제',
    otherIsNotYesterday: otherRow.legend[1] !== '어제',
    graphInsideDetail: !!document.querySelector('.weekly-detail .graph-container')
}, null, 2));
```

Expected: 오늘 행은 범례가 `["오늘","어제"]` 에 포인트 48개, 다른 요일 행은 범례 둘째가 그 요일 이름이고 포인트 24개. 두 경우 모두 그래프가 펼침 영역 **안에** 있어야 한다.

눈으로도 본다: 펼친 영역이 카드 폭을 넘지 않는지, 그래프를 문지르면 판독부가 바뀌는지.

확인 후 dev 서버를 종료한다.

- [ ] **Step 5: Commit**

```bash
git add src/components/WeeklyForecast.jsx src/App.jsx
git commit -m "feat: compare today against the day you tapped"
```

---

### Task 4: 30분 스트립

오늘 탭에 하루 전체를 가로로 훑는 스트립을 놓는다. "남은 하루 예보" 카드가 요약이라면 이쪽은 직접 보는 쪽이다.

**Files:**
- Create: `src/components/HalfHourStrip.jsx`
- Modify: `src/App.jsx` (import과 배치)
- Modify: `src/App.css` (스트립 스타일)

**Interfaces:**
- Consumes: `weatherData.todayByHalfHour` (48개, 각 원소에 `displayTime`·`temp`·`prob`), `currentHourIndex`.
- Produces: 없음 (최종 소비자).

- [ ] **Step 1: Create the component**

`src/components/HalfHourStrip.jsx` 생성. **훅 두 개가 early return보다 위에 있다.**

```jsx
import { useEffect, useRef } from 'react';

const BAR_MIN = 12;
const BAR_RANGE = 40;

const HalfHourStrip = ({ points, currentIndex }) => {
    // 훅은 early return보다 먼저.
    const scrollRef = useRef(null);

    useEffect(() => {
        const box = scrollRef.current;
        if (!box) return;
        const cell = box.querySelector('[data-current="true"]');
        if (!cell) return;
        // 현재 시각 칸이 가운데 오도록
        box.scrollLeft = Math.max(0, cell.offsetLeft - box.clientWidth / 2 + cell.clientWidth / 2);
    }, [currentIndex, points]);

    if (!Array.isArray(points) || points.length === 0) return null;

    const temps = points.map((p) => Number(p?.temp ?? 0));
    const lo = Math.min(...temps);
    const hi = Math.max(...temps);
    const span = hi - lo || 1;

    return (
        <section className="strip-wrap">
            <h3 className="section-title">🕐 30분 단위</h3>
            <div className="strip-scroll" ref={scrollRef}>
                {points.map((point, i) => {
                    const temp = Number(point?.temp ?? 0);
                    const prob = Number(point?.prob ?? 0);
                    const time = String(point?.displayTime ?? '');
                    const height = Math.round(BAR_MIN + ((temp - lo) / span) * BAR_RANGE);
                    return (
                        <div
                            key={`${time}-${i}`}
                            className={i < currentIndex ? 'strip-cell is-past' : 'strip-cell'}
                            data-current={i === currentIndex ? 'true' : undefined}
                        >
                            <span className="strip-temp">{temp}°</span>
                            <span className="strip-bar" style={{ height: `${height}px` }} />
                            <span className="strip-prob">{prob > 0 ? `${prob}%` : ''}</span>
                            <span className={time.endsWith(':00') ? 'strip-time is-hour' : 'strip-time'}>{time}</span>
                        </div>
                    );
                })}
            </div>
        </section>
    );
};

export default HalfHourStrip;
```

- [ ] **Step 2: Place it in the today tab**

`src/App.jsx`의 import 목록에 더한다 (알파벳 순서상 `ForecastVerification` 다음):

```jsx
import HalfHourStrip from './components/HalfHourStrip';
```

그리고 "오늘" 탭 패널에서 `<SmartTimeline …/>` 와 `<ForecastVerification …/>` **사이에** 넣는다. 요약 다음에 상세가 오는 흐름이다:

```jsx
                                    <HalfHourStrip
                                        points={weatherData?.todayByHalfHour}
                                        currentIndex={currentHourIndex}
                                    />
```

- [ ] **Step 3: Add the styles**

`src/App.css` 파일 끝에 추가한다:

```css
/* 30분 단위 스트립 */
.strip-wrap {
    margin-top: 1rem;
}

.strip-scroll {
    display: flex;
    gap: 2px;
    overflow-x: auto;
    padding-bottom: 4px;
    scrollbar-width: none;
}

.strip-scroll::-webkit-scrollbar {
    display: none;
}

.strip-cell {
    flex: none;
    width: 46px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 5px;
    padding: 6px 0;
    border-radius: 10px;
}

.strip-cell.is-past {
    opacity: 0.35;
}

.strip-cell[data-current='true'] {
    background: rgba(79, 172, 254, 0.12);
}

.strip-temp {
    font-size: 0.85rem;
    font-weight: 600;
}

.strip-bar {
    width: 3px;
    border-radius: 2px;
    background: linear-gradient(180deg, #ff8a80, #4facfe);
}

.strip-prob {
    font-size: 0.65rem;
    color: #4facfe;
    min-height: 0.9rem;
}

.strip-time {
    font-size: 0.65rem;
    opacity: 0.45;
}

.strip-time.is-hour {
    opacity: 0.8;
}
```

- [ ] **Step 4: Run the gates**

Run: `npm run test:run` → 93개 통과.
Run: `npm run lint` → **에러 0건**.
Run: `npm run build` → 성공.

- [ ] **Step 5: Measure the strip in a real browser**

`npm run dev` 후 "오늘" 탭에서 콘솔에 실행한다:

```js
const box = document.querySelector('.strip-scroll');
const cells = [...document.querySelectorAll('.strip-cell')];
const current = document.querySelector('.strip-cell[data-current="true"]');
console.log(JSON.stringify({
    cellCount: cells.length,                       // 48
    firstTime: cells[0].querySelector('.strip-time').textContent,   // 00:00
    lastTime: cells.at(-1).querySelector('.strip-time').textContent, // 23:30
    pastCount: document.querySelectorAll('.strip-cell.is-past').length,
    hasCurrentCell: !!current,
    scrolledToCurrent: current
        ? Math.abs(box.scrollLeft + box.clientWidth / 2 - (current.offsetLeft + current.clientWidth / 2)) < 60
        : null,
    horizontallyScrollable: box.scrollWidth > box.clientWidth,
    cellHeightUniform: new Set(cells.map((c) => Math.round(c.getBoundingClientRect().height))).size === 1,
    pageNoHorizontalOverflow: document.documentElement.scrollWidth <= window.innerWidth
}, null, 2));
```

Expected: 칸 48개, 첫 `00:00` 마지막 `23:30`, 현재 시각 칸이 존재하고 그 칸이 가운데로 스크롤돼 있으며, 스트립만 가로 스크롤되고 **페이지 자체는 가로로 넘치지 않는다**(`pageNoHorizontalOverflow: true`). 칸 높이는 균일해야 한다.

확인 후 dev 서버를 종료한다.

- [ ] **Step 6: Commit**

```bash
git add src/components/HalfHourStrip.jsx src/App.jsx src/App.css
git commit -m "feat: add a half-hour strip for the whole day"
```

---

### Task 5: 전체 확인과 서명 APK

3단계가 끝나면 스펙의 다섯 기능이 모두 올라간다. 마지막으로 전체를 보고 기기에 넣을 APK를 만든다.

**Files:**
- 소스 변경 없음. 빌드 산출물만 생성된다.

**Interfaces:**
- Consumes: Task 1-4의 모든 변경.
- Produces: `android/app/build/outputs/apk/release/app-release.apk` — 서명된 릴리스 APK.

- [ ] **Step 1: Verify the full gate set**

Run: `npm run test:run` → 93개 통과.
Run: `npm run lint` → **에러 0건**. 이 저장소가 처음으로 린트가 깨끗해지는 지점이다.
Run: `npm run build` → 성공.

- [ ] **Step 2: Walk the whole app once**

`npm run dev` 후 확인한다:

1. 오늘 탭 — 현재 날씨 카드, 브리핑 카드(눌러 그래프 펼침, 격자·판독부·차이 확인), "남은 하루 예보" 또는 "내일 미리보기", 30분 스트립, 어제 예보 검증
2. 주간 탭 — 일교차 막대, 요일 탭해서 6시간 구간과 그래프, 다른 요일 탭하면 이전 것이 닫힘
3. 어느 화면에서도 가로 스크롤이 페이지 전체로 번지지 않는지
4. DevTools Console에 새 에러가 없는지 — `Geolocation Error: CapacitorException: Not implemented on web.` 는 웹에서 항상 나오는 기존 메시지이므로 무시한다

확인 후 dev 서버를 종료한다.

- [ ] **Step 3: Build and sign**

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleRelease --no-daemon
```

Expected: `BUILD SUCCESSFUL`. 서명은 `android/keystore.properties`(gitignore 대상, 로컬에 존재)에서 읽는다.

- [ ] **Step 4: Verify the APK**

```bash
"$LOCALAPPDATA/Android/Sdk/build-tools/36.1.0/apksigner.bat" verify --print-certs \
  android/app/build/outputs/apk/release/app-release.apk
grep -c "30분 단위" android/app/src/main/assets/public/assets/index-*.js
```

Expected: `Signer #1 certificate DN: CN=jh.kang, OU=mindgolem, O=mindgolem, L=bundang, ST=seongnam, C=82`, 그리고 스트립 제목이 번들에 1건 이상.

- [ ] **Step 5: Mark the plan complete and commit**

```bash
sed -i 's/^- \[ \] \*\*Step/- [x] **Step/' docs/superpowers/plans/2026-08-26-graph-and-strip.md
git add docs/superpowers/plans/2026-08-26-graph-and-strip.md
git commit -m "docs: mark the graph and strip plan as executed"
```
