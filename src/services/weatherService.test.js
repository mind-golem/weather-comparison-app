import { describe, expect, it, vi, afterEach } from 'vitest';
import { fetchDailyForecast, fetchWeatherByCoords, formatRelativeDate, getSolarTermInfo, isValidWeatherResponse } from './weatherService';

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

describe('fetchDailyForecast', () => {
    // 2026-08-09는 일요일
    const makeDaily = () => ({
        time: ['2026-08-09', '2026-08-10', '2026-08-11', '2026-08-12', '2026-08-13', '2026-08-14', '2026-08-15'],
        weather_code: [0, 3, 61, 0, 2, 80, 1],
        temperature_2m_max: [33.2, 31.0, 28.4, 30.1, 32.6, 29.9, 31.5],
        temperature_2m_min: [25.1, 24.3, 23.8, 24.0, 25.5, 24.8, 25.0],
        precipitation_probability_max: [10, 30, 80, 5, 20, 70, 15]
    });

    const mockFetch = (payload, ok = true) => {
        globalThis.fetch = vi.fn().mockResolvedValue({ ok, json: async () => payload });
    };

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('maps 7 days with labels, icons and rounded temps', async () => {
        mockFetch({ daily: makeDaily() });
        const result = await fetchDailyForecast(37.57, 126.98);
        expect(result).toHaveLength(7);
        expect(result[0]).toEqual({
            dateKey: '2026-08-09',
            dayLabel: '오늘',
            icon: 'Sun',
            condition: '말끔한 하늘',
            tempMax: 33,
            tempMin: 25,
            prob: 10,
            hourlyTemps: null,
            precipBuckets: null
        });
        expect(result[1].dayLabel).toBe('월');
        expect(result[2].icon).toBe('Rain');
        expect(result[6].dayLabel).toBe('토');
    });

    it('requests daily variables for 7 forecast days', async () => {
        mockFetch({ daily: makeDaily() });
        await fetchDailyForecast(37.57, 126.98);
        const url = globalThis.fetch.mock.calls[0][0];
        expect(url).toContain('daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max');
        expect(url).toContain('forecast_days=7');
    });

    it('returns null when daily block is missing or malformed', async () => {
        mockFetch({});
        expect(await fetchDailyForecast(37.57, 126.98)).toBeNull();

        const broken = makeDaily();
        broken.temperature_2m_max = broken.temperature_2m_max.slice(0, 3);
        mockFetch({ daily: broken });
        expect(await fetchDailyForecast(37.57, 126.98)).toBeNull();
    });

    it('returns null on non-ok response and on network error', async () => {
        mockFetch({ daily: makeDaily() }, false);
        expect(await fetchDailyForecast(37.57, 126.98)).toBeNull();

        globalThis.fetch = vi.fn().mockRejectedValue(new Error('network down'));
        expect(await fetchDailyForecast(37.57, 126.98)).toBeNull();
    });

    it('maps snow weather codes to the Snow icon', async () => {
        const daily = makeDaily();
        daily.weather_code = [71, 73, 75, 77, 85, 86, 0];
        mockFetch({ daily });
        const result = await fetchDailyForecast(37.57, 126.98);

        expect(result.slice(0, 6).every((d) => d.icon === 'Snow')).toBe(true);
        expect(result[0].condition).toBe('약한 눈');
        expect(result[2].condition).toBe('강한 눈');
        // 눈이 아닌 코드는 영향을 받지 않는다
        expect(result[6].icon).toBe('Sun');
    });

    // 7일 x 24시간. 기온은 0..167 이라 잘라낸 구간을 인덱스로 확인할 수 있고,
    // 확률은 매일 0..23 이 반복돼 구간 최댓값이 5, 11, 17, 23 으로 고정된다.
    const makeHourly = () => ({
        time: Array.from({ length: 168 }, (_, i) => `h${i}`),
        temperature_2m: Array.from({ length: 168 }, (_, i) => i),
        precipitation_probability: Array.from({ length: 168 }, (_, i) => i % 24)
    });

    it('requests hourly temperature and precipitation probability in the same call', async () => {
        mockFetch({ daily: makeDaily(), hourly: makeHourly() });
        await fetchDailyForecast(37.57, 126.98);
        const url = globalThis.fetch.mock.calls[0][0];

        expect(url).toContain('hourly=temperature_2m,precipitation_probability');
        // 요청은 여전히 한 번뿐이다
        expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    });

    it('slices each day its own 24 hours of temperature', async () => {
        mockFetch({ daily: makeDaily(), hourly: makeHourly() });
        const result = await fetchDailyForecast(37.57, 126.98);

        expect(result[0].hourlyTemps).toHaveLength(24);
        expect(result[0].hourlyTemps[0]).toBe(0);
        expect(result[0].hourlyTemps[23]).toBe(23);
        // 둘째 날은 인덱스 24부터
        expect(result[1].hourlyTemps[0]).toBe(24);
        expect(result[6].hourlyTemps[23]).toBe(167);
    });

    it('rounds hourly temperatures to one decimal', async () => {
        const hourly = makeHourly();
        hourly.temperature_2m = Array.from({ length: 168 }, () => 21.4567);
        mockFetch({ daily: makeDaily(), hourly });
        const result = await fetchDailyForecast(37.57, 126.98);

        expect(result[0].hourlyTemps[0]).toBe(21.5);
    });

    it('marks a missing hour as null rather than zero degrees', async () => {
        const hourly = makeHourly();
        hourly.temperature_2m[5] = null;
        mockFetch({ daily: makeDaily(), hourly });
        const result = await fetchDailyForecast(37.57, 126.98);

        expect(result[0].hourlyTemps[5]).toBeNull();
        // 이웃한 시간은 영향을 받지 않는다
        expect(result[0].hourlyTemps[4]).toBe(4);
        expect(result[0].hourlyTemps[6]).toBe(6);
    });

    it('attaches six-hour precipitation buckets to each day', async () => {
        mockFetch({ daily: makeDaily(), hourly: makeHourly() });
        const result = await fetchDailyForecast(37.57, 126.98);

        expect(result[0].precipBuckets).toHaveLength(4);
        expect(result[0].precipBuckets.map((b) => b.label)).toEqual(['새벽', '오전', '오후', '밤']);
        expect(result[0].precipBuckets.map((b) => b.prob)).toEqual([5, 11, 17, 23]);
        expect(result[3].precipBuckets.map((b) => b.prob)).toEqual([5, 11, 17, 23]);
    });

    it('keeps the daily fields untouched when hourly is present', async () => {
        mockFetch({ daily: makeDaily(), hourly: makeHourly() });
        const result = await fetchDailyForecast(37.57, 126.98);

        expect(result[0].dayLabel).toBe('오늘');
        expect(result[0].tempMax).toBe(33);
        expect(result[0].tempMin).toBe(25);
        expect(result[0].prob).toBe(10);
        expect(result[0].icon).toBe('Sun');
    });

    it('returns null hourly fields when the hourly block is missing', async () => {
        mockFetch({ daily: makeDaily() });
        const result = await fetchDailyForecast(37.57, 126.98);

        expect(result).toHaveLength(7);
        expect(result[0].hourlyTemps).toBeNull();
        expect(result[0].precipBuckets).toBeNull();
        // daily 부분은 정상이어야 한다
        expect(result[0].tempMax).toBe(33);
    });

    it('returns null hourly fields when the hourly block is too short', async () => {
        const hourly = makeHourly();
        hourly.temperature_2m = hourly.temperature_2m.slice(0, 100);
        mockFetch({ daily: makeDaily(), hourly });
        const result = await fetchDailyForecast(37.57, 126.98);

        expect(result[0].hourlyTemps).toBeNull();
        expect(result[0].precipBuckets).toBeNull();
        expect(result[0].tempMax).toBe(33);
    });

    it('returns null hourly fields when only the probability array is short', async () => {
        const hourly = makeHourly();
        hourly.precipitation_probability = hourly.precipitation_probability.slice(0, 100);
        mockFetch({ daily: makeDaily(), hourly });
        const result = await fetchDailyForecast(37.57, 126.98);

        expect(result[0].hourlyTemps).toBeNull();
        expect(result[0].precipBuckets).toBeNull();
        expect(result[0].tempMax).toBe(33);
    });
});

