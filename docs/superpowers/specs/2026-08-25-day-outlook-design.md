# 남은 하루 예보 개선 Design Spec

**작성일:** 2026-08-25

## 문제

`SmartTimeline`이 남은 시간의 최고 기온에 "오늘 최고"라는 라벨을 붙인다.

```js
// src/components/SmartTimeline.jsx:17
const futureData = today.slice(safeIndex + 1);
// ...
items.push({ label: '오늘 최고', temp: maxTemp, ... });
```

값 자체는 "남은 시간 중 최고"로 정확하지만, 라벨이 "오늘 최고"라 앱이 오늘의 최고 기온을 잘못 알고 있는 것처럼 보인다. 2026-08-25 22:00 서울 실측:

| | |
|---|---|
| 오늘 실제 최고 | 30.2° |
| 남은 시간(23시) 최고 | 25.2° |
| 앱 표시 | **"오늘 최고 25°"** |

여기서 두 번째 문제가 드러난다. **하루가 끝나갈수록 이 패널은 보여줄 것이 없어진다.** 22시에는 남은 포인트가 한 칸뿐이라 기온 기반 내용은 무엇을 써도 공허하다. 라벨만 고쳐서는 해결되지 않는다.

## 설계

남은 시간에서 가장 말할 가치가 있는 것 하나를 골라 보여준다. 우선순위 사다리를 위에서부터 훑어 처음 걸리는 항목만 렌더한다.

### 우선순위 사다리

대상은 `points` 배열의 `currentIndex + 1` 이후 구간(이하 "남은 구간")이다.

| 순위 | 조건 | 종류 |
|---|---|---|
| 1 | 남은 구간에 `prob >= RAIN_LIKELY_PROB` 인 포인트가 있거나 `precip > 0` 인 포인트가 있다 | `precipitation` |
| 2 | 남은 구간의 (최고 기온 − 최저 기온) `>= TEMP_SWING_MIN` | `temperature` |
| 3 | 위 둘 다 해당 없음 | `tomorrow` |

임계값:

- `RAIN_LIKELY_PROB = 40` (%)
- `TEMP_SWING_MIN = 3` (°)

두 값 모두 `dayOutlook.js`에서 export한다. 이 상수들은 `forecastVerification.js`의 검증용 임계값과 무관하다 — 저쪽은 "어제 비가 왔는가"를 판정하고, 이쪽은 "앞으로 비가 올 것 같은가"를 표시한다.

22시처럼 남은 포인트가 한 칸이면 기온 변화폭이 0이므로 자동으로 3순위로 떨어진다. "하루가 거의 끝났는가"를 별도로 판정할 필요가 없다.

### 구조

판단 로직과 렌더링을 분리한다. 저장소에 컴포넌트 테스트 인프라(@testing-library, jsdom)가 없으므로, 판단을 순수 함수로 빼내야 검증할 수 있다.

**`src/services/dayOutlook.js`** (신규)

```
buildDayOutlook({ points, currentIndex, tomorrow }): DayOutlook | null
```

- `points` — `weatherData.todayByHalfHour` (30분 간격 48개). 각 포인트는 `{ displayTime, temp, prob, precip, icon, condition }`을 갖는다.
- `currentIndex` — 현재 시각의 인덱스. 범위를 벗어나면 `[0, points.length - 1]`로 클램프한다.
- `tomorrow` — `weatherData.dailyForecast[1]` 또는 `null`.

반환값은 무엇을 보여줄지 서술하는 객체 하나다. 렌더러는 이 서술만 보고 그린다.

```
DayOutlook =
  | { kind: 'precipitation', title, precipType, startTime, maxProb, totalPrecip }
  | { kind: 'temperature',   title, items: [{ label, time, temp, direction }] }
  | { kind: 'tomorrow',      title, tempMin, tempMax, prob, condition, icon }
```

- `precipType` — `'rain'` 또는 `'snow'`
- `direction` — `'up'` 또는 `'down'` (렌더러가 화살표 아이콘을 고르는 데 쓴다)

**`src/components/SmartTimeline.jsx`** (수정)

`buildDayOutlook`의 결과를 받아 `kind`에 따라 그리기만 하는 얇은 렌더러로 축소한다. 기존의 카드 마크업과 CSS 클래스(`timeline-wrap`, `timeline-grid`, `timeline-card`, `timeline-meta`, `timeline-time`, `timeline-label`, `timeline-temp-wrap`, `timeline-temp`, `timeline-icon`)는 그대로 재사용한다.

**`src/App.jsx`** (수정)

`<SmartTimeline>`에 `tomorrow={weatherData?.dailyForecast?.[1]}` 를 추가로 넘긴다. `dailyForecast`는 이미 `weatherData`에 있으므로 **추가 API 호출이 없다.**

### 표시 내용

**1순위 — 강수**

제목은 "남은 하루 예보"를 유지한다. 내용은 시작 시각, 종류, 최고 확률, 예상 총량이다.

- `startTime` — 남은 구간에서 조건을 처음 만족하는 포인트의 `displayTime`
- `precipType` — 남은 구간의 포인트 중 `icon === 'Snow'` 인 것이 하나라도 있으면 `'snow'`, 아니면 `'rain'`. 한글 `condition` 문자열을 매칭하지 않는다 — 문구가 바뀌면 깨지고, `icon`이 이미 코드 맵에서 나온 안정적인 식별자다
- `maxProb` — 남은 구간 `prob`의 최댓값 (정수)
- `totalPrecip` — 남은 구간 `precip`의 합 (소수 1자리)

예: `22:00부터 비 · 최고 80% · 3mm`

