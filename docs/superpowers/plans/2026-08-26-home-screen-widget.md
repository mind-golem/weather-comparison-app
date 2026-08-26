# 홈 화면 위젯 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 홈 화면에서 앱을 열지 않고도 지금 날씨와 어제 대비를 훑을 수 있는 4x1 위젯을 만든다.

**Architecture:** 앱이 갱신에 성공할 때마다 요약 JSON 하나를 SharedPreferences(`CapacitorStorage`)에 남기고, 네이티브 `AppWidgetProvider`가 30분마다 그걸 다시 읽어 그린다. 무엇을 보여줄지 정하는 계산은 `widgetSummary.js` 순수 함수에 두어 vitest로 검증하고, 네이티브는 받은 값을 그리기만 한다. 앱에서 위젯으로 신호를 보내는 배선은 두지 않는다.

**Tech Stack:** React 19, Vitest, `@capacitor/preferences`, Android `AppWidgetProvider` + `RemoteViews` (Java).

**Spec:** `docs/superpowers/specs/2026-08-26-home-screen-widget-design.md`

## Global Constraints

- $0 원칙: 백엔드 서버 금지, 유료 API 키 금지. **위젯은 네트워크를 직접 호출하지 않는다** — 앱이 남긴 값만 읽는다.
- 위젯은 부가물이다. 어떤 실패도 앱의 날씨 표시를 막지 않는다. 에러 UI 없음, `console.warn`만.
- 저장 키는 `widgetSummary` **하나**다. 여러 키로 쪼개지 않는다.
- `updatedAt`은 **epoch 밀리초(숫자)** 로 저장한다. ISO 문자열이 아니다 — 위젯이 Java에서 파싱 없이 뺄셈해야 한다.
- 상대 시간("3시간 전")은 **위젯이 계산한다.** 앱이 문자열로 저장하면 30분 뒤에도 같은 문구로 남는다.
- 날씨 아이콘은 **이모지**를 쓴다. 벡터 드로어블을 새로 만들지 않는다.
- 오래됨 표시는 `RemoteViews.setTextColor`로만 한다. 알파나 배경 조작은 `RemoteViews`에서 제약이 많다.
- 기존 앱 화면(`App.jsx`, 컴포넌트들)은 **건드리지 않는다.** 이 작업은 저장 한 줄과 네이티브 신규 파일들이다.
- 테스트 실행: `npx vitest run <파일>` (개별), `npm run test:run` (전체). **시작 기준선은 93개 통과**다.
- 린트는 `npm run lint`. **기준선은 에러 0건.** 0보다 늘어나면 회귀다.
- 커밋 메시지는 한 줄 요약에 `feat:`/`fix:`/`docs:`/`chore:` 프리픽스. 커밋 시 파일을 명시적으로 지정하고 `git add .`을 쓰지 않는다.
- **네이티브 코드는 이 저장소에 테스트 경로가 없다.** 브라우저에서도 볼 수 없다. Task 3 이후의 검증은 실기기 확인뿐이다.

## 확인된 전제

`@capacitor/preferences` 8.0.1이 키를 가공하지 않고 SharedPreferences에 그대로 넣는다는 것을 소스로 확인했다.

```java
// Preferences.java:17
this.preferences = context.getSharedPreferences(configuration.group, Activity.MODE_PRIVATE);
// PreferencesConfiguration.java:9
DEFAULTS.group = "CapacitorStorage";
// set(): editor.putString(key, value)
```

따라서 위젯에서 `context.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE).getString("widgetSummary", null)` 로 읽으면 된다.

## 소비하는 기존 값

