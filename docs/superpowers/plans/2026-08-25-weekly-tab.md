# 주간 상세 — 2단계: 주간 탭 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 주간 예보 행에 그 날의 최저–최고를 잇는 일교차 막대를 놓고, 행을 탭하면 6시간 구간별 강수확률이 펼쳐지게 한다.

**Architecture:** 1단계가 만든 `buildRangeAxis`와 각 날짜의 `precipBuckets`를 소비한다. 새 계산이나 새 네트워크 호출은 없다. `WeeklyForecast.jsx`가 행을 버튼으로 바꾸고 열린 행의 `dateKey` 하나를 상태로 들며, 스타일은 `App.css`에 더한다.

**Tech Stack:** React 19, Vitest, lucide-react.

**Spec:** `docs/superpowers/specs/2026-08-25-weekly-detail-and-timeline-design.md` (스펙 "구현 단계" 표의 2단계)

## Global Constraints

- $0 원칙: **새 네트워크 호출을 추가하지 않는다.** 필요한 값은 이미 `weatherData.dailyForecast`에 있다.
- 1단계가 만든 `src/services/weeklyDetail.js`와 `src/services/weatherService.js`는 **수정하지 않는다.** 소비만 한다.
- 한 번에 **한 행만** 열린다. 상태는 열린 행의 `dateKey` 하나이며, 같은 행을 다시 누르면 닫힌다.
- `precipBuckets`가 `null`인 날은 펼칠 수 없다. `aria-disabled`로 표시하고 클릭 핸들러를 붙이지 않는다.
- 일교차 막대의 축은 `buildRangeAxis`가 계산한 값을 그대로 쓴다. 컴포넌트에서 백분율을 다시 계산하지 않는다.
- **훅은 컴포넌트 최상단에, early return보다 먼저 호출한다.** 이 저장소에 남은 린트 에러 2건이 정확히 그 실수(`WeatherGraph.jsx`)이므로 되풀이하지 않는다.
- 테스트 실행: `npx vitest run <파일>` (개별), `npm run test:run` (전체). **기준선은 87개 통과**다.
- 린트는 `npm run lint`. **기준선은 에러 2건** (`src/components/WeatherGraph.jsx`의 `react-hooks/rules-of-hooks`). 그 파일은 3단계에서 다루므로 건드리지 않는다. 2건보다 늘어나면 회귀다.
- 저장소에 컴포넌트 테스트 인프라(@testing-library, jsdom)가 없다. 이 단계의 검증은 린트·빌드와 **실제 브라우저에서의 DOM 측정**이다. 이 세션에서 카드 레이아웃이 두 번 깨졌고 두 번 다 측정으로 잡았다.
- 커밋 메시지는 한 줄 요약에 `feat:`/`fix:`/`docs:`/`chore:` 프리픽스. 커밋 시 파일을 명시적으로 지정하고 `git add .`을 쓰지 않는다.

## 소비하는 인터페이스 (1단계에서 이미 존재)

```js
// src/services/weeklyDetail.js
buildRangeAxis(days)
//   -> { domainMin: number, domainMax: number,
//        bars: Array<{left: number, width: number}> } | null
//   bars는 days와 같은 길이·같은 순서. left >= 0, left + width <= 100 이 보장된다.

// weatherData.dailyForecast 의 각 원소
// { dateKey, dayLabel, icon, condition, tempMax, tempMin, prob,
//   hourlyTemps: number[24] | null,
//   precipBuckets: Array<{label: string, prob: number}> | null }
//   precipBuckets의 label 순서는 새벽 / 오전 / 오후 / 밤 이다.
```

---

### Task 1: 일교차 막대가 있는 행

행의 남는 가로 공간에 막대를 놓는다. 막대의 왼쪽 끝이 그 날 최저, 오른쪽 끝이 최고이고 축은 한 주가 공유하므로, 세로로 훑으면 더운 날·추운 날과 일교차가 큰 날이 한눈에 들어온다. 이 태스크는 아직 펼침을 만들지 않는다.

