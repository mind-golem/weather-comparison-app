// 어제 시점에 발표됐던 예보 조회 (Open-Meteo Previous Runs API)
// 로컬 스냅샷이 없을 때 예보 검증의 폴백 데이터로 사용된다.
import { fetchWithTimeout } from './weatherService';

/**
 * @param {number} lat
 * @param {number} lon
 * @returns {Promise<{dateKey: string, points: Array<{displayTime:string, temp:number, prob:number, precip:number}>} | null>}
 */
export const fetchYesterdayForecast = async (lat, lon) => {
    const url = `https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m_previous_day1,precipitation_previous_day1,precipitation_probability_previous_day1&past_days=1&forecast_days=1&timezone=Asia%2FSeoul`;

    try {
        const response = await fetchWithTimeout(url);
        if (!response.ok) return null;
        const data = await response.json();

        const hourly = data?.hourly;
        if (!hourly || !Array.isArray(hourly.time) || hourly.time.length < 24) return null;
        const temps = hourly.temperature_2m_previous_day1;
        const precips = hourly.precipitation_previous_day1;
        const probs = hourly.precipitation_probability_previous_day1;
        if (![temps, precips, probs].every((arr) => Array.isArray(arr) && arr.length >= 24)) return null;

        // past_days=1 이므로 앞 24개 항목이 어제 (KST 고정)
        const dateKey = hourly.time[0].slice(0, 10);
        const points = [];
        for (let i = 0; i < 24; i++) {
            if (typeof temps[i] !== 'number' || !Number.isFinite(temps[i])) return null;
            points.push({
                displayTime: hourly.time[i].slice(11, 16),
                temp: Math.round(temps[i]),
                // 주의: Previous Runs API는 precipitation_probability_previous_day1을 항상 null로 내려준다
                // (2026-08 확인). 따라서 폴백 스냅샷의 prob은 실질적으로 항상 0이다.
                // 강수 판정은 확률이 아니라 강수량(precip)을 기준으로 이뤄지므로 영향받지 않는다.
                // prob 필드는 판정에 쓰이지 않으며 포인트 형태를 일관되게 유지하기 위해서만 남겨둔다.
                prob: Number(probs[i] ?? 0),
                precip: Number(precips[i] ?? 0)
            });
        }
        return { dateKey, points };
    } catch (error) {
        console.warn('Previous runs fetch failed:', error);
        return null;
    }
};