```js
// weatherData (fetchWeatherByCoords + dailyForecast 합류 결과)
// {
//   current: { temp, condition, humidity, windSpeed, feelsLike, description, icon, timeStr },
//   currentLocHour: number,                       // 0..23
//   todayByHalfHour: [{ displayTime, temp, prob, ... }],      // 48개
//   yesterdayByHalfHour: [{ displayTime, temp, prob, ... }],  // 48개
//   dailyForecast: [{ dateKey, dayLabel, icon, condition, tempMax, tempMin, prob, ... }] | null
// }
// current.icon 은 'Sun' | 'CloudSun' | 'Cloud' | 'CloudRain' | 'Rain' | 'Snow' 중 하나다.
// 반나절 배열의 현재 인덱스는 currentLocHour * 2 이다.
```

---

### Task 1: `buildWidgetSummary` — 위젯이 읽을 요약

무엇을 보여줄지 정하는 계산 전부를 여기 모은다. 순수 함수라 vitest로 덮이고, 네이티브는 이 결과를 그리기만 하면 된다.

**Files:**
- Create: `src/services/widgetSummary.js`
- Test: `src/services/widgetSummary.test.js`

**Interfaces:**
- Consumes: 없음.
- Produces: `buildWidgetSummary(data, locationName)` → 아래 객체 또는 `null`. Task 2가 이것을 JSON으로 직렬화해 저장하고, Task 3의 위젯이 같은 필드 이름으로 읽는다.
  ```
  { place: string, temp: number, icon: string, condition: string,
    delta: number|null, tempMax: number|null, tempMin: number|null,
    prob: number|null, updatedAt: number }
  ```

- [ ] **Step 1: Write the failing tests**

`src/services/widgetSummary.test.js` 생성:

```js
import { describe, expect, it } from 'vitest';
import { buildWidgetSummary } from './widgetSummary';

const halfHour = (count, base) =>
    Array.from({ length: count }, (_, i) => ({
        displayTime: `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`,
        temp: base + i
    }));

// currentLocHour 12 -> 인덱스 24. today[24]=44, yesterday[24]=39 이므로 delta는 +5.
const makeData = (over = {}) => ({
    current: { temp: 25, condition: '흐림', icon: 'Cloud' },
    currentLocHour: 12,
    todayByHalfHour: halfHour(48, 20),
    yesterdayByHalfHour: halfHour(48, 15),
    dailyForecast: [{ dateKey: '2026-08-26', dayLabel: '오늘', tempMax: 30, tempMin: 24, prob: 40 }],
    ...over
});

describe('buildWidgetSummary', () => {
    it('fills every field from a complete weather payload', () => {
        const s = buildWidgetSummary(makeData(), '서울');

        expect(s.place).toBe('서울');
        expect(s.temp).toBe(25);
        expect(s.icon).toBe('Cloud');
        expect(s.condition).toBe('흐림');
        expect(s.tempMax).toBe(30);
        expect(s.tempMin).toBe(24);
        expect(s.prob).toBe(40);
    });

    it('takes the delta at the current half-hour index', () => {
        // currentLocHour 12 -> index 24 -> 44 - 39 = 5
        expect(buildWidgetSummary(makeData(), '서울').delta).toBe(5);
    });

    it('stores updatedAt as epoch milliseconds so the widget can subtract without parsing', () => {
        const before = Date.now();
        const s = buildWidgetSummary(makeData(), '서울');

        expect(typeof s.updatedAt).toBe('number');
        expect(s.updatedAt).toBeGreaterThanOrEqual(before);
        expect(s.updatedAt).toBeLessThanOrEqual(Date.now());
    });

    it('leaves delta null but keeps the rest when yesterday is missing', () => {
        const s = buildWidgetSummary(makeData({ yesterdayByHalfHour: null }), '서울');

        expect(s.delta).toBeNull();
        expect(s.temp).toBe(25);
        expect(s.tempMax).toBe(30);
    });

    it('leaves the daily fields null but keeps the rest when there is no daily forecast', () => {
        const s = buildWidgetSummary(makeData({ dailyForecast: null }), '서울');

        expect(s.tempMax).toBeNull();
        expect(s.tempMin).toBeNull();
        expect(s.prob).toBeNull();
        expect(s.temp).toBe(25);
        expect(s.delta).toBe(5);
    });

    it('returns null without the pieces it cannot do without', () => {
        expect(buildWidgetSummary(null, '서울')).toBeNull();
        expect(buildWidgetSummary(makeData({ current: null }), '서울')).toBeNull();
        expect(buildWidgetSummary(makeData({ todayByHalfHour: null }), '서울')).toBeNull();
    });

    it('does not throw when the current index falls outside the arrays', () => {
        const s = buildWidgetSummary(makeData({ currentLocHour: 99 }), '서울');

        expect(s).not.toBeNull();
        expect(s.delta).toBeNull();
        expect(s.temp).toBe(25);
    });

    it('tolerates a missing location name', () => {
        expect(buildWidgetSummary(makeData(), undefined).place).toBe('');
    });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/services/widgetSummary.test.js`