**Files:**
- Modify: `src/components/WeeklyForecast.jsx` (전체 교체)
- Modify: `src/App.css` (`.weekly-row` 그리드 수정, 새 클래스 추가)

**Interfaces:**
- Consumes: `buildRangeAxis(days)` — 위 "소비하는 인터페이스" 참조.
- Produces: `.weekly-item` / `.weekly-row` / `.weekly-sky` / `.weekly-range` / `.weekly-range-fill` / `.weekly-axis-note` 클래스와 그 마크업. Task 2가 `.weekly-row`를 버튼으로 바꾸고 `.weekly-item` 안에 펼침 영역을 더한다.

- [ ] **Step 1: Replace the component**

`src/components/WeeklyForecast.jsx` 전체를 아래로 교체한다:

```jsx
import { buildRangeAxis } from '../services/weeklyDetail';
import { resolveWeatherIcon } from './weatherIcons';

const WeeklyForecast = ({ days }) => {
    if (!Array.isArray(days) || days.length === 0) {
        return (
            <section className="glass-panel weekly-wrapper">
                <p className="weekly-empty">주간 예보를 불러오지 못했어요.</p>
            </section>
        );
    }

    // 축은 서비스가 계산한다 — 여기서 백분율을 다시 구하지 않는다.
    const axis = buildRangeAxis(days);

    return (
        <section className="glass-panel weekly-wrapper">
            <h3 className="section-title">📅 주간 예보</h3>
            <ul className="weekly-list">
                {days.map((day, i) => {
                    const Icon = resolveWeatherIcon(day.icon);
                    const bar = axis?.bars[i];
                    return (
                        <li key={day.dateKey} className="weekly-item">
                            <div className="weekly-row">
                                <span className="weekly-day">{day.dayLabel}</span>
                                <span className="weekly-sky">
                                    <Icon size={18} aria-label={day.condition} />
                                    <span className="weekly-prob">{day.prob}%</span>
                                </span>
                                {/* 최저·최고는 옆에 숫자로 나오므로 막대는 장식이다 */}
                                <span className="weekly-range" aria-hidden="true">
                                    {bar && (
                                        <span
                                            className="weekly-range-fill"
                                            style={{ left: `${bar.left}%`, width: `${bar.width}%` }}
                                        />
                                    )}
                                </span>
                                <span className="weekly-temps">
                                    <span className="temp-min">{day.tempMin}°</span>
                                    <span className="temp-max">{day.tempMax}°</span>
                                </span>
                            </div>
                        </li>
                    );
                })}
            </ul>
            {axis && (
                <p className="weekly-axis-note">
                    막대는 그 날의 최저–최고 구간이에요 · {axis.domainMin}° ~ {axis.domainMax}°
                </p>
            )}
        </section>
    );
};

export default WeeklyForecast;
```

- [ ] **Step 2: Update the styles**

`src/App.css`의 `.weekly-row` 규칙(889-896행)을 아래로 교체한다. 테두리는 `.weekly-item`으로 옮긴다 — Task 2에서 행 아래에 펼침 영역이 들어가면 테두리가 그 아래에 와야 하기 때문이다.

기존:

```css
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
```

교체 후:

```css
.weekly-item {
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
}

.weekly-item:last-child {
    border-bottom: none;
}

.weekly-row {
    display: grid;
    grid-template-columns: 44px auto 1fr auto;
    align-items: center;
    gap: 10px;
    padding: 10px 4px;
}

.weekly-sky {
    display: flex;
    align-items: center;
    gap: 5px;
}
```

그리고 `.weekly-empty` 규칙 뒤에 새 규칙을 더한다:

```css
.weekly-range {
    position: relative;
    display: block;
    height: 6px;
    border-radius: 3px;
    background: rgba(255, 255, 255, 0.1);
    overflow: hidden;
}

.weekly-range-fill {
    position: absolute;
    top: 0;
    bottom: 0;
    border-radius: 3px;
    background: linear-gradient(90deg, #64b5f6, #ff8a80);
}

.weekly-axis-note {
    margin: 12px 0 0;
    font-size: 11px;
    opacity: 0.55;
    text-align: center;
}
```

