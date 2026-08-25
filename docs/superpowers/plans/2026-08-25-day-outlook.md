# 남은 하루 예보 개선 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 남은 시간의 최고 기온에 "오늘 최고"라는 틀린 라벨을 붙이는 것을 없애고, 남은 하루에서 가장 말할 가치가 있는 것(비/눈 → 기온 변화 → 내일)을 골라 보여준다.

**Architecture:** 판단 로직을 `src/services/dayOutlook.js`의 순수 함수로 분리해 vitest로 검증하고, `SmartTimeline.jsx`는 그 결과를 그리기만 하는 얇은 렌더러로 축소한다. 내일 데이터는 이미 `weatherData.dailyForecast`에 있어 추가 API 호출이 없다.

**Tech Stack:** React 19, Vitest, lucide-react, Open-Meteo (무료, 키 없음).

**Spec:** `docs/superpowers/specs/2026-08-25-day-outlook-design.md`

## Global Constraints

- $0 원칙: 백엔드 서버 금지, 유료 API 키 금지. 이 작업은 **새 네트워크 호출을 추가하지 않는다** — 필요한 데이터는 모두 `weatherData`에 이미 있다.
- 이 패널은 부가 정보다. 어떤 실패도 메인 날씨 표시를 막지 않는다. 에러 UI 없음.
- 임계값은 `RAIN_LIKELY_PROB = 40`, `TEMP_SWING_MIN = 3`. 두 값 모두 `dayOutlook.js`에서 export한다.
- 이 상수들은 `forecastVerification.js`의 `RAIN_TOTAL_MM_THRESHOLD`·`TEMP_MAE_GOOD_THRESHOLD`와 무관하다. 저쪽 파일은 건드리지 않는다.
- "오늘 최고"·"오늘 최저" 문자열은 코드에서 완전히 사라져야 한다.
- 기존 CSS 클래스를 재사용한다: `timeline-wrap`, `timeline-title`, `timeline-grid`, `timeline-card`, `timeline-meta`, `timeline-time`, `timeline-label`, `timeline-temp-wrap`, `timeline-temp`, `timeline-icon`. `App.css`는 수정하지 않는다.
- 테스트 실행: `npx vitest run <파일>` (개별), `npm run test:run` (전체).
- 린트 확인은 `npm run lint`로 한다. **시작 기준선은 에러 8건** — `SmartTimeline.jsx` 6건(`react-hooks/error-boundaries`), `WeatherGraph.jsx` 2건(`react-hooks/rules-of-hooks`). Task 3에서 `SmartTimeline.jsx`의 6건이 사라져 **최종 기준선은 2건**이 된다. `WeatherGraph.jsx`는 이 작업 범위 밖이므로 건드리지 않는다.
- 커밋 메시지는 기존 저장소 스타일(한 줄 요약, `feat:`/`fix:`/`docs:`/`chore:`/`refactor:` 프리픽스)을 따른다. 커밋 시 파일을 명시적으로 지정하고 `git add .`을 쓰지 않는다.

---

### Task 1: 눈 코드 지원과 공용 아이콘 맵

`getWeatherDescription`의 코드 맵에 눈이 없어 71·73·75·77·85·86이 모두 기본값 "구름 많음"으로 떨어진다. 비와 눈을 구분하려면 이 맵을 채워야 한다. 새로 생기는 `Snow` 아이콘 이름을 소비할 곳이 두 군데(주간 예보, Task 3의 렌더러)라 맵을 공용 모듈로 뺀다.

**Files:**
- Modify: `src/services/weatherService.js:215-226` (`getWeatherDescription`의 `codes` 객체)
- Create: `src/components/weatherIcons.js`
- Modify: `src/components/WeeklyForecast.jsx:1-3` (import와 `ICON_MAP` 정의를 공용 모듈 사용으로 교체)
- Test: `src/services/weatherService.test.js` (기존 `describe('fetchDailyForecast', ...)` 블록 안에 케이스 추가)

**Interfaces:**
- Consumes: 없음.
- Produces:
  - `getWeatherDescription(code)`가 눈 코드에 대해 `{ description, icon: 'Snow' }`를 반환한다. 이 함수는 export되지 않으므로 `fetchDailyForecast`를 통해 간접 검증한다.
  - `src/components/weatherIcons.js`가 `WEATHER_ICONS` 객체와 `resolveWeatherIcon(name)` 함수를 export한다. `resolveWeatherIcon`은 아이콘 이름 문자열을 받아 lucide-react 컴포넌트를 반환하고, 모르는 이름이면 `Cloud`를 반환한다. Task 3의 `SmartTimeline.jsx`가 이것을 사용한다.

