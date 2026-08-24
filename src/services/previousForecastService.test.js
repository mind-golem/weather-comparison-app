import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchYesterdayForecast } from './previousForecastService';

// past_days=1&forecast_days=1 응답: 앞 24개 = 어제, 뒤 24개 = 오늘
const makeHourly = () => {
    const time = [];
    for (const day of ['2026-08-08', '2026-08-09']) {
        for (let h = 0; h < 24; h++) {
            time.push(`${day}T${String(h).padStart(2, '0')}:00`);
        }
    }
    return {
        time,
        temperature_2m_previous_day1: Array(48).fill(25.4),
        precipitation_previous_day1: Array(48).fill(0),
        precipitation_probability_previous_day1: Array(48).fill(10)
    };
};

const mockFetch = (payload, ok = true) => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok, json: async () => payload });
};

afterEach(() => {
    vi.restoreAllMocks();
});

describe('fetchYesterdayForecast', () => {
    it('extracts yesterday as 24 hourly snapshot-shaped points', async () => {
        mockFetch({ hourly: makeHourly() });
        const result = await fetchYesterdayForecast(37.57, 126.98);
        expect(result.dateKey).toBe('2026-08-08');
        expect(result.points).toHaveLength(24);
        expect(result.points[0]).toEqual({ displayTime: '00:00', temp: 25, prob: 10, precip: 0 });
        expect(result.points[23].displayTime).toBe('23:00');
    });

    it('requests the previous-runs endpoint with previous_day1 variables', async () => {
        mockFetch({ hourly: makeHourly() });
        await fetchYesterdayForecast(37.57, 126.98);
        const url = globalThis.fetch.mock.calls[0][0];
        expect(url).toContain('previous-runs-api.open-meteo.com');
        expect(url).toContain('temperature_2m_previous_day1');
        expect(url).toContain('past_days=1');
    });

    it('returns null when hourly block is missing', async () => {
        mockFetch({});
        expect(await fetchYesterdayForecast(37.57, 126.98)).toBeNull();
    });

    it('returns null on non-ok HTTP response', async () => {
        mockFetch({ hourly: makeHourly() }, false);
        expect(await fetchYesterdayForecast(37.57, 126.98)).toBeNull();
    });

    it('returns null when a yesterday temperature is not a number', async () => {
        const hourly = makeHourly();
        hourly.temperature_2m_previous_day1[3] = null;
        mockFetch({ hourly });
        expect(await fetchYesterdayForecast(37.57, 126.98)).toBeNull();
    });

    it('returns null when fetch rejects (network error)', async () => {
        globalThis.fetch = vi.fn().mockRejectedValue(new Error('network down'));
        expect(await fetchYesterdayForecast(37.57, 126.98)).toBeNull();
    });
});