- [ ] **Step 3: Run the gates**

Run: `npm run test:run` → **87개 통과** (이 태스크는 테스트를 더하지 않는다).
Run: `npm run lint` → 에러 2건 (기준선 유지).
Run: `npm run build` → 성공.

- [ ] **Step 4: Measure the row in a real browser**

이 저장소에서 좁은 폭 레이아웃이 두 번 깨졌다. 눈으로만 보지 말고 재야 한다.

`npm run dev` 로 서버를 띄우고 `http://localhost:5173/` 을 연 뒤 "주간" 탭을 누르고, 브라우저 콘솔에서 아래를 실행한다:

```js
const rows = [...document.querySelectorAll('.weekly-row')];
const out = rows.map((r) => {
    const fill = r.querySelector('.weekly-range-fill');
    const track = r.querySelector('.weekly-range');
    const style = fill ? fill.getAttribute('style') : null;
    return {
        day: r.querySelector('.weekly-day').textContent,
        rowHeight: Math.round(r.getBoundingClientRect().height),
        trackWidth: Math.round(track.getBoundingClientRect().width),
        fillWidth: Math.round(fill.getBoundingClientRect().width),
        fillLeftPx: Math.round(fill.getBoundingClientRect().left - track.getBoundingClientRect().left),
        style
    };
});
console.table(out);
// 막대가 트랙 밖으로 나가지 않는지
console.log('모든 막대가 트랙 안:', out.every((o) => o.fillLeftPx >= -1 && o.fillLeftPx + o.fillWidth <= o.trackWidth + 1));
// 행 높이가 모두 같은지 — 다르면 어딘가 줄바꿈이 났다는 뜻
console.log('행 높이 균일:', new Set(out.map((o) => o.rowHeight)).size === 1);
```

Expected: 7행 모두 같은 높이, `모든 막대가 트랙 안: true`, `행 높이 균일: true`, 그리고 폭이 서로 다른 막대들(일교차가 다르므로).

또한 눈으로 확인한다: 가장 넓은 막대가 최저–최고 차이가 가장 큰 날인지, 그리고 오늘 행의 막대 위치가 그 날 기온대에 맞는지.

확인이 끝나면 dev 서버를 종료한다. 측정 결과를 리포트에 붙인다.

- [ ] **Step 5: Commit**

```bash
git add src/components/WeeklyForecast.jsx src/App.css
git commit -m "feat: show each day's temperature range as a bar on a shared axis"
```

---

### Task 2: 아코디언과 6시간 구간

행을 눌러 펼치면 그 날의 6시간 구간별 강수확률이 나온다. 한 번에 한 행만 열린다.

**Files:**
- Modify: `src/components/WeeklyForecast.jsx` (행을 버튼으로, 펼침 영역 추가)
- Modify: `src/App.css` (버튼 리셋, 펼침 영역 스타일)

**Interfaces:**
- Consumes: Task 1의 `.weekly-item`/`.weekly-row` 구조, 각 날짜의 `precipBuckets`.
- Produces: 없음 (3단계가 이 펼침 영역 안에 그래프를 더한다 — `.weekly-detail` 이 그 자리다).

- [ ] **Step 1: Turn the row into a disclosure button**

`src/components/WeeklyForecast.jsx` 전체를 아래로 교체한다. **`useState`가 early return보다 위에 있다는 점에 주의한다** — 반대로 두면 이 저장소에 이미 두 건 있는 조건부 훅 린트 에러가 하나 더 생긴다.