Expected: FAIL — `widgetSummary.js` 모듈이 없어 import 에러가 난다.

- [ ] **Step 3: Implement**

`src/services/widgetSummary.js` 생성:

```js
// 홈 화면 위젯이 읽을 요약. 무엇을 보여줄지 정하는 계산은 전부 여기 있고,
// 네이티브 위젯은 이 결과를 그리기만 한다.

/**
 * @param {object} data weatherData (current, currentLocHour, todayByHalfHour, yesterdayByHalfHour, dailyForecast)
 * @param {string} locationName 표시할 지역 이름
 * @returns {{place: string, temp: number, icon: string, condition: string,
 *            delta: number|null, tempMax: number|null, tempMin: number|null,
 *            prob: number|null, updatedAt: number} | null}
 */
export const buildWidgetSummary = (data, locationName) => {
    if (!data?.current || !Array.isArray(data.todayByHalfHour)) return null;

    const hour = Number(data.currentLocHour);
    const index = Number.isFinite(hour) ? hour * 2 : 0;
    const todayPoint = data.todayByHalfHour[index];
    const yesterdayPoint = Array.isArray(data.yesterdayByHalfHour)
        ? data.yesterdayByHalfHour[index]
        : null;

    const todayTemp = Number(todayPoint?.temp);
    const yesterdayTemp = Number(yesterdayPoint?.temp);
    const delta =
        Number.isFinite(todayTemp) && Number.isFinite(yesterdayTemp)
            ? Math.round(todayTemp - yesterdayTemp)
            : null;

    const todayForecast = Array.isArray(data.dailyForecast) ? data.dailyForecast[0] : null;

    return {
        place: String(locationName ?? ''),
        temp: Number(data.current.temp),
        icon: String(data.current.icon ?? 'Cloud'),
        condition: String(data.current.condition ?? ''),
        delta,
        tempMax: todayForecast ? todayForecast.tempMax : null,
        tempMin: todayForecast ? todayForecast.tempMin : null,
        prob: todayForecast ? todayForecast.prob : null,
        // 위젯이 Java에서 파싱 없이 뺄셈할 수 있도록 숫자로 남긴다
        updatedAt: Date.now()
    };
};
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/services/widgetSummary.test.js` → 전체 PASS.
Run: `npm run test:run` → **101개 통과** (93 + 8).
Run: `npm run lint` → 에러 0건.

- [ ] **Step 5: Commit**

```bash
git add src/services/widgetSummary.js src/services/widgetSummary.test.js
git commit -m "feat: build the summary the home screen widget reads"
```

---

### Task 2: 갱신할 때마다 요약을 남기기

`@capacitor/preferences`를 붙이고, 날씨 갱신이 성공한 자리에서 요약을 저장한다.

**Files:**
- Modify: `package.json` (의존성 추가 — `npm install`이 처리)
- Modify: `src/hooks/useWeatherData.js:1-7` (import과 상수), `src/hooks/useWeatherData.js:124` (`writeCache(envelope)` 다음 줄)

