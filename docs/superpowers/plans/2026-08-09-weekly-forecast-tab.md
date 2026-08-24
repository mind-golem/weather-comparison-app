# Weekly 7-Day Forecast Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "오늘 | 주간" 탭을 추가해 앞으로 7일치 일별 예보(요일·아이콘·최저/최고·강수확률)를 보여준다.

**Architecture:** 기존 상세 호출은 건드리지 않고, `daily` 전용 경량 호출을 `Promise.all`로 병렬 실행해 `weatherData.dailyForecast`에 합류시킨다. 타임라인 영역 상단의 탭이 SmartTimeline(오늘)과 새 WeeklyForecast 컴포넌트(주간)를 전환한다. 주간 호출 실패는 주간 탭 안의 안내 문구로 격리된다.

**Tech Stack:** React 19, Vitest, Open-Meteo forecast API (`daily` 파라미터), lucide-react 아이콘.

**Spec:** `docs/superpowers/specs/2026-08-09-weekly-forecast-design.md`

## Global Constraints

- $0 원칙: Open-Meteo 무료 엔드포인트만 사용, API 키 없음.
- 기존 호출의 `forecast_days=2`·`past_days=1`·인덱스 슬라이싱(96포인트 가정)은 변경 금지.
- 캐시 스키마 버전(`CACHE_SCHEMA_VERSION = 2`)은 올리지 않는다 — `dailyForecast`는 optional 필드이며, 필드 없는 구버전 캐시도 유효해야 한다.
- 주간 호출 실패(null)는 메인 날씨 갱신 성공에 영향을 주지 않는다.
- 테스트 실행: `npx vitest run <파일>` (개별), `npm run test:run` (전체).
- 주의: 저장소에 사용자가 스테이징해 둔 무관한 파일들이 있다(`Codex_enhancement.md`, `android/*`, `package-lock.json`). 커밋 시 **파일을 명시적으로 지정**하고 `git add .`을 쓰지 않는다.
- 선행 조건: 검증 폴백 계획(`2026-08-09-forecast-verification-fallback.md`)이 먼저 실행되어 `fetchWithTimeout`이 export되어 있어야 한다. 아니라면 이 계획의 Task 1에서 동일하게 export로 전환하면 된다.

---

### Task 1: `fetchDailyForecast` — 7일 일별 예보 서비스

**Files:**
- Modify: `src/services/weatherService.js` (파일 끝에 `fetchDailyForecast` 추가; `getWeatherDescription`은 같은 모듈이라 그대로 사용 가능)
- Test: `src/services/weatherService.test.js` (기존 파일에 describe 블록 추가)

**Interfaces:**
- Consumes: 같은 모듈의 `fetchWithTimeout`, `getWeatherDescription(code)` (→ `{description, icon}`).
- Produces: `fetchDailyForecast(lat: number, lon: number): Promise<Array<{dateKey: string, dayLabel: string, icon: string, condition: string, tempMax: number, tempMin: number, prob: number}> | null>` — 오늘 포함 7일. 실패 시 null.

- [x] **Step 1: Write the failing tests**

`src/services/weatherService.test.js`에 추가 (import에 `fetchDailyForecast` 포함, `vi`/`afterEach`가 아직 없으면 import에 추가):

