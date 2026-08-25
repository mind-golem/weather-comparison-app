// 주간 상세 화면이 쓰는 계산들. 순수 함수라 vitest로 직접 검증된다.

/** 6시간 구간 라벨. 00-06, 06-12, 12-18, 18-24 순서에 대응한다. */
export const BUCKET_LABELS = ['새벽', '오전', '오후', '밤'];

const HOURS_PER_BUCKET = 6;

/**
 * 하루치 시간별 강수확률을 6시간 네 구간으로 묶는다.
 * 각 구간은 최댓값을 쓴다 — "그 시간대에 비를 만날 가능성"을 묻는 값이므로
 * 한 시간이라도 높으면 높게 잡아야 한다.
 * @param {Array<number|null>} hourlyProbs 길이 24 이상
 * @returns {Array<{label: string, prob: number}> | null}
 */
export const buildPrecipBuckets = (hourlyProbs) => {
    if (!Array.isArray(hourlyProbs) || hourlyProbs.length < 24) return null;

    return BUCKET_LABELS.map((label, bucket) => {
        let max = 0;
        for (let h = bucket * HOURS_PER_BUCKET; h < (bucket + 1) * HOURS_PER_BUCKET; h++) {
            const value = Number(hourlyProbs[h] ?? 0);
            if (Number.isFinite(value) && value > max) max = value;
        }
        return { label, prob: Math.round(max) };
    });
};

/** 아무리 일교차가 0이어도 막대가 보이도록 하는 최소 폭 (%) */
const MIN_BAR_WIDTH = 2;

/**
 * 한 주의 최저~최고를 공통 축으로 삼아 각 날의 막대 좌표를 낸다.
 * 막대 폭이 그 날의 일교차이므로, 세로로 훑으면 일교차가 큰 날이 보인다.
 * 축을 고정값으로 두면 겨울에 전부 화면 밖으로 나가므로 매번 계산한다.
 * @param {Array<{tempMin: number, tempMax: number}>} days
 * @returns {{domainMin: number, domainMax: number, bars: Array<{left: number, width: number}>} | null}
 */
export const buildRangeAxis = (days) => {
    if (!Array.isArray(days) || days.length === 0) return null;

    const mins = days.map((d) => {
        const tempMin = d?.tempMin;
        const tempMax = d?.tempMax;
        if (tempMin == null || tempMax == null) return NaN;
        const min = Number(tempMin);
        const max = Number(tempMax);
        if (!Number.isFinite(min) || !Number.isFinite(max)) return NaN;
        // 정규화: min <= max가 되도록 보장한다 (역전된 경우 서로 바꾼다)
        return Math.min(min, max);
    });

    const maxs = days.map((d) => {
        const tempMin = d?.tempMin;
        const tempMax = d?.tempMax;
        if (tempMin == null || tempMax == null) return NaN;
        const min = Number(tempMin);
        const max = Number(tempMax);
        if (!Number.isFinite(min) || !Number.isFinite(max)) return NaN;
        // 정규화: min <= max가 되도록 보장한다 (역전된 경우 서로 바꾼다)
        return Math.max(min, max);
    });

    if (![...mins, ...maxs].every(Number.isFinite)) return null;

    // 양쪽 1°씩 여유를 둔다. 이 여유 때문에 span은 언제나 2 이상이라 0으로 나눌 일이 없다.
    const domainMin = Math.floor(Math.min(...mins)) - 1;
    const domainMax = Math.ceil(Math.max(...maxs)) + 1;
    const span = domainMax - domainMin;

    const bars = days.map((_, i) => {
        const width = Math.max(MIN_BAR_WIDTH, ((maxs[i] - mins[i]) / span) * 100);
        // 최소 폭 클램프가 적용되면 100 - width로 인해 left도 함께 밀릴 수 있다
        // (2%p 미만이지만, 일교차가 0인 날의 left를 그대로 최저기온 위치로 쓰면 미세하게 어긋난다)
        const left = Math.min(((mins[i] - domainMin) / span) * 100, 100 - width);
        return { left, width };
    });

    return { domainMin, domainMax, bars };
};

/**
 * 주간 행을 펼쳤을 때 그래프가 그릴 두 계열을 고른다.
 * 오늘 행에는 "선택한 요일"이 없으므로 어제와 비교한다 — 이 앱의 정체성이기도 하고
 * 그 데이터는 이미 받아와 있다.
 * 색과 선 모양은 표현이라 여기서 정하지 않는다.
 * @param {{
 *   days: Array<{dateKey: string, dayLabel: string, hourlyTemps: number[]|null}>,
 *   index: number,
 *   todayByHalfHour: Array<{displayTime: string, temp: number}>,
 *   yesterdayByHalfHour: Array<{displayTime: string, temp: number}>
 * }} args
 * @returns {{series: Array<{key: string, label: string, points: number[]}>, timeLabels: string[]} | null}
 */
export const buildComparisonSeries = ({ days, index, todayByHalfHour, yesterdayByHalfHour }) => {
    if (!Array.isArray(days) || !days[index]) return null;

    if (index === 0) {
        if (!Array.isArray(todayByHalfHour) || !Array.isArray(yesterdayByHalfHour)) return null;
        const len = Math.min(todayByHalfHour.length, yesterdayByHalfHour.length);
        if (len === 0) return null;
        return {
            series: [
                { key: 'today', label: '오늘', points: todayByHalfHour.slice(0, len).map((p) => Number(p?.temp ?? 0)) },
                { key: 'yesterday', label: '어제', points: yesterdayByHalfHour.slice(0, len).map((p) => Number(p?.temp ?? 0)) }
            ],
            timeLabels: todayByHalfHour.slice(0, len).map((p) => String(p?.displayTime ?? ''))
        };
    }

    const todayTemps = days[0]?.hourlyTemps;
    const otherTemps = days[index]?.hourlyTemps;
    if (!Array.isArray(todayTemps) || !Array.isArray(otherTemps)) return null;
    const len = Math.min(todayTemps.length, otherTemps.length);
    if (len === 0) return null;

    return {
        series: [
            { key: 'today', label: '오늘', points: todayTemps.slice(0, len) },
            { key: days[index].dateKey, label: days[index].dayLabel, points: otherTemps.slice(0, len) }
        ],
        timeLabels: Array.from({ length: len }, (_, h) => `${String(h).padStart(2, '0')}:00`)
    };
};