- [ ] **Step 1: Write the failing test**

`src/services/weatherService.test.js`의 `describe('fetchDailyForecast', ...)` 블록 안, 마지막 케이스 뒤이자 블록을 닫는 `});` 앞에 추가한다. (이 블록에는 이미 `makeDaily`와 `mockFetch` 헬퍼가 정의돼 있으므로 그대로 쓴다.)

```js
    it('maps snow weather codes to the Snow icon', async () => {
        const daily = makeDaily();
        daily.weather_code = [71, 73, 75, 77, 85, 86, 0];
        mockFetch({ daily });
        const result = await fetchDailyForecast(37.57, 126.98);

        expect(result.slice(0, 6).every((d) => d.icon === 'Snow')).toBe(true);
        expect(result[0].condition).toBe('약한 눈');
        expect(result[2].condition).toBe('강한 눈');
        // 눈이 아닌 코드는 영향을 받지 않는다
        expect(result[6].icon).toBe('Sun');
    });
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/services/weatherService.test.js`
Expected: FAIL — 눈 코드가 코드 맵에 없어 기본값으로 떨어지므로 `icon`이 `'Snow'`가 아니라 `'Cloud'`, `condition`이 `'약한 눈'`이 아니라 `'구름 많음'`이다.

- [ ] **Step 3: Add the snow codes**

`src/services/weatherService.js`의 `codes` 객체(215-226행)에서 `95` 항목 뒤에 눈 코드를 추가한다. 기존 항목은 변경하지 않는다.

```js
        95: { description: '천둥번개', icon: 'CloudRain' },
        71: { description: '약한 눈', icon: 'Snow' },
        73: { description: '눈', icon: 'Snow' },
        75: { description: '강한 눈', icon: 'Snow' },
        77: { description: '싸락눈', icon: 'Snow' },
        85: { description: '소나기눈', icon: 'Snow' },
        86: { description: '강한 소나기눈', icon: 'Snow' },
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/services/weatherService.test.js` → 전체 PASS.

- [ ] **Step 5: Create the shared icon map**

`src/components/weatherIcons.js` 생성:

```js
import { Cloud, CloudRain, CloudSnow, CloudSun, Sun } from 'lucide-react';

// weatherService의 getWeatherDescription이 내보내는 아이콘 이름 -> lucide 컴포넌트.
// 이름을 소비하는 곳이 둘 이상이라 한 곳에 모아둔다.
export const WEATHER_ICONS = {
    Sun,
    CloudSun,
    Cloud,
    CloudRain,
    Rain: CloudRain,
    Snow: CloudSnow
};

/**
 * @param {string} name getWeatherDescription이 반환한 아이콘 이름
 * @returns {import('react').ComponentType<{size?: number}>} 모르는 이름이면 Cloud
 */
export const resolveWeatherIcon = (name) => WEATHER_ICONS[name] || Cloud;
```

- [ ] **Step 6: Use the shared map in WeeklyForecast**

`src/components/WeeklyForecast.jsx`의 1-3행을 교체한다.

기존:

```jsx
import { Cloud, CloudRain, CloudSun, Sun } from 'lucide-react';

const ICON_MAP = { Sun, CloudSun, Cloud, CloudRain, Rain: CloudRain };
```

교체 후:

```jsx
import { resolveWeatherIcon } from './weatherIcons';
```

그리고 19행의 아이콘 선택 줄을 교체한다.

기존:

```jsx
                    const Icon = ICON_MAP[day.icon] || Cloud;
```

교체 후:

```jsx
                    const Icon = resolveWeatherIcon(day.icon);
```

파일의 나머지(컴포넌트 본문, JSX, export)는 변경하지 않는다.

- [ ] **Step 7: Run tests and lint to verify**

Run: `npm run test:run` → 전체 PASS.
Run: `npm run lint` → 에러 8건 (아직 기준선 유지 — `SmartTimeline.jsx` 6건은 Task 3에서 사라진다).
Run: `npm run build` → 성공 (`WeeklyForecast.jsx`가 더 이상 존재하지 않는 `Cloud`/`ICON_MAP` 식별자를 참조하지 않는지 확인).