```js
describe('fetchDailyForecast', () => {
    // 2026-08-09는 일요일
    const makeDaily = () => ({
        time: ['2026-08-09', '2026-08-10', '2026-08-11', '2026-08-12', '2026-08-13', '2026-08-14', '2026-08-15'],
        weather_code: [0, 3, 61, 0, 2, 80, 1],
        temperature_2m_max: [33.2, 31.0, 28.4, 30.1, 32.6, 29.9, 31.5],
        temperature_2m_min: [25.1, 24.3, 23.8, 24.0, 25.5, 24.8, 25.0],
        precipitation_probability_max: [10, 30, 80, 5, 20, 70, 15]
    });

    const mockFetch = (payload, ok = true) => {
        globalThis.fetch = vi.fn().mockResolvedValue({ ok, json: async () => payload });
    };

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('maps 7 days with labels, icons and rounded temps', async () => {
        mockFetch({ daily: makeDaily() });
        const result = await fetchDailyForecast(37.57, 126.98);
        expect(result).toHaveLength(7);
        expect(result[0]).toEqual({
            dateKey: '2026-08-09',
            dayLabel: '오늘',
            icon: 'Sun',
            condition: '말끔한 하늘',
            tempMax: 33,
            tempMin: 25,
            prob: 10
        });
        expect(result[1].dayLabel).toBe('월');
        expect(result[2].icon).toBe('Rain');
        expect(result[6].dayLabel).toBe('토');
    });

    it('requests daily variables for 7 forecast days', async () => {
        mockFetch({ daily: makeDaily() });
        await fetchDailyForecast(37.57, 126.98);
        const url = globalThis.fetch.mock.calls[0][0];
        expect(url).toContain('daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max');
        expect(url).toContain('forecast_days=7');
    });

    it('returns null when daily block is missing or malformed', async () => {
        mockFetch({});
        expect(await fetchDailyForecast(37.57, 126.98)).toBeNull();

        const broken = makeDaily();
        broken.temperature_2m_max = broken.temperature_2m_max.slice(0, 3);
        mockFetch({ daily: broken });
        expect(await fetchDailyForecast(37.57, 126.98)).toBeNull();
    });

    it('returns null on non-ok response and on network error', async () => {
        mockFetch({ daily: makeDaily() }, false);
        expect(await fetchDailyForecast(37.57, 126.98)).toBeNull();

        globalThis.fetch = vi.fn().mockRejectedValue(new Error('network down'));
        expect(await fetchDailyForecast(37.57, 126.98)).toBeNull();
    });
});

describe('isValidWeatherResponse backward compatibility', () => {
    it('accepts cached data without dailyForecast field', () => {
        const legacy = {
            current: { temp: 25, timeStr: '2026-08-09T12:00' },
            currentLocHour: 12,
            todayByHalfHour: [],
            yesterdayByHalfHour: []
        };
        expect(isValidWeatherResponse(legacy)).toBe(true);
    });
});
```

- [x] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/services/weatherService.test.js`
Expected: FAIL — `fetchDailyForecast` export 없음. (`isValidWeatherResponse` 케이스는 이미 통과할 수 있음 — 회귀 가드로 유지.)

- [x] **Step 3: Implement `fetchDailyForecast`**

`src/services/weatherService.js` 파일 끝(`getWeatherDescription` 정의 아래)에 추가:

```js
const DAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

/**
 * 앞으로 7일(오늘 포함) 일별 예보. 실패 시 null — 호출측은 메인 날씨와 독립적으로 처리한다.
 * @param {number} lat
 * @param {number} lon
 * @returns {Promise<Array<{dateKey:string, dayLabel:string, icon:string, condition:string, tempMax:number, tempMin:number, prob:number}> | null>}
 */
