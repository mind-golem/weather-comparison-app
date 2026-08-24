export const RAIN_FORECAST_PROB_THRESHOLD = 40;
export const RAIN_ACTUAL_TOTAL_MM_THRESHOLD = 0.5;
export const TEMP_MAE_GOOD_THRESHOLD = 2.0;

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * @param {{ snapshotPoints: Array<{temp:number, prob:number}>, actualPoints: Array<{temp:number, prob:number, precip:number}> }} args
 * @returns {{
 *  tempMae: number,
 *  maxProb: number,
 *  totalPrecip: number,
 *  isTempGood: boolean,
 *  rainStatus: 'accurate'|'missed'|'false_alarm',
 *  rainLabel: string,
 *  tempLabel: string
 * }}
 */
export const computeVerification = ({ snapshotPoints, actualPoints }) => {
    if (!Array.isArray(snapshotPoints) || !Array.isArray(actualPoints) || snapshotPoints.length === 0 || actualPoints.length === 0) {
        return null;
    }

    const len = Math.min(snapshotPoints.length, actualPoints.length);
    let absTempSum = 0;
    let maxProb = 0;
    let totalPrecip = 0;

    for (let i = 0; i < len; i++) {
        const s = snapshotPoints[i];
        const a = actualPoints[i];
        absTempSum += Math.abs((s?.temp ?? 0) - (a?.temp ?? 0));
        maxProb = Math.max(maxProb, Number(a?.prob ?? 0));
        totalPrecip += Number(a?.precip ?? 0);
    }

    const tempMae = round1(absTempSum / len);
    const totalPrecipFixed = round1(totalPrecip);
    const isTempGood = tempMae <= TEMP_MAE_GOOD_THRESHOLD;

    const hasRainForecast = maxProb >= RAIN_FORECAST_PROB_THRESHOLD;
    const hasRealRain = totalPrecip >= RAIN_ACTUAL_TOTAL_MM_THRESHOLD;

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
        maxProb: Math.round(maxProb),
        totalPrecip: totalPrecipFixed,
        isTempGood,
        rainStatus,
        rainLabel,
        tempLabel
    };
};

/**
 * 스냅샷과 실제 데이터의 해상도를 맞춘다.
 * 폴백 스냅샷(1시간, ≤24개)이면 실제 30분 데이터에서 정시 항목만 남긴다.
 * @param {Array<{displayTime:string}>} snapshotPoints
 * @param {Array<{displayTime:string}>} actualPoints
 * @returns {{snapshotPoints: Array, actualPoints: Array} | null}
 */
export const alignPointsForVerification = (snapshotPoints, actualPoints) => {
    if (!Array.isArray(snapshotPoints) || !Array.isArray(actualPoints)) return null;
    if (snapshotPoints.length > 24) {
        return { snapshotPoints, actualPoints };
    }
    const hourlyActuals = actualPoints.filter(
        (p) => typeof p?.displayTime === 'string' && p.displayTime.endsWith(':00')
    );
    return { snapshotPoints, actualPoints: hourlyActuals };
};