**Interfaces:**
- Consumes: Task 1의 `buildWidgetSummary(data, locationName)`.
- Produces: SharedPreferences `CapacitorStorage`의 `widgetSummary` 키에 요약 JSON 문자열. Task 3의 위젯이 이것을 읽는다.

- [ ] **Step 1: Install the plugin**

```bash
npm install @capacitor/preferences
npx cap sync android
```

Expected: `@capacitor/preferences`가 `package.json`의 `dependencies`에 들어가고, `cap sync`가 플러그인을 안드로이드 프로젝트에 등록한다. 동기화 출력에 `@capacitor/preferences`가 보여야 한다.

- [ ] **Step 2: Wire it into the refresh path**

`src/hooks/useWeatherData.js` 상단 import 세 줄 아래(3행 다음)에 추가한다:

```js
import { Preferences } from '@capacitor/preferences';
import { buildWidgetSummary } from '../services/widgetSummary';
```

`CACHE_TTL_MS` 상수 아래(7행 다음)에 키를 더한다:

```js
const WIDGET_SUMMARY_KEY = 'widgetSummary';
```

그리고 `writeCache` 함수 정의들 근처, `refreshByCoords` 바깥의 모듈 스코프에 저장 함수를 둔다:

```js
// 위젯은 부가물이다. 저장에 실패해도 날씨 갱신 흐름을 막지 않는다.
const writeWidgetSummary = async (data, locationName) => {
    const summary = buildWidgetSummary(data, locationName);
    if (!summary) return;
    try {
        await Preferences.set({ key: WIDGET_SUMMARY_KEY, value: JSON.stringify(summary) });
    } catch (error) {
        console.warn('Widget summary write skipped:', error);
    }
};
```

마지막으로 124행 `writeCache(envelope);` 바로 다음 줄에 호출을 넣는다. **await 하지 않는다** — 위젯 저장이 날씨 표시를 지연시키면 안 된다:

```js
            writeCache(envelope);
            writeWidgetSummary(data, nextLocationName);
            return true;
```

- [ ] **Step 3: Run the gates**

Run: `npm run test:run` → 101개 통과 (이 태스크는 테스트를 더하지 않는다).
Run: `npm run lint` → 에러 0건.
Run: `npm run build` → 성공.

- [ ] **Step 4: Confirm the value actually lands**

웹에서는 `@capacitor/preferences`가 localStorage로 떨어지므로 저장 자체는 브라우저에서 확인할 수 있다. `npm run dev` 후 `http://localhost:5173/` 을 열고 날씨가 뜬 뒤 콘솔에서 실행한다:

```js
const raw = Object.keys(localStorage)
    .filter((k) => k.includes('widgetSummary'))
    .map((k) => ({ key: k, value: localStorage.getItem(k) }));
console.log(JSON.stringify(raw, null, 2));
const s = JSON.parse(raw[0].value);
console.log('updatedAt이 숫자인가:', typeof s.updatedAt === 'number');
console.log('필드:', Object.keys(s).sort().join(', '));
```

Expected: 값이 하나 있고, `updatedAt이 숫자인가: true`, 필드가 `condition, delta, icon, place, prob, temp, tempMax, tempMin, updatedAt` 아홉 개.

(브라우저의 키 이름에는 접두사가 붙을 수 있다. 안드로이드에서는 Task 3에서 확인한 대로 접두사 없이 `widgetSummary`로 들어간다.)

