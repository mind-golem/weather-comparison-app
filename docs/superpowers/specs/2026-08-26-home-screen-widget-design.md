# 홈 화면 위젯 Design Spec

**작성일:** 2026-08-26

## 목표

홈 화면에서 앱을 열지 않고도 지금 날씨를 훑을 수 있는 가로로 긴 위젯(4x1, 가로 확장 가능)을 만든다.

## 왜 이 구조인가

안드로이드 홈 화면 위젯은 `RemoteViews`로만 그려진다. `TextView`·`ImageView`·`LinearLayout` 수준만 허용되고 WebView도 SVG도 쓸 수 없다. 즉 위젯은 **웹으로 만들 수 없고 Java + XML 레이아웃으로 따로 써야 한다.** 이 저장소의 네이티브 코드는 현재 `MainActivity` 5줄이 전부다.

데이터도 그대로는 못 쓴다. 앱은 날씨를 웹뷰 내부 `localStorage`(`WEATHER_CACHE_V2`)에 저장하는데, 네이티브 위젯이 읽을 수 없는 저장소다.

세 가지 경로를 검토했다.

| 방식 | 내용 | 판단 |
|---|---|---|
| **A. 앱이 요약을 남기고 위젯이 읽기** | `@capacitor/preferences` → SharedPreferences → 위젯이 읽음 | **채택** |
| B. 위젯이 직접 API 호출 | Java로 HTTP·JSON·위치·스케줄링 재구현 | 날씨 로직이 JS와 Java 두 벌로 갈라진다 |
| C. A + WorkManager 주기 갱신 | 앱을 안 열어도 최신 유지 | 작업량이 크게 늘고 Doze·배터리 최적화 대응이 따라붙는다 |

B는 이 저장소가 지켜온 "계산은 순수 함수 한 곳에" 구조를 정면으로 깬다. A의 약점(앱을 안 열면 값이 오래됨)은 위젯이 데이터 나이를 드러내는 것으로 감당한다. 나중에 아쉬우면 C로 올릴 수 있고, 그때 A의 저장 포맷을 그대로 재사용한다.

### A안의 전제는 코드로 확인했다

`@capacitor/preferences` 8.0.1 소스:

```java
// Preferences.java:17
this.preferences = context.getSharedPreferences(configuration.group, Activity.MODE_PRIVATE);
// PreferencesConfiguration.java:9
DEFAULTS.group = "CapacitorStorage";

public void set(String key, String value) { ... editor.putString(key, value) ... }
```

키를 가공하지 않고 그대로 `putString` 한다. `MODE_PRIVATE`는 같은 앱만 읽을 수 있다는 뜻이고 위젯은 같은 앱이므로, 위젯에서 이렇게 읽으면 된다.

```java
context.getSharedPreferences("CapacitorStorage", Context.MODE_PRIVATE).getString("widgetSummary", null)
```

## 구조

```
useWeatherData (갱신 성공 경로)
  └─ buildWidgetSummary(data, locationName)     순수 함수 · vitest로 검증
       └─ Preferences.set({ key: 'widgetSummary', value: JSON })
            └─ SharedPreferences "CapacitorStorage"
                 └─ WeatherWidgetProvider (Java)   30분마다 다시 읽어 그린다
```

앱에서 위젯으로 갱신 신호를 보내는 배선은 두지 않는다. 위젯의 `updatePeriodMillis`(30분)가 주기적으로 SharedPreferences를 다시 읽으므로, 앱이 값을 갱신해두면 다음 주기에 반영된다. 커스텀 Capacitor 플러그인이 필요 없다.

## 저장 포맷

키 `widgetSummary` 하나에 JSON 문자열 하나를 넣는다. 여러 키로 쪼개지 않는다 — 위젯이 한 번 읽어 한 번 파싱하면 되고, 필드가 서로 어긋난 상태로 읽힐 여지가 없다.

```json
{
  "place": "서울",
  "temp": 25,
  "icon": "Cloud",
  "condition": "흐림",
  "delta": -1,
  "tempMax": 30,
  "tempMin": 24,
  "prob": 40,
  "updatedAt": 1787701234567
}
```