describe('isValidWeatherResponse backward compatibility', () => {
    it('accepts cached data without dailyForecast field', () => {
        const legacy = {
            current: { temp: 25, timeStr: '2026-08-09T12:00' },
            currentLocHour: 12,
            todayByHalfHour: [],
            yesterdayByHalfHour: []
        };
        expect(isValidWeatherResponse(legacy)).toBe(true);
    });
});

describe('processWeatherData precipitation accumulation', () => {
    // 15분 간격 강수량은 각 구간의 누적량이므로, 30분 포인트는 인접 두 구간의 합이어야 한다.
    const createPrecipPayload = () => {
        const length = 192;
        const start = new Date('2026-02-13T00:00:00+09:00');
        const minutelyTime = Array.from({ length }, (_, idx) => {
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
                temperature_2m: Array.from({ length: 48 }, (_, i) => i),
                apparent_temperature: Array.from({ length: 48 }, (_, i) => i),
                precipitation_probability: Array.from({ length: 48 }, (_, i) => i % 100),
                precipitation: Array.from({ length: 48 }, () => 0),
                wind_speed_10m: Array.from({ length: 48 }, () => 2)
            },
            minutely_15: {
                time: minutelyTime,
                temperature_2m: Array.from({ length }, (_, i) => 5 + (i % 7)),
                apparent_temperature: Array.from({ length }, (_, i) => 4 + (i % 7)),
                // 0,1,2,0,1,2... 정수라 부동소수점 오차 없이 합을 검증할 수 있다
                precipitation: Array.from({ length }, (_, i) => i % 3),
                wind_speed_10m: Array.from({ length }, () => 2),
                weather_code: Array.from({ length }, () => 1)
            }
        };
    };

    it('sums adjacent 15-minute intervals into each 30-minute point', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: true,
            json: async () => createPrecipPayload()
        }));

        const result = await fetchWeatherByCoords(37.56, 126.97);
        // 어제 첫 포인트 = m[0] + m[1] = 0 + 1 = 1
        expect(result.yesterdayByHalfHour[0].precip).toBe(1);
        // 어제 두 번째 포인트 = m[2] + m[3] = 2 + 0 = 2
        expect(result.yesterdayByHalfHour[1].precip).toBe(2);
    });

    it('preserves the daily total across resampling', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: true,
            json: async () => createPrecipPayload()
        }));

        const result = await fetchWeatherByCoords(37.56, 126.97);
        // m[i] = i % 3 이므로 96개(32주기 x 3) 합은 96
        const expectedTotal = Array.from({ length: 96 }, (_, i) => i % 3).reduce((a, b) => a + b, 0);
        const actualTotal = result.yesterdayByHalfHour.reduce((sum, p) => sum + p.precip, 0);
        expect(actualTotal).toBe(expectedTotal);
        expect(actualTotal).toBe(96);
    });

    it('still samples temperature at the interval start (instantaneous field)', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: true,
            json: async () => createPrecipPayload()
        }));

        const result = await fetchWeatherByCoords(37.56, 126.97);
        // temp = 5 + (i % 7), 두 번째 포인트는 i=2 이므로 7
        expect(result.yesterdayByHalfHour[1].temp).toBe(7);
    });
});
