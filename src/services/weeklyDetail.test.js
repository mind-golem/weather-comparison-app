import { describe, expect, it } from 'vitest';
import { BUCKET_LABELS, buildComparisonSeries, buildPrecipBuckets, buildRangeAxis } from './weeklyDetail';

// 0..23 이 순서대로 들어가면 구간 최댓값은 5, 11, 17, 23 이 된다
const ramp = () => Array.from({ length: 24 }, (_, h) => h);

describe('buildPrecipBuckets', () => {
    it('labels the four six-hour buckets in order', () => {
        expect(BUCKET_LABELS).toEqual(['새벽', '오전', '오후', '밤']);
        expect(buildPrecipBuckets(ramp()).map((b) => b.label)).toEqual(['새벽', '오전', '오후', '밤']);
    });

    it('takes the maximum within each bucket, not the average', () => {
        const result = buildPrecipBuckets(ramp());
        expect(result.map((b) => b.prob)).toEqual([5, 11, 17, 23]);
    });

    it('reports a spike even when the rest of the bucket is dry', () => {
        const probs = Array.from({ length: 24 }, () => 0);
        probs[15] = 90; // 오후 구간(12-18) 한복판
        const result = buildPrecipBuckets(probs);
        expect(result[2].prob).toBe(90);
        expect(result[0].prob).toBe(0);
        expect(result[3].prob).toBe(0);
    });

    it('rounds fractional probabilities', () => {
        const probs = Array.from({ length: 24 }, () => 0);
        probs[3] = 42.6;
        expect(buildPrecipBuckets(probs)[0].prob).toBe(43);
    });

    it('treats null entries as zero rather than breaking', () => {
        const probs = Array.from({ length: 24 }, () => null);
        probs[1] = 30;
        const result = buildPrecipBuckets(probs);
        expect(result[0].prob).toBe(30);
        expect(result[1].prob).toBe(0);
    });

    it('returns null without a full day of hours', () => {
        expect(buildPrecipBuckets(null)).toBeNull();
        expect(buildPrecipBuckets([])).toBeNull();
        expect(buildPrecipBuckets(Array.from({ length: 23 }, () => 0))).toBeNull();
    });
});

describe('buildRangeAxis', () => {
    const day = (tempMin, tempMax) => ({ tempMin, tempMax });

    // 2026-08-25 서울 실측 (여름). 목업의 하드코딩 축은 이 주에서 7일 중 4일이 넘쳤다.
    const SUMMER = [
        day(23.8, 30.2), day(23.9, 30.1), day(23.3, 28.9), day(23.7, 28.9),
        day(24.0, 27.4), day(22.0, 26.5), day(19.9, 28.0)
    ];
    // 2026-01-10~16 서울 실측 (겨울). 목업 축에서는 전부 화면 왼쪽 밖이었다.
    const WINTER = [
        day(-5.0, 4.1), day(-9.5, -5.0), day(-10.7, 0.3), day(-8.5, 1.0),
        day(-10.6, -0.4), day(-1.4, 7.2), day(-1.7, 6.2)
    ];

    const allInside = (axis) => axis.bars.every((b) => b.left >= 0 && b.left + b.width <= 100 + 1e-9);

    it('derives the domain from the week, padded by a degree on each side', () => {
        const axis = buildRangeAxis(SUMMER);
        expect(axis.domainMin).toBe(18); // floor(19.9) - 1
        expect(axis.domainMax).toBe(32); // ceil(30.2) + 1
    });

    it('keeps every summer bar inside the track', () => {
        expect(allInside(buildRangeAxis(SUMMER))).toBe(true);
    });

    it('keeps every winter bar inside the track', () => {
        const axis = buildRangeAxis(WINTER);
        expect(axis.domainMin).toBe(-12);
        expect(axis.domainMax).toBe(9);
        expect(allInside(axis)).toBe(true);
    });

    it('makes the widest bar the day with the largest swing', () => {
        const axis = buildRangeAxis(SUMMER);
        const widest = axis.bars.indexOf(axis.bars.reduce((a, b) => (b.width > a.width ? b : a)));
        // 8/31: 19.9~28.0 = 8.1° 로 이 주에서 가장 큼
        expect(widest).toBe(6);
    });

    it('returns one bar per day, in order', () => {
        expect(buildRangeAxis(SUMMER).bars).toHaveLength(7);
    });

    it('places a bar at its minimum on the shared axis', () => {
        // domain 14..26, span 12
        const axis = buildRangeAxis([day(20, 20), day(15, 25)]);
        expect(axis.bars[1].left).toBeCloseTo(8.333, 3);   // (15-14)/12*100
        expect(axis.bars[1].width).toBeCloseTo(83.333, 3); // 10/12*100
    });

    it('still shows a visible bar when a day has no swing at all', () => {
        const axis = buildRangeAxis([day(20, 20), day(15, 25)]);
        expect(axis.bars[0].width).toBeGreaterThan(0);
        expect(allInside(axis)).toBe(true);
    });

    it('handles a week where every day is identical', () => {
        const axis = buildRangeAxis([day(20, 20), day(20, 20)]);
        expect(Number.isFinite(axis.bars[0].left)).toBe(true);
        expect(Number.isFinite(axis.bars[0].width)).toBe(true);
        expect(allInside(axis)).toBe(true);
    });

    it('returns null for unusable input', () => {
        expect(buildRangeAxis(null)).toBeNull();
        expect(buildRangeAxis([])).toBeNull();
        expect(buildRangeAxis([{ tempMin: null, tempMax: 20 }])).toBeNull();
    });

    it('normalizes a single inverted day (swaps min and max)', () => {
        const axis = buildRangeAxis([day(30, 20)]);
        // day(20, 30)과 동일하게 20-30 범위로 취급되어야 한다
        expect(allInside(axis)).toBe(true);
        expect(axis.bars[0].width).toBeGreaterThan(0);
        expect(Number.isFinite(axis.bars[0].left)).toBe(true);
    });

    it('normalizes an inverted day mixed with normal days', () => {
        // Day 0: 정상 (20-25)
        // Day 1: 역전 (25-20) - 정규화 후 (20-25)로 취급되어야 한다
        // Day 2: 정상 (15-30)
        const axis = buildRangeAxis([day(20, 25), day(25, 20), day(15, 30)]);
        expect(axis.bars).toHaveLength(3);
        expect(allInside(axis)).toBe(true);
        // 정규화 후 Day 0과 Day 1의 폭은 같아야 한다
        expect(axis.bars[0].width).toEqual(axis.bars[1].width);
        // Day 2가 가장 넓어야 한다 (일교차 15°)
        const widest = axis.bars.reduce((a, b) => (b.width > a.width ? b : a));
        expect(widest).toEqual(axis.bars[2]);
    });
});