- [ ] **Step 8: Commit**

```bash
git add src/services/weatherService.js src/services/weatherService.test.js src/components/weatherIcons.js src/components/WeeklyForecast.jsx
git commit -m "feat: recognize snow weather codes and share the icon map"
```

---

### Task 2: `dayOutlook` 판단 함수

남은 하루에서 무엇을 보여줄지 고르는 우선순위 사다리를 순수 함수로 구현한다. 저장소에 컴포넌트 테스트 인프라가 없으므로, 이 분리가 로직을 검증할 수 있게 만드는 핵심이다.

**Files:**
- Create: `src/services/dayOutlook.js`
- Test: `src/services/dayOutlook.test.js`

**Interfaces:**
- Consumes: 없음. (`points`의 각 원소가 `{ displayTime, temp, prob, precip, icon }`를 갖는다고 가정한다 — 이는 `weatherService.js`의 `processWeatherData`가 만드는 모양이며, `icon`이 `'Snow'`가 될 수 있다는 점이 Task 1에 의존한다.)
- Produces:
  - `RAIN_LIKELY_PROB = 40`, `TEMP_SWING_MIN = 3` (export되는 상수)
  - `buildDayOutlook({ points, currentIndex, tomorrow })` — 아래 셋 중 하나 또는 `null`을 반환한다. Task 3의 `SmartTimeline.jsx`가 이것을 소비한다.
    - `{ kind: 'precipitation', title: '남은 하루 예보', precipType: 'rain'|'snow', startTime: string, maxProb: number, totalPrecip: number }`
    - `{ kind: 'temperature', title: '남은 하루 예보', items: [{ label: string, time: string, temp: number, direction: 'up'|'down' }] }`
    - `{ kind: 'tomorrow', title: '내일 미리보기', tempMin: number, tempMax: number, prob: number, condition: string, icon: string }`

- [ ] **Step 1: Write the failing tests**

`src/services/dayOutlook.test.js` 생성:

```js
import { describe, expect, it } from 'vitest';
import { buildDayOutlook, RAIN_LIKELY_PROB, TEMP_SWING_MIN } from './dayOutlook';

// 기본값을 갖는 포인트 하나. 관심 있는 필드만 덮어쓴다.
const pt = (over = {}) => ({ displayTime: '12:00', temp: 20, prob: 0, precip: 0, icon: 'Sun', ...over });

const TOMORROW = {
    dateKey: '2026-08-26',
    dayLabel: '수',
    icon: 'CloudRain',
    condition: '비',
    tempMax: 31,
    tempMin: 24,
    prob: 20
};

describe('buildDayOutlook', () => {
    it('exposes the thresholds it decides with', () => {
        expect(RAIN_LIKELY_PROB).toBe(40);
        expect(TEMP_SWING_MIN).toBe(3);
    });

    it('reports rain when the rest of the day is wet', () => {
        const points = [
            pt({ displayTime: '19:00', temp: 27 }),
            pt({ displayTime: '20:00', temp: 26, prob: 60, precip: 1.2 }),
            pt({ displayTime: '21:00', temp: 25, prob: 80, precip: 1.8 })
        ];
        const out = buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW });

        expect(out.kind).toBe('precipitation');
        expect(out.title).toBe('남은 하루 예보');
        expect(out.precipType).toBe('rain');
        expect(out.startTime).toBe('20:00');
        expect(out.maxProb).toBe(80);
        expect(out.totalPrecip).toBe(3);
    });

    it('calls it snow when a remaining point carries the Snow icon', () => {
        const points = [
            pt({ displayTime: '19:00' }),
            pt({ displayTime: '20:00', prob: 70, precip: 0.5, icon: 'Snow' })
        ];
        const out = buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW });

        expect(out.kind).toBe('precipitation');
        expect(out.precipType).toBe('snow');
    });

    it('treats a probability exactly at the threshold as rain', () => {
        const points = [pt({ displayTime: '19:00' }), pt({ displayTime: '20:00', prob: 40 })];
        expect(buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW }).kind).toBe('precipitation');
    });

    it('does not call it rain just below the threshold', () => {
        const points = [pt({ displayTime: '19:00' }), pt({ displayTime: '20:00', prob: 39 })];
        expect(buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW }).kind).not.toBe('precipitation');
    });

    it('reports measurable rain even when the probability is low', () => {
        const points = [pt({ displayTime: '19:00' }), pt({ displayTime: '20:00', prob: 10, precip: 0.4 })];
        const out = buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW });

        expect(out.kind).toBe('precipitation');
        expect(out.startTime).toBe('20:00');
    });

    it('reports the remaining temperature swing when the day stays dry', () => {
        const points = [
            pt({ displayTime: '12:00', temp: 20 }),
            pt({ displayTime: '14:00', temp: 30 }),
            pt({ displayTime: '20:00', temp: 25 })
        ];
        const out = buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW });

        expect(out.kind).toBe('temperature');
        expect(out.title).toBe('남은 하루 예보');
        expect(out.items).toEqual([
            { label: '남은 시간 최고', time: '14:00', temp: 30, direction: 'up' },
            { label: '남은 시간 최저', time: '20:00', temp: 25, direction: 'down' }
        ]);
    });

    it('treats a swing exactly at the threshold as worth showing', () => {
        const points = [
            pt({ displayTime: '12:00', temp: 20 }),
            pt({ displayTime: '18:00', temp: 25 }),
            pt({ displayTime: '20:00', temp: 22 })
        ];
        expect(buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW }).kind).toBe('temperature');
    });

    it('falls through to tomorrow when the swing is too small to mention', () => {
        const points = [
            pt({ displayTime: '12:00', temp: 20 }),
            pt({ displayTime: '18:00', temp: 25 }),
            pt({ displayTime: '20:00', temp: 23 })
        ];
        const out = buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW });

        expect(out.kind).toBe('tomorrow');
        expect(out.title).toBe('내일 미리보기');
        expect(out.tempMin).toBe(24);
        expect(out.tempMax).toBe(31);
        expect(out.prob).toBe(20);
        expect(out.condition).toBe('비');
        expect(out.icon).toBe('CloudRain');
    });

    it('falls through to tomorrow late at night when one point remains', () => {
        // 22시 시나리오: 남은 것이 23:00 하나뿐이라 변화폭이 0이다
        const points = [
            pt({ displayTime: '14:00', temp: 30 }),
            pt({ displayTime: '22:00', temp: 26 }),
            pt({ displayTime: '23:00', temp: 25 })
        ];
        expect(buildDayOutlook({ points, currentIndex: 1, tomorrow: TOMORROW }).kind).toBe('tomorrow');
    });

    it('falls through to tomorrow when the index is past the end of the day', () => {
        const points = [pt({ temp: 20 }), pt({ temp: 30 }), pt({ temp: 25 })];
        expect(buildDayOutlook({ points, currentIndex: 99, tomorrow: TOMORROW }).kind).toBe('tomorrow');
    });

    it('returns null when it would fall through to tomorrow but has no tomorrow', () => {
        const points = [pt({ temp: 20 }), pt({ temp: 21 })];
        expect(buildDayOutlook({ points, currentIndex: 0, tomorrow: null })).toBeNull();
    });

    it('returns null without usable points', () => {
        expect(buildDayOutlook({ points: null, currentIndex: 0, tomorrow: TOMORROW })).toBeNull();
        expect(buildDayOutlook({ points: [], currentIndex: 0, tomorrow: TOMORROW })).toBeNull();
    });

    it('never labels anything "오늘 최고"', () => {
        const points = [
            pt({ displayTime: '12:00', temp: 20 }),
            pt({ displayTime: '14:00', temp: 30 }),
            pt({ displayTime: '20:00', temp: 25 })
        ];
        const out = buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW });

        expect(JSON.stringify(out)).not.toContain('오늘 최고');
        expect(JSON.stringify(out)).not.toContain('오늘 최저');
    });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/services/dayOutlook.test.js`
Expected: FAIL — `dayOutlook.js` 모듈이 없어 import 에러가 난다.

- [ ] **Step 3: Implement the decision function**

`src/services/dayOutlook.js` 생성:

```js
// 남은 하루에서 가장 말할 가치가 있는 것 하나를 고른다.
// 판단만 하고 렌더링은 하지 않는다 — 컴포넌트 테스트 인프라 없이 검증하기 위한 분리다.

/** 이 확률 이상이면 "비가 올 것 같다"고 본다 (%) */
export const RAIN_LIKELY_PROB = 40;
/** 남은 구간의 최고-최저가 이만큼 벌어져야 언급할 가치가 있다고 본다 (°) */
export const TEMP_SWING_MIN = 3;

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * @param {{
 *   points: Array<{displayTime: string, temp: number, prob: number, precip: number, icon: string}>,
 *   currentIndex: number,
 *   tomorrow: {tempMin: number, tempMax: number, prob: number, condition: string, icon: string} | null
 * }} args
 * @returns {object | null} 무엇을 보여줄지 서술하는 객체. 보여줄 것이 없으면 null.
 */
export const buildDayOutlook = ({ points, currentIndex, tomorrow }) => {
    if (!Array.isArray(points) || points.length === 0) return null;

    const index = Number.isFinite(Number(currentIndex)) ? Number(currentIndex) : 0;
    const safeIndex = Math.max(0, Math.min(index, points.length - 1));
    const remaining = points.slice(safeIndex + 1);

    // 1순위 — 남은 시간에 비나 눈이 오는가
    const wetIndex = remaining.findIndex(
        (p) => Number(p?.prob ?? 0) >= RAIN_LIKELY_PROB || Number(p?.precip ?? 0) > 0
    );
    if (wetIndex !== -1) {
        return {
            kind: 'precipitation',
            title: '남은 하루 예보',
            precipType: remaining.some((p) => p?.icon === 'Snow') ? 'snow' : 'rain',
            startTime: remaining[wetIndex].displayTime,
            maxProb: Math.round(remaining.reduce((max, p) => Math.max(max, Number(p?.prob ?? 0)), 0)),
            totalPrecip: round1(remaining.reduce((sum, p) => sum + Number(p?.precip ?? 0), 0))
        };
    }

    // 2순위 — 기온이 언급할 만큼 움직이는가
    if (remaining.length > 0) {
        const temps = remaining.map((p) => Number(p?.temp ?? 0));
        const maxTemp = Math.max(...temps);
        const minTemp = Math.min(...temps);
        if (maxTemp - minTemp >= TEMP_SWING_MIN) {
            return {
                kind: 'temperature',
                title: '남은 하루 예보',
                items: [
                    {
                        label: '남은 시간 최고',
                        time: remaining[temps.indexOf(maxTemp)].displayTime,
                        temp: maxTemp,
                        direction: 'up'
                    },
                    {
                        label: '남은 시간 최저',
                        time: remaining[temps.indexOf(minTemp)].displayTime,
                        temp: minTemp,
                        direction: 'down'
                    }
                ]
            };
        }
    }

    // 3순위 — 오늘은 더 할 말이 없다
    if (!tomorrow) return null;
    return {
        kind: 'tomorrow',
        title: '내일 미리보기',
        tempMin: tomorrow.tempMin,
        tempMax: tomorrow.tempMax,
        prob: tomorrow.prob,
        condition: tomorrow.condition,
        icon: tomorrow.icon
    };
};
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/services/dayOutlook.test.js` → 전체 PASS.
Run: `npm run test:run` → 전체 PASS (기존 테스트에 회귀 없음).
Run: `npm run lint` → 에러 8건 (아직 기준선 유지).

- [ ] **Step 5: Commit**

```bash
git add src/services/dayOutlook.js src/services/dayOutlook.test.js
git commit -m "feat: pick what the rest of the day is worth saying"
```

---

### Task 3: `SmartTimeline`을 렌더러로 축소하고 연결

판단이 `dayOutlook`으로 빠졌으므로 컴포넌트는 결과를 그리기만 한다. try/catch 안에서 JSX를 구성하던 구조가 사라지면서 이 파일의 린트 에러 6건도 함께 사라진다.

**Files:**
- Rewrite: `src/components/SmartTimeline.jsx` (파일 전체 교체)
- Modify: `src/App.jsx:174` (`<SmartTimeline>` 호출에 `tomorrow` prop 추가)

**Interfaces:**
- Consumes:
  - Task 2의 `buildDayOutlook({ points, currentIndex, tomorrow })`와 그 세 가지 반환 형태.
  - Task 1의 `resolveWeatherIcon(name)` — 아이콘 이름 문자열을 lucide 컴포넌트로 바꾼다.
  - `weatherData.dailyForecast` — Task 2의 `tomorrow` 인자로 `dailyForecast[1]`을 넘긴다. 이 필드는 이미 존재하므로 **새 API 호출이 없다.**