- `delta` — 어제 같은 시각 대비 기온 차. `todayByHalfHour[i].temp - yesterdayByHalfHour[i].temp` (`i = currentLocHour * 2`). 앱의 브리핑 문구가 쓰는 것과 같은 값이다.
- `updatedAt` — epoch 밀리초. **ISO 문자열이 아니라 숫자로 저장한다.** 위젯이 Java에서 파싱 없이 바로 뺄셈할 수 있어야 한다.
- `icon` — `getWeatherDescription`이 내보내는 이름(`Sun`/`CloudSun`/`Cloud`/`CloudRain`/`Rain`/`Snow`).

### `buildWidgetSummary(data, locationName)`

`src/services/widgetSummary.js` 에 두는 순수 함수. 위 객체 또는 `null`을 반환한다.

`data.current`가 없거나 `todayByHalfHour`가 배열이 아니면 `null`. `dailyForecast`가 없으면 `tempMax`·`tempMin`·`prob`을 `null`로 두고 나머지는 채운다 — 현재 기온만이라도 보여주는 편이 아무것도 안 보여주는 것보다 낫다. `yesterdayByHalfHour`가 없으면 `delta`를 `null`로 둔다.

`updatedAt`은 인자로 받지 않고 함수 안에서 `Date.now()`를 부른다.

## 위젯 화면

두 줄 구성이다. 왼쪽에 현재 기온을 크게 두고 오른쪽에 나머지를 쌓는다.

```
┌──────────────────────────────────────────┐
│        ☁ 흐림 · 서울               방금 │
│  25°   어제보다 1° 낮음   ↑30 ↓24  ☔ 40% │
└──────────────────────────────────────────┘
```

- `delta`가 `null`이면 그 자리를 비운다. 양수면 `어제보다 N° 높음`, 음수면 `낮음`, 0이면 `어제와 같음`.
- `tempMax`/`tempMin`/`prob`이 `null`이면 그 조각을 생략한다.
- 아이콘은 **이모지**를 `TextView`에 넣는다. 벡터 드로어블을 새로 만들지 않는다. 앱이 이미 `☔`·`☀️`·`🕐`·`📅`·`✔`를 UI에 쓰고 있어 톤이 어긋나지 않는다.

| `icon` | 이모지 |
|---|---|
| `Sun` | ☀️ |
| `CloudSun` | ⛅ |
| `Cloud` | ☁️ |
| `CloudRain` | 🌧️ |
| `Rain` | 🌧️ |
| `Snow` | 🌨️ |
| 그 외 | ☁️ |

## 데이터 나이 표시

절대 시각(`08:30`)만 보여주면 그것이 오늘 것인지 어제 것인지 한눈에 구분되지 않는다. 상대 시간을 쓴다.

**상대 시간은 위젯이 계산한다.** 앱이 `"방금"`이라는 문자열을 저장하면 30분 뒤에도 `"방금"`으로 남는다. 앱은 `updatedAt` 숫자만 남기고, 위젯이 매 갱신마다 현재 시각과의 차이로 문구를 만든다.

| 경과 | 표기 |
|---|---|
| 10분 미만 | 방금 |
| 10분 ~ 1시간 | N분 전 |
| 1시간 ~ 24시간 | N시간 전 |
| 24시간 ~ 48시간 | 어제 |
| 48시간 이상 | N일 전 |

**6시간을 넘으면** 위젯의 모든 텍스트 색을 흐린 색으로 바꾼다. `RemoteViews.setTextColor`는 지원되는 연산이라 확실히 동작한다. 배경이나 알파를 건드리는 방식은 `RemoteViews`에서 제약이 많아 쓰지 않는다.

## 위젯 설정

`res/xml/weather_widget_info.xml`:

- `targetCellWidth="4"` / `targetCellHeight="1"` — API 31+ 에서 셀 단위로 정확히 잡힌다
- `minWidth="250dp"` / `minHeight="40dp"` — API 30 이하 대비 (이 앱의 `minSdkVersion`은 24)
- `resizeMode="horizontal"` — 5x1로 늘리면 여유가 생긴다
- `updatePeriodMillis="1800000"` (30분) — 안드로이드가 허용하는 최소 주기
- `previewLayout` 에 위젯 레이아웃을 그대로 지정 — 미리보기 이미지를 따로 만들지 않는다
- `widgetCategory="home_screen"`

## 탭 동작과 빈 상태

