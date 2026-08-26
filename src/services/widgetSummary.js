// 홈 화면 위젯이 읽을 요약. 무엇을 보여줄지 정하는 계산은 전부 여기 있고,
// 네이티브 위젯은 이 결과를 그리기만 한다.

/**
 * GPS 위치는 이름 대신 "내 주변 (37.46, 127.04)" 처럼 좌표를 달고 온다.
 * 위젯 한 줄에서 좌표는 20자를 먹으면서 아무것도 알려주지 않으므로 떼어낸다.
 * 좌표 모양의 괄호만 지운다 — "서울 (강남)" 같은 진짜 이름은 건드리지 않는다.
 * @param {string} name
 * @returns {string}
 */
export const shortenPlace = (name) =>
    String(name ?? '').replace(/\s*\(\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*\)\s*$/, '').trim();

/**
 * Number(null) === 0 이라, null 기온을 그냥 Number()에 넣으면 0°가 그럴듯하게 통과한다.
 * 없는 값은 NaN으로 바꿔 한 곳에서 걸러낸다.
 * @param {unknown} value
 * @returns {number} NaN if absent or not numeric
 */
const finiteTemp = (value) => (value === null || value === undefined ? NaN : Number(value));

/**
 * @param {Array<{temp: unknown}>} points
 * @returns {{max: number, min: number} | null} 유한한 값이 하나도 없으면 null
 */
const rangeOf = (points) => {
    if (!Array.isArray(points)) return null;
    const temps = points.map((p) => finiteTemp(p?.temp)).filter(Number.isFinite);
    if (temps.length === 0) return null;
    return { max: Math.round(Math.max(...temps)), min: Math.round(Math.min(...temps)) };
};

/**
 * @param {object} data weatherData (current, currentLocHour, todayByHalfHour, yesterdayByHalfHour, dailyForecast)
 * @param {string} locationName 표시할 지역 이름
 * @returns {{place: string, temp: number, icon: string, condition: string,
 *            delta: number|null, tempMax: number|null, tempMin: number|null,
 *            yesterdayMax: number|null, yesterdayMin: number|null,
 *            prob: number|null, updatedAt: number} | null}
 */
export const buildWidgetSummary = (data, locationName) => {
    if (!data?.current || !Array.isArray(data.todayByHalfHour)) return null;

    // Number(null) === 0, which is a plausible-but-wrong temperature — reject null/undefined explicitly.
    const temp = finiteTemp(data.current.temp);
    if (!Number.isFinite(temp)) return null;

    const hour = Number(data.currentLocHour);
    const index = Number.isFinite(hour) ? hour * 2 : 0;
    const todayPoint = data.todayByHalfHour[index];
    const yesterdayPoint = Array.isArray(data.yesterdayByHalfHour)
        ? data.yesterdayByHalfHour[index]
        : null;

    const todayTemp = finiteTemp(todayPoint?.temp);
    const yesterdayTemp = finiteTemp(yesterdayPoint?.temp);
    const delta =
        Number.isFinite(todayTemp) && Number.isFinite(yesterdayTemp)
            ? Math.round(todayTemp - yesterdayTemp)
            : null;

    const todayForecast = Array.isArray(data.dailyForecast) ? data.dailyForecast[0] : null;
    // 어제 최고/최저는 델타와 같은 출처(관측된 30분 계열)에서 뽑는다 — 두 값이 서로 어긋나지 않도록.
    const yesterdayRange = rangeOf(data.yesterdayByHalfHour);

    return {
        place: shortenPlace(locationName),
        temp,
        icon: String(data.current.icon ?? 'Cloud'),
        condition: String(data.current.condition ?? ''),
        delta,
        tempMax: todayForecast ? todayForecast.tempMax : null,
        tempMin: todayForecast ? todayForecast.tempMin : null,
        yesterdayMax: yesterdayRange ? yesterdayRange.max : null,
        yesterdayMin: yesterdayRange ? yesterdayRange.min : null,
        prob: todayForecast ? todayForecast.prob : null,
        // 위젯이 Java에서 파싱 없이 뺄셈할 수 있도록 숫자로 남긴다
        updatedAt: Date.now()
    };
};