- Produces: 없음 (최종 소비자).

- [ ] **Step 1: Rewrite the component as a renderer**

`src/components/SmartTimeline.jsx` 전체를 아래로 교체한다:

```jsx
import { ArrowDown, ArrowUp, Clock, CloudRain, CloudSnow, Droplets, Sunrise } from 'lucide-react';
import { buildDayOutlook } from '../services/dayOutlook';
import { resolveWeatherIcon } from './weatherIcons';

const Card = ({ time, label, value, icon, bg }) => (
    <div className="timeline-card">
        <div className="timeline-meta">
            <span className="timeline-time">{time}</span>
            <span className="timeline-label">{label}</span>
        </div>
        <div className="timeline-temp-wrap">
            <span className="timeline-temp">{value}</span>
            <div className="timeline-icon" style={{ background: bg }}>
                {icon}
            </div>
        </div>
    </div>
);

const renderCards = (outlook) => {
    if (outlook.kind === 'precipitation') {
        const isSnow = outlook.precipType === 'snow';
        const word = isSnow ? '눈' : '비';
        const PrecipIcon = isSnow ? CloudSnow : CloudRain;
        return [
            <Card
                key="start"
                time={outlook.startTime}
                label={`${word} 시작`}
                value={`${outlook.maxProb}%`}
                icon={<PrecipIcon size={20} color="#4facfe" />}
                bg="rgba(79, 172, 254, 0.12)"
            />,
            <Card
                key="amount"
                time="남은 시간"
                label="예상 강수량"
                value={`${outlook.totalPrecip}mm`}
                icon={<Droplets size={20} color="#4facfe" />}
                bg="rgba(79, 172, 254, 0.12)"
            />
        ];
    }

    if (outlook.kind === 'temperature') {
        return outlook.items.map((item) => (
            <Card
                key={item.label}
                time={item.time}
                label={item.label}
                value={`${item.temp}°`}
                icon={
                    item.direction === 'up' ? (
                        <ArrowUp size={20} color="#ff8a80" />
                    ) : (
                        <ArrowDown size={20} color="#81c784" />
                    )
                }
                bg={item.direction === 'up' ? 'rgba(255, 138, 128, 0.1)' : 'rgba(129, 199, 132, 0.1)'}
            />
        ));
    }

    const TomorrowIcon = resolveWeatherIcon(outlook.icon);
    return [
        <Card
            key="temps"
            time="내일"
            label="최저 → 최고"
            value={`${outlook.tempMin}° → ${outlook.tempMax}°`}
            icon={<TomorrowIcon size={20} color="#cbd5e1" />}
            bg="rgba(203, 213, 225, 0.12)"
        />,
        <Card
            key="prob"
            time="내일"
            label={outlook.condition}
            value={`${outlook.prob}%`}
            icon={<Droplets size={20} color="#4facfe" />}
            bg="rgba(79, 172, 254, 0.12)"
        />
    ];
};

const SmartTimeline = ({ today, currentHourIndex, tomorrow }) => {
    const outlook = buildDayOutlook({ points: today, currentIndex: currentHourIndex, tomorrow });
    if (!outlook) return null;

    return (
        <div className="timeline-wrap">
            <h3 className="timeline-title">
                {outlook.kind === 'tomorrow' ? <Sunrise size={16} /> : <Clock size={16} />} {outlook.title}
            </h3>

            <div className="timeline-grid">{renderCards(outlook)}</div>
        </div>
    );
};

export default SmartTimeline;
```

- [ ] **Step 2: Pass tomorrow's forecast from App**

`src/App.jsx:174`의 `<SmartTimeline>` 한 줄을 교체한다.

기존:

```jsx
                                    <SmartTimeline today={weatherData?.todayByHalfHour} currentHourIndex={currentHourIndex} />
```

교체 후:

```jsx
                                    <SmartTimeline
                                        today={weatherData?.todayByHalfHour}
                                        currentHourIndex={currentHourIndex}
                                        tomorrow={weatherData?.dailyForecast?.[1]}
                                    />
```

`App.jsx`의 다른 부분은 변경하지 않는다.

- [ ] **Step 3: Verify no stale label survives**

