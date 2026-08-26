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

    // Number(null) === 0, which is a plausible-but-wrong temperature — reject null/undefined explicitly.
    const rawTemp = data.current.temp;
    const temp = Number(rawTemp);
    if (rawTemp === null || rawTemp === undefined || !Number.isFinite(temp)) return null;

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
        temp,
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
