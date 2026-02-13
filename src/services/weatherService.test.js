import { describe, expect, it, vi, afterEach } from 'vitest';
import { fetchWeatherByCoords, formatRelativeDate, getSolarTermInfo, isValidWeatherResponse } from './weatherService';

afterEach(() => {
    vi.restoreAllMocks();
});

describe('formatRelativeDate', () => {
    it('formats same day and adjacent day labels', () => {
        expect(formatRelativeDate(0, true)).toBe('오늘');
        expect(formatRelativeDate(1, true)).toBe('내일');
        expect(formatRelativeDate(1, false)).toBe('어제');
    });

    it('formats multi-day labels', () => {
        expect(formatRelativeDate(3, true)).toBe('3일 후');
        expect(formatRelativeDate(5, false)).toBe('5일 전');
    });
});

describe('getSolarTermInfo', () => {
    it('returns current term when date is exact term day', () => {
        const termDay = new Date('2026-02-04T09:00:00+09:00');
        const solar = getSolarTermInfo(termDay);
        expect(solar.today?.name).toBe('입춘');
        expect(solar.prev.name).toBe('대한');
        expect(solar.next.name).toBe('우수');
    });

    it('handles year boundary dates safely', () => {
        const nearYearEnd = new Date('2026-12-31T09:00:00+09:00');
        const solar = getSolarTermInfo(nearYearEnd);
        expect(solar.today).toBeNull();
        expect(solar.next.name).toBe('소한');
    });
});

describe('fetchWeatherByCoords', () => {
    const buildArray = (length, mapper) => Array.from({ length }, (_, idx) => mapper(idx));

    const createApiPayload = () => {
        const length = 192;
        const start = new Date('2026-02-13T00:00:00+09:00');
        const minutelyTime = buildArray(length, (idx) => {
            const time = new Date(start.getTime() + idx * 15 * 60 * 1000);
            return time.toISOString().slice(0, 16);
        });

        return {
            current: {
                temperature_2m: 6.5,
                relative_humidity_2m: 50,
                apparent_temperature: 4.9,
                weather_code: 1,
                wind_speed_10m: 3.2,
                time: '2026-02-13T15:00'
            },
            hourly: {
                temperature_2m: buildArray(48, (i) => i),
                apparent_temperature: buildArray(48, (i) => i),
                precipitation_probability: buildArray(48, (i) => i % 100),
                precipitation: buildArray(48, () => 0),
                wind_speed_10m: buildArray(48, () => 2)
            },
            minutely_15: {
                time: minutelyTime,
                temperature_2m: buildArray(length, (i) => 5 + (i % 7)),
                apparent_temperature: buildArray(length, (i) => 4 + (i % 7)),
                precipitation: buildArray(length, () => 0),
                wind_speed_10m: buildArray(length, () => 2),
                weather_code: buildArray(length, () => 1)
            }
        };
    };

    it('returns normalized 30-minute timeline for today and yesterday', async () => {
        const payload = createApiPayload();
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: true,
            json: async () => payload
        }));

        const result = await fetchWeatherByCoords(37.56, 126.97);
        expect(result.todayByHalfHour).toHaveLength(48);
        expect(result.yesterdayByHalfHour).toHaveLength(48);
        expect(result.todayByHalfHour[0]).toEqual(
            expect.objectContaining({
                displayTime: expect.any(String),
                temp: expect.any(Number),
                prob: expect.any(Number)
            })
        );
        expect(isValidWeatherResponse(result)).toBe(true);
    });

    it('throws when API response is not ok', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: false,
            status: 503
        }));
        await expect(fetchWeatherByCoords(37.56, 126.97)).rejects.toThrow('Weather API Error: 503');
    });
});