Run: `grep -rn "오늘 최고\|오늘 최저" src/`
Expected: 결과 없음.

- [ ] **Step 4: Run tests, lint and build**

Run: `npm run test:run` → 전체 PASS.
Run: `npm run lint` → **에러 2건** (`WeatherGraph.jsx`의 `react-hooks/rules-of-hooks` 2건만 남는다). `SmartTimeline.jsx`의 6건이 사라졌는지 확인한다 — 사라지지 않았다면 try/catch가 남아 있는 것이다.
Run: `npm run build` → 성공.

- [ ] **Step 5: Verify in the running app**

Run: `npm run dev`

브라우저에서 `http://localhost:5173/` 접속 후 확인한다:

1. "오늘" 탭에 패널이 뜨고, 제목이 "남은 하루 예보" 또는 "내일 미리보기" 중 하나인지.
2. 화면 어디에도 "오늘 최고"·"오늘 최저"가 없는지.
3. 카드 두 장이 기존과 같은 그리드 레이아웃으로 정렬되는지 — 특히 "내일" 카드의 `24° → 31°` 문자열이 `.timeline-temp` 폰트에서 잘리지 않는지.
4. DevTools Console에 새로운 에러가 없는지. (`Geolocation Error: CapacitorException: Not implemented on web.`는 웹에서 항상 나오는 기존 메시지이므로 무시한다.)

늦은 밤이 아니라면 3순위 화면을 보기 어렵다. 강제로 확인하려면 DevTools Console에서 다음을 실행해 마지막 시간대만 남긴 상태를 흉내낸다 — 이것은 확인용이며 코드에 남기지 않는다:

```js
// currentHourIndex를 끝으로 밀었을 때의 판단 결과를 직접 확인
const m = await import('/src/services/dayOutlook.js');
m.buildDayOutlook({ points: [{ displayTime: '23:00', temp: 25, prob: 0, precip: 0, icon: 'Sun' }], currentIndex: 0, tomorrow: { tempMin: 24, tempMax: 31, prob: 20, condition: '비', icon: 'CloudRain' } });
// => { kind: 'tomorrow', title: '내일 미리보기', ... }
```

확인이 끝나면 dev 서버를 종료한다.

- [ ] **Step 6: Commit**

```bash
git add src/components/SmartTimeline.jsx src/App.jsx
git commit -m "feat: show what the rest of the day actually holds"
```

---

### Task 4: 서명된 릴리스 APK 빌드

세 태스크가 함께 동작하는지 확인하고 기기에 넣을 APK를 만든다.

**Files:**
- 소스 변경 없음. 빌드 산출물만 생성된다.

**Interfaces:**
- Consumes: Task 1-3의 모든 변경.
- Produces: `android/app/build/outputs/apk/release/app-release.apk` — 서명된 릴리스 APK.

- [ ] **Step 1: Verify the full gate set**

Run: `npm run test:run` → 전체 PASS.
Run: `npm run lint` → 에러 2건 (`WeatherGraph.jsx`만 남은 상태).
Run: `npm run build` → 성공.

- [ ] **Step 2: Build and sign**

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleRelease --no-daemon
```

Expected: `BUILD SUCCESSFUL`. 서명은 `android/keystore.properties`(gitignore 대상, 로컬에 존재)에서 읽는다.

- [ ] **Step 3: Verify the APK is signed**

```bash
"$LOCALAPPDATA/Android/Sdk/build-tools/36.1.0/apksigner.bat" verify --print-certs \
  android/app/build/outputs/apk/release/app-release.apk
```

Expected: `Signer #1 certificate DN: CN=jh.kang, OU=mindgolem, O=mindgolem, L=bundang, ST=seongnam, C=82`

- [ ] **Step 4: Confirm the changes are in the bundle**

```bash
grep -c "남은 시간 최고\|내일 미리보기" android/app/src/main/assets/public/assets/*.js
grep -c "오늘 최고" android/app/src/main/assets/public/assets/*.js
```

Expected: 첫 번째는 1 이상, 두 번째는 **0**.

- [ ] **Step 5: Mark the plan complete and commit**

```bash
sed -i 's/^- \[ \] \*\*Step/- [x] **Step/' docs/superpowers/plans/2026-08-25-day-outlook.md
git add docs/superpowers/plans/2026-08-25-day-outlook.md
git commit -m "docs: mark day outlook plan as executed"
```