```jsx
import { useState } from 'react';
import { buildRangeAxis } from '../services/weeklyDetail';
import { resolveWeatherIcon } from './weatherIcons';

const WeeklyForecast = ({ days }) => {
    // 훅은 early return보다 먼저. 열린 행의 dateKey 하나만 들고 있으므로
    // 다른 행을 누르면 이전 행은 저절로 닫힌다.
    const [expandedDateKey, setExpandedDateKey] = useState(null);

    if (!Array.isArray(days) || days.length === 0) {
        return (
            <section className="glass-panel weekly-wrapper">
                <p className="weekly-empty">주간 예보를 불러오지 못했어요.</p>
            </section>
        );
    }

    // 축은 서비스가 계산한다 — 여기서 백분율을 다시 구하지 않는다.
    const axis = buildRangeAxis(days);

    return (
        <section className="glass-panel weekly-wrapper">
            <h3 className="section-title">📅 주간 예보</h3>
            <ul className="weekly-list">
                {days.map((day, i) => {
                    const Icon = resolveWeatherIcon(day.icon);
                    const bar = axis?.bars[i];
                    const expandable = Array.isArray(day.precipBuckets);
                    const isOpen = expandable && expandedDateKey === day.dateKey;
                    const panelId = `weekly-detail-${day.dateKey}`;

                    return (
                        <li key={day.dateKey} className="weekly-item">
                            <button
                                type="button"
                                className="weekly-row"
                                aria-expanded={isOpen}
                                aria-controls={panelId}
                                aria-disabled={!expandable}
                                onClick={
                                    expandable
                                        ? () => setExpandedDateKey(isOpen ? null : day.dateKey)
                                        : undefined
                                }
                            >
                                <span className="weekly-day">{day.dayLabel}</span>
                                <span className="weekly-sky">
                                    <Icon size={18} aria-label={day.condition} />
                                    <span className="weekly-prob">{day.prob}%</span>
                                </span>
                                {/* 최저·최고는 옆에 숫자로 나오므로 막대는 장식이다 */}
                                <span className="weekly-range" aria-hidden="true">
                                    {bar && (
                                        <span
                                            className="weekly-range-fill"
                                            style={{ left: `${bar.left}%`, width: `${bar.width}%` }}
                                        />
                                    )}
                                </span>
                                <span className="weekly-temps">
                                    <span className="temp-min">{day.tempMin}°</span>
                                    <span className="temp-max">{day.tempMax}°</span>
                                </span>
                            </button>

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
                        </li>
                    );
                })}
            </ul>
            {axis && (
                <p className="weekly-axis-note">
                    막대는 그 날의 최저–최고 구간이에요 · {axis.domainMin}° ~ {axis.domainMax}°
                </p>
            )}
        </section>
    );
};

export default WeeklyForecast;
```

- [ ] **Step 2: Style the button and the panel**

`src/App.css`의 `.weekly-row` 규칙에 버튼 리셋을 더한다. Task 1에서 만든 그리드 속성은 그대로 두고 아래 줄들을 추가한다:

```css
.weekly-row {
    display: grid;
    grid-template-columns: 44px auto 1fr auto;
    align-items: center;
    gap: 10px;
    padding: 10px 4px;
    /* 버튼 기본 스타일 제거 — 행처럼 보여야 한다 */
    width: 100%;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
}

.weekly-row[aria-disabled='true'] {
    cursor: default;
    opacity: 0.6;
}
```

그리고 `.weekly-axis-note` 규칙 뒤에 펼침 영역 스타일을 더한다:

```css
.weekly-detail {
    padding: 0 4px 12px;
}

.weekly-buckets {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
}

.weekly-bucket {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 8px 0;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.06);
}

.weekly-bucket-label {
    font-size: 11px;
    opacity: 0.7;
}

.weekly-bucket-prob {
    font-size: 15px;
    font-weight: 700;
    color: #4facfe;
}
```

- [ ] **Step 3: Run the gates**

Run: `npm run test:run` → **87개 통과**.
Run: `npm run lint` → 에러 2건 (기준선 유지). **3건이 나오면 훅을 early return 뒤에 두었다는 뜻이다.**
Run: `npm run build` → 성공.

- [ ] **Step 4: Drive the accordion in a real browser**

`npm run dev` 로 서버를 띄우고 `http://localhost:5173/` 에서 "주간" 탭을 연 뒤, 콘솔에서 아래를 실행한다:

```js
const rows = [...document.querySelectorAll('.weekly-row')];
const openCount = () => document.querySelectorAll('.weekly-detail').length;

console.log('처음 열린 개수 (0이어야 함):', openCount());

rows[2].click();
await new Promise((r) => setTimeout(r, 200));
console.log('세 번째 행 클릭 후 열린 개수 (1):', openCount());
console.log('aria-expanded:', rows[2].getAttribute('aria-expanded'));
const buckets = [...document.querySelectorAll('.weekly-bucket')].map((b) => ({
    label: b.querySelector('.weekly-bucket-label').textContent,
    prob: b.querySelector('.weekly-bucket-prob').textContent,
    height: Math.round(b.getBoundingClientRect().height)
}));
console.table(buckets);
console.log('구간 4개, 라벨 순서 맞음:',
    buckets.length === 4 &&
    buckets.map((b) => b.label).join() === '새벽,오전,오후,밤');
console.log('구간 높이 균일 (줄바꿈 없음):', new Set(buckets.map((b) => b.height)).size === 1);

rows[4].click();
await new Promise((r) => setTimeout(r, 200));
console.log('다른 행 클릭 후 열린 개수 (여전히 1):', openCount());

rows[4].click();
await new Promise((r) => setTimeout(r, 200));
console.log('같은 행 다시 클릭 후 열린 개수 (0):', openCount());
```

Expected: 처음 0개 → 1개 → `aria-expanded="true"` → 구간 4개가 `새벽,오전,오후,밤` 순서에 높이 균일 → 다른 행을 눌러도 1개 → 같은 행을 다시 누르면 0개.

키보드도 확인한다: 행에 Tab으로 포커스를 준 뒤 Enter와 Space가 각각 펼침을 토글하는지. 네이티브 `<button>`이므로 별도 처리 없이 동작해야 한다.

확인이 끝나면 dev 서버를 종료한다. 콘솔 출력과 `console.table` 결과를 리포트에 붙인다.

- [ ] **Step 5: Commit**

```bash
git add src/components/WeeklyForecast.jsx src/App.css
git commit -m "feat: expand a weekly row to its six-hour rain outlook"
```

---

### Task 3: 전체 확인과 서명 APK

2단계가 끝나면 주간 탭이 쓸 수 있는 상태가 된다. 기기에 넣을 APK까지 만들어 마무리한다.

**Files:**
- 소스 변경 없음. 빌드 산출물만 생성된다.

**Interfaces:**
- Consumes: Task 1-2의 모든 변경.
- Produces: `android/app/build/outputs/apk/release/app-release.apk` — 서명된 릴리스 APK.

- [ ] **Step 1: Verify the full gate set**

Run: `npm run test:run` → 87개 통과.
Run: `npm run lint` → 에러 2건.
Run: `npm run build` → 성공.

- [ ] **Step 2: Check the today tab did not regress**

주간 탭만 바꿨지만 같은 화면 안에 있으므로 한 번 본다. `npm run dev` 후 "오늘" 탭에서 확인한다:

1. 현재 날씨 카드, 브리핑 카드가 정상인지
2. "남은 하루 예보" 또는 "내일 미리보기" 패널이 카드 2장으로 뜨고 줄바꿈이 없는지
3. "어제 예보 검증" 카드가 정상인지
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
```

Expected: `Signer #1 certificate DN: CN=jh.kang, OU=mindgolem, O=mindgolem, L=bundang, ST=seongnam, C=82`

번들에 이번 변경이 들어갔는지도 본다:

```bash
grep -c "막대는 그 날의 최저" android/app/src/main/assets/public/assets/*.js
```

Expected: 1 이상.

- [ ] **Step 5: Mark the plan complete and commit**

```bash
sed -i 's/^- \[ \] \*\*Step/- [x] **Step/' docs/superpowers/plans/2026-08-25-weekly-tab.md
git add docs/superpowers/plans/2026-08-25-weekly-tab.md
git commit -m "docs: mark the weekly tab plan as executed"
```