**2순위 — 기온 변화**

제목은 "남은 하루 예보"를 유지한다. 지금의 두 카드 형태를 유지하되 라벨을 고친다.

- `남은 시간 최고` — 최고 기온과 그 시각, `direction: 'up'`
- `남은 시간 최저` — 최저 기온과 그 시각, `direction: 'down'`

"오늘 최고"·"오늘 최저" 라벨은 삭제한다.

**3순위 — 내일**

제목을 "내일 미리보기"로 바꾼다.

- `tempMin` / `tempMax` / `prob` / `condition` / `icon` — 모두 `tomorrow` 객체에서 그대로 가져온다

예: `내일 24° → 31° · 강수확률 20%`

`tomorrow`가 일 단위 최저/최고이므로 "아침 기온"이라 부르지 않고 **"내일 최저"**로 표기한다. 최저 기온은 보통 새벽에 나타나므로 아침의 체감과 크게 어긋나지 않는다.

**표시할 것이 없을 때**

`points`가 비었거나 배열이 아니면 `null`을 반환한다. 3순위 조건인데 `tomorrow`도 없으면 역시 `null`을 반환한다. 렌더러는 `null`이면 아무것도 그리지 않는다 — 지금과 같은 동작이다.

### 함께 고칠 것

**눈 코드 추가.** `src/services/weatherService.js`의 `getWeatherDescription` 코드 맵에 눈이 없어 현재 71·73·75·77·85·86이 모두 기본값 "구름 많음"으로 떨어진다. 비와 눈을 구분하려면 이 맵을 채워야 한다.

추가할 항목:

| code | description | icon |
|---|---|---|
| 71 | 약한 눈 | Snow |
| 73 | 눈 | Snow |
| 75 | 강한 눈 | Snow |
| 77 | 싸락눈 | Snow |
| 85 | 소나기눈 | Snow |
| 86 | 강한 소나기눈 | Snow |

`Snow` 아이콘 이름을 새로 도입하므로, 이 이름을 소비하는 `WeeklyForecast.jsx`의 `ICON_MAP`에도 `Snow: CloudSnow` (lucide-react)를 추가한다. 그러지 않으면 눈 오는 날 주간 예보 행이 기본 `Cloud` 아이콘으로 떨어진다.

**린트 6건 해소.** `SmartTimeline.jsx`의 기존 린트 에러 6건은 전부 `react-hooks/error-boundaries` — try/catch 안에서 JSX를 구성하는 문제다. 판단 로직이 순수 함수로 빠지면 컴포넌트에 try/catch가 필요 없어지고 이 에러들은 사라진다. `npx eslint src` 기준선이 **8 → 2**로 내려간다 (남는 2건은 `WeatherGraph.jsx`의 조건부 훅 호출이며 이 작업 범위 밖이다).

## 에러 처리

패널은 부가 정보다. 어떤 실패도 메인 날씨 표시를 막지 않는다.

- `points`가 없거나 빈 배열 → `null`
- `currentIndex`가 범위 밖 → `[0, length-1]`로 클램프
- `tomorrow`가 없는데 3순위 → `null`
- 포인트에 필드가 빠져 있음 → `?? 0` 으로 흡수하고 계속 진행

기존의 컴포넌트 레벨 try/catch는 제거한다. 순수 함수가 방어적으로 작성되므로 던질 것이 없고, 앱 전역에는 이미 `ErrorBoundary`가 있다.

## 테스트

`src/services/dayOutlook.test.js` (신규):

- 남은 구간에 비가 있으면 `kind: 'precipitation'`, 시작 시각·최고 확률·총량이 맞는지
- 눈 계열 `condition`이면 `precipType: 'snow'`, 비면 `'rain'`
- `prob`가 정확히 40일 때 강수로 판정되는지 (경계값)
- 비가 없고 변화폭이 5°면 `kind: 'temperature'`, 라벨이 "남은 시간 최고"/"남은 시간 최저"인지
- 변화폭이 정확히 3°일 때 기온으로 판정되는지 (경계값)
- 변화폭이 2°면 `kind: 'tomorrow'`로 떨어지는지
- 남은 포인트가 1개(변화폭 0)면 `kind: 'tomorrow'`인지 — 22시 시나리오
- `currentIndex`가 마지막 인덱스 이상이면 남은 구간이 비고 `kind: 'tomorrow'`인지
- `tomorrow`가 `null`이고 3순위면 `null` 반환
- `points`가 `null`/빈 배열이면 `null` 반환
- 반환된 어떤 결과에도 "오늘 최고" 문자열이 없는지 (회귀 가드)

`src/services/weatherService.test.js`에 추가:

- `getWeatherDescription`이 눈 코드 71·75·85에 대해 `icon: 'Snow'`를 반환하는지

## 수동 확인

`npm run dev` 후:

1. 강수 확률이 높은 시간대가 남아 있는 지역/시각에서 1순위 카드가 뜨는지
2. 늦은 밤에 열어 "내일 미리보기"로 전환되는지 — 이번 문제의 재현 조건
3. 낮에 열어 "남은 시간 최고"가 표시되고, 그 값이 남은 시간대의 실제 최고와 일치하는지
4. 어디에도 "오늘 최고"가 남아 있지 않은지

## 범위 밖

- 주간 예보 6시간 구간 강수확률, 요일 선택 온도 비교 그래프 — 별도 스펙으로 진행한다
- `WeatherGraph.jsx`의 조건부 훅 호출 린트 에러 2건
- `SmartTimeline` 컴포넌트 파일명 변경
- 컴포넌트 테스트 인프라 도입