확인 후 dev 서버를 종료한다.

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json src/hooks/useWeatherData.js android/app/src/main/assets/capacitor.plugins.json
git commit -m "feat: leave a widget summary behind on every successful refresh"
```

`cap sync`가 안드로이드 쪽 파일을 더 건드렸다면 `git status --short`로 확인해 관련된 것만 함께 스테이징한다.

---

### Task 3: 네이티브 위젯

`AppWidgetProvider`와 `RemoteViews` 레이아웃을 만든다. 이 저장소에서 처음 쓰는 스택이다.

**Files:**
- Create: `android/app/src/main/java/com/korea/weather/WeatherWidgetProvider.java`
- Create: `android/app/src/main/res/layout/widget_weather.xml`
- Create: `android/app/src/main/res/xml/weather_widget_info.xml`
- Create: `android/app/src/main/res/drawable/widget_background.xml`
- Create: `android/app/src/main/res/values/colors.xml`
- Modify: `android/app/src/main/res/values/strings.xml`
- Modify: `android/app/src/main/AndroidManifest.xml`

**Interfaces:**
- Consumes: Task 2가 SharedPreferences `CapacitorStorage`의 `widgetSummary`에 남긴 JSON.
- Produces: 없음 (최종 소비자).

- [ ] **Step 1: Add the colors**

`android/app/src/main/res/values/colors.xml` 생성:

```xml
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="widget_bg">#E60F172A</color>
    <color name="widget_text">#FFFFFFFF</color>
    <color name="widget_text_dim">#66FFFFFF</color>
</resources>
```

- [ ] **Step 2: Add the background shape**

`android/app/src/main/res/drawable/widget_background.xml` 생성:

```xml
<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="@color/widget_bg" />
    <corners android:radius="20dp" />
</shape>
```

- [ ] **Step 3: Add the widget strings**

`android/app/src/main/res/values/strings.xml`의 `</resources>` 앞에 두 줄을 더한다. `app_name`은 `korea-weather-app`이라 위젯 목록에 그대로 쓰기엔 어울리지 않으므로 별도 라벨을 둔다:

```xml
    <string name="widget_label">오늘어때</string>
    <string name="widget_description">지금 날씨와 어제 대비를 한 줄로</string>
    <string name="widget_empty">오늘어때 · 앱을 한 번 열어주세요</string>
```

- [ ] **Step 4: Add the layout**

`android/app/src/main/res/layout/widget_weather.xml` 생성. `RemoteViews`가 허용하는 뷰만 쓴다 — `FrameLayout`, `LinearLayout`, `TextView`:

```xml
<?xml version="1.0" encoding="utf-8"?>
<FrameLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:id="@+id/widget_root"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:background="@drawable/widget_background"
    android:padding="12dp">

    <LinearLayout
        android:id="@+id/widget_content"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_gravity="center_vertical"
        android:orientation="horizontal">

        <TextView
            android:id="@+id/widget_temp"
            android:layout_width="wrap_content"
            android:layout_height="wrap_content"
            android:layout_gravity="center_vertical"
            android:layout_marginEnd="12dp"
            android:textColor="@color/widget_text"
            android:textSize="28sp"
            android:textStyle="bold"
            android:text="--°" />

        <LinearLayout
            android:layout_width="0dp"
            android:layout_height="wrap_content"
            android:layout_weight="1"
            android:layout_gravity="center_vertical"
            android:orientation="vertical">

            <LinearLayout
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:orientation="horizontal">

                <TextView
                    android:id="@+id/widget_head"
                    android:layout_width="0dp"
                    android:layout_height="wrap_content"
                    android:layout_weight="1"
                    android:maxLines="1"
                    android:ellipsize="end"
                    android:textColor="@color/widget_text"
                    android:textSize="12sp" />

                <TextView
                    android:id="@+id/widget_age"
                    android:layout_width="wrap_content"
                    android:layout_height="wrap_content"
                    android:layout_marginStart="8dp"
                    android:maxLines="1"
                    android:textColor="@color/widget_text_dim"
                    android:textSize="11sp" />
            </LinearLayout>

            <TextView
                android:id="@+id/widget_detail"
                android:layout_width="match_parent"
                android:layout_height="wrap_content"
                android:layout_marginTop="2dp"
                android:maxLines="1"
                android:ellipsize="end"
                android:textColor="@color/widget_text"
                android:textSize="12sp" />
        </LinearLayout>
    </LinearLayout>

    <TextView
        android:id="@+id/widget_empty"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:layout_gravity="center"
        android:gravity="center"
        android:textColor="@color/widget_text_dim"
        android:textSize="13sp"
        android:visibility="gone"
        android:text="@string/widget_empty" />