export const fetchDailyForecast = async (lat, lon) => {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FSeoul&forecast_days=7`;

    try {
        const response = await fetchWithTimeout(url);
        if (!response.ok) return null;
        const data = await response.json();

        const daily = data?.daily;
        if (!daily || !Array.isArray(daily.time) || daily.time.length === 0) return null;
        const { weather_code, temperature_2m_max, temperature_2m_min, precipitation_probability_max } = daily;
        const sameLength = (arr) => Array.isArray(arr) && arr.length === daily.time.length;
        if (![weather_code, temperature_2m_max, temperature_2m_min].every(sameLength)) return null;

        return daily.time.map((dateKey, i) => {
            const info = getWeatherDescription(weather_code[i]);
            const dayIdx = new Date(`${dateKey}T00:00:00`).getDay();
            return {
                dateKey,
                dayLabel: i === 0 ? '오늘' : DAY_LABELS[dayIdx],
                icon: info.icon,
                condition: info.description,
                tempMax: Math.round(temperature_2m_max[i]),
                tempMin: Math.round(temperature_2m_min[i]),
                prob: Number(precipitation_probability_max?.[i] ?? 0)
            };
        });
    } catch (error) {
        console.warn('Daily forecast fetch failed:', error);
        return null;
    }
};
```

- [x] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/services/weatherService.test.js` → PASS.
Run: `npm run test:run` → 전체 PASS.

- [x] **Step 5: Commit**

```bash
git add src/services/weatherService.js src/services/weatherService.test.js
git commit -m "feat: add 7-day daily forecast service"
```

---

### Task 2: `useWeatherData`에 병렬 합류

**Files:**
- Modify: `src/hooks/useWeatherData.js:2` (import에 `fetchDailyForecast` 추가), `src/hooks/useWeatherData.js:85-99` (`refreshByCoords` 내부)

**Interfaces:**
- Consumes: Task 1의 `fetchDailyForecast`.
- Produces: `weatherData.dailyForecast` — `Array<{dateKey, dayLabel, icon, condition, tempMax, tempMin, prob}> | null`. 캐시 envelope의 `data`에도 동일하게 포함. Task 3의 `WeeklyForecast`가 `days` prop으로 소비.

- [x] **Step 1: Implement parallel fetch**

`src/hooks/useWeatherData.js` 2행 import 교체:

```js
import { fetchDailyForecast, fetchWeatherByCoords, isValidWeatherResponse } from '../services/weatherService';
```

`refreshByCoords`의 try 블록 시작부(86-89행)를 교체:

```js
            const [fetched, daily] = await Promise.all([
                fetchWeatherByCoords(lat, lon),
                fetchDailyForecast(lat, lon)
            ]);
            if (!isValidWeatherResponse(fetched)) {
                throw new Error('Invalid API Data Structure');
            }
            const data = { ...fetched, dailyForecast: daily };
```

이후 로직(envelope 구성, 스냅샷 기록, `setWeatherData(data)`, `writeCache(envelope)`)은 `data` 변수를 그대로 사용하므로 변경 없음 — `envelope.data`에 `dailyForecast`가 자동 포함된다. (`fetchWeatherByCoords`가 실패하면 Promise.all이 reject되어 기존 catch로 떨어지고, `fetchDailyForecast`는 실패 시 null을 반환할 뿐 reject하지 않으므로 메인 갱신을 막지 않는다.)

- [x] **Step 2: Verify — lint and full tests**

Run: `npm run lint` → 에러 없음.
Run: `npm run test:run` → 전체 PASS (Task 1의 하위호환 테스트가 구버전 캐시 유효성을 보장).

- [x] **Step 3: Commit**

```bash
git add src/hooks/useWeatherData.js
git commit -m "feat: join daily forecast into weather data via parallel fetch"
```

---

### Task 3: `WeeklyForecast` 컴포넌트 + 탭 UI

**Files:**
- Create: `src/components/WeeklyForecast.jsx`
- Modify: `src/App.jsx` (탭 state·버튼 추가, 152-158행 scrollable-list 영역 분기)
- Modify: `src/App.css` (탭·주간 리스트 스타일 추가)

**Interfaces:**
- Consumes: Task 2의 `weatherData.dailyForecast`.
- Produces: `<WeeklyForecast days={weatherData?.dailyForecast} />` — days가 null/빈 배열이면 안내 문구 렌더.

- [x] **Step 1: Create the component**

`src/components/WeeklyForecast.jsx`:

```jsx
import { Cloud, CloudRain, CloudSun, Sun } from 'lucide-react';

const ICON_MAP = { Sun, CloudSun, Cloud, CloudRain, Rain: CloudRain };

const WeeklyForecast = ({ days }) => {
    if (!Array.isArray(days) || days.length === 0) {
        return (
            <section className="glass-panel weekly-wrapper">
                <p className="weekly-empty">주간 예보를 불러오지 못했어요.</p>
            </section>
        );
    }

    return (
        <section className="glass-panel weekly-wrapper">
            <h3 className="section-title">📅 주간 예보</h3>
            <ul className="weekly-list">
                {days.map((day) => {
                    const Icon = ICON_MAP[day.icon] || Cloud;
                    return (
                        <li key={day.dateKey} className="weekly-row">
                            <span className="weekly-day">{day.dayLabel}</span>
                            <Icon size={20} aria-label={day.condition} />
                            <span className="weekly-prob">{day.prob}%</span>
                            <span className="weekly-temps">
                                <span className="temp-min">{day.tempMin}°</span>
                                <span className="temp-max">{day.tempMax}°</span>
                            </span>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
};

export default WeeklyForecast;
```

- [x] **Step 2: Add tabs to App.jsx**

`src/App.jsx`:
- import 추가: `import WeeklyForecast from './components/WeeklyForecast';`
- state 추가 (14-15행 근처): `const [activeTab, setActiveTab] = useState('today');`
- 152-158행의 `.scrollable-list` 내부를 교체:

```jsx
                        <div className="scrollable-list">
                            <div className="timeline-tabs" role="tablist" aria-label="예보 기간 선택">
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeTab === 'today'}
                                    className="tab-btn"
                                    onClick={() => setActiveTab('today')}
                                >
                                    오늘
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    aria-selected={activeTab === 'weekly'}
                                    className="tab-btn"
                                    onClick={() => setActiveTab('weekly')}
                                >
                                    주간
                                </button>
                            </div>
                            {activeTab === 'today' ? (
                                <>
                                    <SmartTimeline today={weatherData?.todayByHalfHour} currentHourIndex={currentHourIndex} />
                                    <ForecastVerification
                                        snapshot={verificationSnapshot}
                                        actualYesterday={weatherData?.yesterdayByHalfHour}
                                    />
                                </>
                            ) : (
                                <WeeklyForecast days={weatherData?.dailyForecast} />
                            )}
                        </div>
```

- [x] **Step 3: Add styles**

`src/App.css` 끝에 추가:

```css
/* 오늘|주간 탭 */
.timeline-tabs {
    display: flex;
    gap: 8px;
    margin: 4px 0 12px;
}

.tab-btn {
    flex: 1;
    padding: 8px 0;
    border: 1px solid rgba(255, 255, 255, 0.2);
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.08);
    color: inherit;
    font-size: 14px;
    cursor: pointer;
}

.tab-btn[aria-selected='true'] {
    background: rgba(255, 255, 255, 0.25);
    font-weight: 700;
}

/* 주간 예보 리스트 */
.weekly-wrapper {
    padding: 16px;
}

.weekly-list {
    list-style: none;
    margin: 0;
    padding: 0;
}

.weekly-row {
    display: grid;
    grid-template-columns: 48px 28px 1fr auto;
    align-items: center;
    gap: 12px;
    padding: 10px 4px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.weekly-row:last-child {
    border-bottom: none;
}

.weekly-day {
    font-weight: 600;
}

.weekly-prob {
    color: #4facfe;
    font-size: 13px;
}

.weekly-temps {
    display: flex;
    gap: 8px;
}

.temp-min {
    opacity: 0.7;
}

.temp-max {
    font-weight: 700;
}

.weekly-empty {
    padding: 16px;
    text-align: center;
    opacity: 0.8;
}
```

- [x] **Step 4: Verify — lint, tests, manual check**

Run: `npm run lint` → 에러 없음.
Run: `npm run test:run` → 전체 PASS.
Manual: `npm run dev` 실행 후:
1. "오늘 | 주간" 탭이 타임라인 위에 표시되고 기본값은 "오늘"(기존 화면과 동일)인지 확인.
2. "주간" 클릭 → 7줄(첫 줄 "오늘")에 요일·아이콘·강수확률·최저/최고가 표시되는지 확인.
3. DevTools Network에서 daily 호출을 차단(또는 오프라인)하고 새로고침 → 주간 탭에 "주간 예보를 불러오지 못했어요."가 뜨고 오늘 탭은 정상인지 확인.
4. 키보드 Tab/Enter로 탭 전환이 되는지 확인.

- [x] **Step 5: Commit**

```bash
git add src/components/WeeklyForecast.jsx src/App.jsx src/App.css
git commit -m "feat: weekly 7-day forecast tab"
```
