// 남은 하루에서 가장 말할 가치가 있는 것 하나를 고른다.
// 판단만 하고 렌더링은 하지 않는다 — 컴포넌트 테스트 인프라 없이 검증하기 위한 분리다.

/** 이 확률 이상이면 "비가 올 것 같다"고 본다 (%) */
export const RAIN_LIKELY_PROB = 40;
/** 남은 구간의 최고-최저가 이만큼 벌어져야 언급할 가치가 있다고 본다 (°) */
export const TEMP_SWING_MIN = 3;

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * @param {{
 *   points: Array<{displayTime: string, temp: number, prob: number, precip: number, icon: string}>,
 *   currentIndex: number,
 *   tomorrow: {tempMin: number, tempMax: number, prob: number, condition: string, icon: string} | null
 * }} args
 * @returns {object | null} 무엇을 보여줄지 서술하는 객체. 보여줄 것이 없으면 null.
 */
export const buildDayOutlook = ({ points, currentIndex, tomorrow }) => {
    if (!Array.isArray(points) || points.length === 0) return null;

    const index = Number.isFinite(Number(currentIndex)) ? Number(currentIndex) : 0;
    const safeIndex = Math.max(0, Math.min(index, points.length - 1));
    const remaining = points.slice(safeIndex + 1);

    // 1순위 — 남은 시간에 비나 눈이 오는가
    const wetIndex = remaining.findIndex(
        (p) => Number(p?.prob ?? 0) >= RAIN_LIKELY_PROB || Number(p?.precip ?? 0) > 0
    );
    if (wetIndex !== -1) {
        return {
            kind: 'precipitation',
            title: '남은 하루 예보',
            precipType: remaining.some((p) => p?.icon === 'Snow') ? 'snow' : 'rain',
            startTime: remaining[wetIndex].displayTime,
            maxProb: Math.round(remaining.reduce((max, p) => Math.max(max, Number(p?.prob ?? 0)), 0)),
            totalPrecip: round1(remaining.reduce((sum, p) => sum + Number(p?.precip ?? 0), 0))
        };
    }

    // 2순위 — 기온이 언급할 만큼 움직이는가
    if (remaining.length > 0) {
        const temps = remaining.map((p) => Number(p?.temp ?? 0));
        const maxTemp = Math.max(...temps);
        const minTemp = Math.min(...temps);
        if (maxTemp - minTemp >= TEMP_SWING_MIN) {
            return {
                kind: 'temperature',
                title: '남은 하루 예보',
                items: [
                    {
                        label: '남은 시간 최고',
                        time: remaining[temps.indexOf(maxTemp)].displayTime,
                        temp: maxTemp,
                        direction: 'up'
                    },
                    {
                        label: '남은 시간 최저',
                        time: remaining[temps.indexOf(minTemp)].displayTime,
                        temp: minTemp,
                        direction: 'down'
                    }
                ]
            };
        }
    }

    // 3순위 — 오늘은 더 할 말이 없다
    if (!tomorrow) return null;
    return {
        kind: 'tomorrow',
        title: '내일 미리보기',
        tempMin: tomorrow.tempMin,
        tempMax: tomorrow.tempMax,
        prob: tomorrow.prob,
        condition: tomorrow.condition,
        icon: tomorrow.icon
    };
};