</FrameLayout>
```

- [ ] **Step 5: Add the widget metadata**

`android/app/src/main/res/xml/weather_widget_info.xml` 생성. `targetCellWidth`·`previewLayout`·`description`은 API 31+ 전용이지만 낮은 버전에서는 무시되므로 `minWidth`/`minHeight`를 함께 둔다 (이 앱의 `minSdkVersion`은 24):

```xml
<?xml version="1.0" encoding="utf-8"?>
<appwidget-provider xmlns:android="http://schemas.android.com/apk/res/android"
    android:minWidth="250dp"
    android:minHeight="40dp"
    android:targetCellWidth="4"
    android:targetCellHeight="1"
    android:updatePeriodMillis="1800000"
    android:resizeMode="horizontal"
    android:widgetCategory="home_screen"
    android:initialLayout="@layout/widget_weather"
    android:previewLayout="@layout/widget_weather"
    android:description="@string/widget_description" />
```

- [ ] **Step 6: Write the provider**

`android/app/src/main/java/com/korea/weather/WeatherWidgetProvider.java` 생성:

```java
package com.korea.weather;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

/**
 * 앱이 SharedPreferences에 남긴 요약을 읽어 그린다.
 * 네트워크를 직접 부르지 않는다 — 값은 앱이 갱신할 때만 새로워진다.
 */
public class WeatherWidgetProvider extends AppWidgetProvider {