위젯을 탭하면 `MainActivity`가 열린다 (`PendingIntent.getActivity`, `FLAG_IMMUTABLE`).

앱을 한 번도 실행하지 않아 `widgetSummary`가 없으면 `오늘어때 · 앱을 한 번 열어주세요`를 한 줄로 보여준다.

## 에러 처리

위젯은 부가물이다. 어떤 실패도 앱의 날씨 표시를 막지 않는다.

- `Preferences.set` 실패 → `console.warn`만 하고 갱신 흐름은 계속한다
- `buildWidgetSummary`가 `null` → 저장하지 않는다 (직전 값이 남아 있으면 그게 계속 보인다)
- 위젯: 값 없음 / JSON 파싱 실패 / 필드 누락 → 예외를 던지지 않고 빈 상태 문구로 떨어진다
- 위젯: 개별 필드가 `null` → 그 조각만 생략한다

## 파일

| 파일 | 역할 |
|---|---|
| `src/services/widgetSummary.js` (신규) | `buildWidgetSummary` 순수 함수 |
| `src/services/widgetSummary.test.js` (신규) | vitest |
| `src/hooks/useWeatherData.js` | 갱신 성공 시 요약 저장 |
| `package.json` | `@capacitor/preferences` 추가 |
| `android/app/src/main/java/com/korea/weather/WeatherWidgetProvider.java` (신규) | `AppWidgetProvider` |
| `android/app/src/main/res/layout/widget_weather.xml` (신규) | RemoteViews 레이아웃 |
| `android/app/src/main/res/xml/weather_widget_info.xml` (신규) | 위젯 메타 |
| `android/app/src/main/res/drawable/widget_background.xml` (신규) | 둥근 배경 |
| `android/app/src/main/res/values/colors.xml` | 위젯 색 (없으면 신규) |
| `android/app/src/main/AndroidManifest.xml` | `receiver` 등록 |

## 테스트

`src/services/widgetSummary.test.js`:

- 정상 데이터에서 아홉 필드가 모두 채워지는지
- `delta`가 `currentLocHour * 2` 인덱스의 오늘−어제인지
- `yesterdayByHalfHour`가 없으면 `delta`가 `null`이고 나머지는 채워지는지
- `dailyForecast`가 없으면 `tempMax`·`tempMin`·`prob`이 `null`이고 나머지는 채워지는지
- `current`가 없거나 `todayByHalfHour`가 배열이 아니면 `null`
- `currentLocHour`가 배열 범위를 벗어나도 예외를 던지지 않는지
- `updatedAt`이 숫자(epoch ms)인지 — 위젯이 Java에서 파싱 없이 뺄셈해야 한다

**Java 쪽은 이 저장소에 테스트 경로가 없다.** 계측 테스트도 없고 브라우저에서 볼 수도 없다. 이번 작업의 검증은 실기기 확인이 유일하며, 이는 이 세션 내내 레이아웃 문제를 세 번 잡아낸 브라우저 DOM 측정이 통하지 않는다는 뜻이다. 그래서 판단 로직을 최대한 `widgetSummary.js`로 밀어 넣어 테스트 가능한 표면을 넓혔다.

## 수동 확인

APK 설치 후:

1. 앱을 한 번 열어 날씨를 받는다
2. 홈 화면 길게 누르기 → 위젯 → "오늘어때" → 4x1 배치
3. 기온·아이콘·어제 대비·최고/최저·강수확률·`방금`이 모두 뜨는지
4. 4x1에서 글자가 잘리거나 줄바꿈되지 않는지. 5x1로 늘렸을 때도 확인
5. 위젯을 탭하면 앱이 열리는지
6. 앱 데이터를 지우고 위젯만 남겼을 때 `앱을 한 번 열어주세요`가 뜨는지
7. (선택) 기기 시계를 6시간 이상 앞으로 돌려 흐려지는지

## 범위 밖

- 백그라운드 갱신(WorkManager) — 앱을 열 때만 값이 갱신된다
- 위젯 자체의 새로고침 버튼 — 눌러도 SharedPreferences를 다시 읽을 뿐 새 날씨를 가져오지 못해 오해를 부른다
- 2x2 등 다른 크기, 위젯 설정 화면
- 위젯 안의 그래프·시간별 목록 — `RemoteViews`로 그릴 수 없다
- iOS 위젯