describe('buildComparisonSeries', () => {
    const halfHour = (count, base) =>
        Array.from({ length: count }, (_, i) => ({
            displayTime: `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`,
            temp: base + i
        }));

    const week = () => [
        { dateKey: '2026-08-26', dayLabel: '오늘', hourlyTemps: Array.from({ length: 24 }, (_, h) => 20 + h) },
        { dateKey: '2026-08-27', dayLabel: '목', hourlyTemps: Array.from({ length: 24 }, (_, h) => 10 + h) },
        { dateKey: '2026-08-28', dayLabel: '금', hourlyTemps: null }
    ];

    it('compares today against yesterday for the first row', () => {
        const result = buildComparisonSeries({
            days: week(), index: 0,
            todayByHalfHour: halfHour(48, 20), yesterdayByHalfHour: halfHour(48, 15)
        });

        expect(result.series).toHaveLength(2);
        expect(result.series[0].label).toBe('오늘');
        expect(result.series[1].label).toBe('어제');
        expect(result.series[0].points).toHaveLength(48);
        expect(result.series[1].points).toHaveLength(48);
        expect(result.series[0].points[0]).toBe(20);
        expect(result.series[1].points[0]).toBe(15);
        expect(result.timeLabels[0]).toBe('00:00');
        expect(result.timeLabels[47]).toBe('23:30');
    });

    it('compares today against the chosen day for any other row', () => {
        const result = buildComparisonSeries({
            days: week(), index: 1,
            todayByHalfHour: halfHour(48, 20), yesterdayByHalfHour: halfHour(48, 15)
        });

        expect(result.series[0].label).toBe('오늘');
        expect(result.series[1].label).toBe('목');
        expect(result.series[0].points).toHaveLength(24);
        expect(result.series[1].points).toHaveLength(24);
        expect(result.series[0].points[0]).toBe(20);
        expect(result.series[1].points[0]).toBe(10);
        expect(result.timeLabels).toHaveLength(24);
        expect(result.timeLabels[0]).toBe('00:00');
        expect(result.timeLabels[23]).toBe('23:00');
    });

    it('uses the shorter length when the two half-hour arrays disagree', () => {
        const result = buildComparisonSeries({
            days: week(), index: 0,
            todayByHalfHour: halfHour(48, 20), yesterdayByHalfHour: halfHour(30, 15)
        });

        expect(result.series[0].points).toHaveLength(30);
        expect(result.series[1].points).toHaveLength(30);
        expect(result.timeLabels).toHaveLength(30);
    });

    it('returns null when the chosen day has no hourly temperatures', () => {
        expect(buildComparisonSeries({
            days: week(), index: 2,
            todayByHalfHour: halfHour(48, 20), yesterdayByHalfHour: halfHour(48, 15)
        })).toBeNull();
    });

    it('returns null when yesterday is missing on the first row', () => {
        expect(buildComparisonSeries({
            days: week(), index: 0,
            todayByHalfHour: halfHour(48, 20), yesterdayByHalfHour: null
        })).toBeNull();
    });

    it('returns null for an index that is not in the week', () => {
        expect(buildComparisonSeries({
            days: week(), index: 9,
            todayByHalfHour: halfHour(48, 20), yesterdayByHalfHour: halfHour(48, 15)
        })).toBeNull();
        expect(buildComparisonSeries({
            days: null, index: 0, todayByHalfHour: [], yesterdayByHalfHour: []
        })).toBeNull();
    });
});