    // @capacitor/preferences 가 쓰는 기본 그룹 이름
    private static final String PREFS_NAME = "CapacitorStorage";
    private static final String SUMMARY_KEY = "widgetSummary";
    private static final long STALE_AFTER_MS = 6L * 60L * 60L * 1000L;

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] widgetIds) {
        RemoteViews views = buildViews(context);
        for (int id : widgetIds) {
            manager.updateAppWidget(id, views);
        }
    }

    private RemoteViews buildViews(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_weather);

        Intent open = new Intent(context, MainActivity.class);
        PendingIntent pending = PendingIntent.getActivity(
            context,
            0,
            open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, pending);

        String raw = context
            .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(SUMMARY_KEY, null);
        if (raw == null) {
            return showEmpty(views);
        }

        try {
            JSONObject summary = new JSONObject(raw);

            long updatedAt = summary.optLong("updatedAt", 0L);
            long age = System.currentTimeMillis() - updatedAt;
            boolean stale = updatedAt <= 0L || age > STALE_AFTER_MS;
            int textColor = context.getColor(stale ? R.color.widget_text_dim : R.color.widget_text);

            views.setViewVisibility(R.id.widget_empty, View.GONE);
            views.setViewVisibility(R.id.widget_content, View.VISIBLE);

            views.setTextViewText(R.id.widget_temp, summary.optInt("temp") + "°");
            views.setTextColor(R.id.widget_temp, textColor);

            views.setTextViewText(R.id.widget_head, headLine(summary));
            views.setTextColor(R.id.widget_head, textColor);

            views.setTextViewText(R.id.widget_age, relativeTime(age));
            views.setTextColor(R.id.widget_age, context.getColor(R.color.widget_text_dim));

            views.setTextViewText(R.id.widget_detail, detailLine(summary));
            views.setTextColor(R.id.widget_detail, textColor);

            return views;
        } catch (Exception e) {
            // 위젯은 부가물이다. 깨진 값이 있어도 죽지 않고 안내 문구로 떨어진다.
            return showEmpty(views);
        }
    }

    private RemoteViews showEmpty(RemoteViews views) {
        views.setViewVisibility(R.id.widget_content, View.GONE);
        views.setViewVisibility(R.id.widget_empty, View.VISIBLE);
        return views;
    }

    private static String headLine(JSONObject summary) {
        StringBuilder head = new StringBuilder();
        head.append(emojiFor(summary.optString("icon", "Cloud")));
        String condition = summary.optString("condition", "");
        if (!condition.isEmpty()) {
            head.append(' ').append(condition);
        }
        String place = summary.optString("place", "");
        if (!place.isEmpty()) {
            head.append(" · ").append(place);
        }
        return head.toString();
    }

    private static String detailLine(JSONObject summary) {
        StringBuilder detail = new StringBuilder();

        if (!summary.isNull("delta")) {
            int delta = summary.optInt("delta");
            if (delta > 0) {
                detail.append("어제보다 ").append(delta).append("° 높음");
            } else if (delta < 0) {
                detail.append("어제보다 ").append(-delta).append("° 낮음");
            } else {
                detail.append("어제와 같음");
            }
        }

        if (!summary.isNull("tempMax") && !summary.isNull("tempMin")) {
            if (detail.length() > 0) detail.append("   ");
            detail.append("↑").append(summary.optInt("tempMax"))
                  .append(" ↓").append(summary.optInt("tempMin"));
        }

        if (!summary.isNull("prob")) {
            if (detail.length() > 0) detail.append("   ");
            detail.append("☔ ").append(summary.optInt("prob")).append("%");
        }

        return detail.toString();
    }

    /** 앱이 저장한 값은 문자열이라 30분 뒤에도 그대로다. 나이는 매번 여기서 계산한다. */
    private static String relativeTime(long ageMs) {
        if (ageMs < 0L) return "방금";
        long minutes = ageMs / 60000L;
        if (minutes < 10L) return "방금";
        if (minutes < 60L) return minutes + "분 전";
        long hours = minutes / 60L;
        if (hours < 24L) return hours + "시간 전";
        long days = hours / 24L;
        if (days < 2L) return "어제";
        return days + "일 전";
    }

    /** weatherService의 getWeatherDescription이 내보내는 아이콘 이름을 이모지로 옮긴다. */
    private static String emojiFor(String icon) {
        switch (icon) {
            case "Sun":
                return "☀️";
            case "CloudSun":
                return "⛅";
            case "CloudRain":
            case "Rain":
                return "🌧️";
            case "Snow":
                return "🌨️";
            case "Cloud":
            default:
                return "☁️";
        }
    }
}
```

- [ ] **Step 7: Register the receiver**

`android/app/src/main/AndroidManifest.xml`의 `<provider ... FileProvider ... />` 블록 **다음**, `</application>` 앞에 추가한다:

```xml
        <receiver
            android:name=".WeatherWidgetProvider"
            android:exported="false"
            android:label="@string/widget_label">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/weather_widget_info" />
        </receiver>
```

- [ ] **Step 8: Build and check it compiles**

Run: `npm run build`
Run: `npx cap sync android`
Run: `cd android && ./gradlew assembleRelease --no-daemon`

Expected: `BUILD SUCCESSFUL`. 자바 컴파일 에러가 나면 대개 `R.id.*`/`R.color.*` 이름이 레이아웃·colors.xml과 어긋난 경우다.

또한 웹 쪽 게이트가 그대로인지 확인한다:
Run: `npm run test:run` → 101개 통과.
Run: `npm run lint` → 에러 0건.

- [ ] **Step 9: Commit**

```bash
git add android/app/src/main/java/com/korea/weather/WeatherWidgetProvider.java \
        android/app/src/main/res/layout/widget_weather.xml \
        android/app/src/main/res/xml/weather_widget_info.xml \
        android/app/src/main/res/drawable/widget_background.xml \
        android/app/src/main/res/values/colors.xml \
        android/app/src/main/res/values/strings.xml \
        android/app/src/main/AndroidManifest.xml
