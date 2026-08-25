export const RAIN_TOTAL_MM_THRESHOLD = 0.5;
export const TEMP_MAE_GOOD_THRESHOLD = 2.0;

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * @param {{ snapshotPoints: Array<{temp:number, precip:number}>, actualPoints: Array<{temp:number, precip:number}> }} args
 * @returns {{
 *  tempMae: number,
 *  forecastPrecip: number,
 *  totalPrecip: number,
 *  isTempGood: boolean,
 *  rainStatus: 'accurate'|'missed'|'false_alarm',
 *  rainLabel: string,
 *  tempLabel: string
 * } | null}
 */
export const computeVerification = ({ snapshotPoints, actualPoints }) => {
    if (!Array.isArray(snapshotPoints) || !Array.isArray(actualPoints) || snapshotPoints.length === 0 || actualPoints.length === 0) {
        return null;
    }

    const len = Math.min(snapshotPoints.length, actualPoints.length);
    let absTempSum = 0;
    let forecastPrecip = 0;
    let totalPrecip = 0;

    for (let i = 0; i < len; i++) {
        const s = snapshotPoints[i];
        const a = actualPoints[i];
        absTempSum += Math.abs((s?.temp ?? 0) - (a?.temp ?? 0));
        forecastPrecip += Number(s?.precip ?? 0);
        totalPrecip += Number(a?.precip ?? 0);
    }

    const tempMae = round1(absTempSum / len);
    const isTempGood = tempMae <= TEMP_MAE_GOOD_THRESHOLD;

    const forecastPrecipRounded = round1(forecastPrecip);
    const totalPrecipRounded = round1(totalPrecip);

    // 카드에 표시되는 값과 판정 기준을 일치시킨다 —
    // 반올림 전 값으로 판정하면 "0.5mm"라고 쓰고도 비가 안 왔다고 말하게 된다.
    const hasRainForecast = forecastPrecipRounded >= RAIN_TOTAL_MM_THRESHOLD;
    const hasRealRain = totalPrecipRounded >= RAIN_TOTAL_MM_THRESHOLD;

    /** @type {'accurate'|'missed'|'false_alarm'} */
    let rainStatus = 'accurate';
    if (!hasRainForecast && hasRealRain) rainStatus = 'missed';
    else if (hasRainForecast && !hasRealRain) rainStatus = 'false_alarm';

    const tempLabel = isTempGood ? '예보가 꽤 정확했어요.' : '예보와 차이가 컸어요.';
    const rainLabel =
        rainStatus === 'accurate'
            ? (hasRealRain ? '예보대로 비가 내렸어요.' : '예보대로 맑았어요.')
            : rainStatus === 'missed'
                ? '예보에 없던 비가 내렸어요.'
                : '비 예보가 있었지만 실제로는 거의 오지 않았어요.';

    return {
        tempMae,
        forecastPrecip: forecastPrecipRounded,
        totalPrecip: totalPrecipRounded,
        isTempGood,
        rainStatus,
        rainLabel,
        tempLabel
    };
};

/**
 * 실제 관측 배열을 스냅샷의 시간 해상도에 맞춘다.
 * 기온처럼 순간값인 필드는 정시 항목에서 샘플링하고,
 * 강수량처럼 누적값인 필드는 같은 시간대 항목을 합산한다.
 * 폴백 스냅샷(1시간, ≤24개)일 때만 리샘플하고, 로컬 스냅샷(30분)은 그대로 통과시킨다.
 * @param {Array<{displayTime:string, temp:number, prob:number, precip:number}>} snapshotPoints
 * @param {Array<{displayTime:string, temp:number, prob:number, precip:number}>} actualPoints
 * @returns {{snapshotPoints: Array, actualPoints: Array} | null}
 */
export const alignPointsForVerification = (snapshotPoints, actualPoints) => {
    if (!Array.isArray(snapshotPoints) || !Array.isArray(actualPoints)) return null;
    if (snapshotPoints.length > 24) {
        return { snapshotPoints, actualPoints };
    }

    /** @type {Map<string, Array>} */
    const byHour = new Map();
    for (const point of actualPoints) {
        if (typeof point?.displayTime !== 'string') continue;
        const hour = point.displayTime.slice(0, 2);
        const bucket = byHour.get(hour);
        if (bucket) bucket.push(point);
        else byHour.set(hour, [point]);
    }

    const pairedSnapshot = [];
    const resampledActual = [];
    for (const snapshotPoint of snapshotPoints) {
        if (typeof snapshotPoint?.displayTime !== 'string') continue;
        const hour = snapshotPoint.displayTime.slice(0, 2);
        const bucket = byHour.get(hour);
        // 실제값이 없는 시간대는 스냅샷 쪽도 함께 버려 두 배열의 짝을 유지한다
        if (!bucket || bucket.length === 0) continue;

        const onTheHour = bucket.find((p) => p.displayTime.endsWith(':00')) ?? bucket[0];
        resampledActual.push({
            displayTime: `${hour}:00`,
            temp: onTheHour.temp,
            prob: bucket.reduce((max, p) => Math.max(max, Number(p?.prob ?? 0)), 0),
            precip: bucket.reduce((sum, p) => sum + Number(p?.precip ?? 0), 0)
        });
        pairedSnapshot.push(snapshotPoint);
    }

    return { snapshotPoints: pairedSnapshot, actualPoints: resampledActual };
};