git commit -m "feat: add a 4x1 home screen widget"
```

---

### Task 4: 실기기 확인과 배포

이 저장소에는 네이티브 테스트 경로가 없고 브라우저에서도 볼 수 없다. 위젯의 검증은 실기기뿐이다.

**Files:**
- 소스 변경 없음. 빌드 산출물만 생성된다.

**Interfaces:**
- Consumes: Task 1-3의 모든 변경.
- Produces: `android/app/build/outputs/apk/release/app-release.apk` — 서명된 릴리스 APK.

- [x] **Step 1: Verify the gates**

Run: `npm run test:run` → 101개 통과.
Run: `npm run lint` → 에러 0건.
Run: `npm run build` → 성공.

- [x] **Step 2: Build and sign**

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleRelease --no-daemon
```

Expected: `BUILD SUCCESSFUL`. 서명은 `android/keystore.properties`(gitignore 대상, 로컬에 존재)에서 읽는다.

- [x] **Step 3: Verify the APK carries the widget**

```bash
"$LOCALAPPDATA/Android/Sdk/build-tools/36.1.0/apksigner.bat" verify --print-certs \
  android/app/build/outputs/apk/release/app-release.apk
"$LOCALAPPDATA/Android/Sdk/build-tools/36.1.0/aapt2.exe" dump xmltree \
  android/app/build/outputs/apk/release/app-release.apk --file AndroidManifest.xml \
  | grep -A3 -i receiver
```

Expected: 서명이 `CN=jh.kang, OU=mindgolem, O=mindgolem, L=bundang, ST=seongnam, C=82` 이고, 매니페스트 덤프에 `WeatherWidgetProvider` receiver가 보인다.

- [ ] **Step 4: Check it on the phone**

APK를 설치한 뒤 확인한다. 이 목록이 이 태스크의 산출물이다 — 각 항목의 결과를 리포트에 적는다:

1. 앱을 한 번 열어 날씨를 받는다
2. 홈 화면 길게 누르기 → 위젯 → **오늘어때** → 4x1 배치
3. 기온·이모지·날씨·지역·어제 대비·↑최고 ↓최저·☔강수확률·`방금`이 모두 뜨는지
4. 4x1에서 글자가 잘리거나 두 줄로 접히지 않는지. 5x1로 늘렸을 때도 확인
5. 위젯을 탭하면 앱이 열리는지
6. 이모지가 정상으로 보이는지 (기기 폰트에 따라 모양은 달라도 네모(□)로 깨지면 안 된다)

스펙의 수동 확인 목록에는 두 항목이 더 있다. 둘 다 기기 상태를 되돌려야 하는 확인이라 **선택으로 둔다** — 건너뛰기로 했다면 리포트에 그렇게 적는다.

7. (선택) 앱 데이터를 지운 뒤 위젯만 남겼을 때 `오늘어때 · 앱을 한 번 열어주세요`가 뜨는지
8. (선택) 기기 시계를 6시간 이상 앞으로 돌렸을 때 위젯 글자가 흐려지는지

- [x] **Step 5: Copy the APK to Google Drive**

```bash
cp android/app/build/outputs/apk/release/app-release.apk \
   "G:/내 드라이브/00. Kang/오늘어때-2026-08-26.apk"
```

같은 이름의 기존 파일을 덮어쓰므로, 복사 후 크기와 SHA256을 원본과 대조해 확인한다.

- [x] **Step 6: Mark the plan complete and commit**

```bash
sed -i 's/^- \[ \] \*\*Step/- [x] **Step/' docs/superpowers/plans/2026-08-26-home-screen-widget.md
git add docs/superpowers/plans/2026-08-26-home-screen-widget.md
git commit -m "docs: mark the home screen widget plan as executed"
```
