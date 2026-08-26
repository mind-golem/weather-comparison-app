import { describe, expect, it } from 'vitest';
import { buildWidgetSummary, shortenPlace } from './widgetSummary';

const halfHour = (count, base) =>
    Array.from({ length: count }, (_, i) => ({
        displayTime: `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`,
        temp: base + i
    }));

// currentLocHour 12 -> 인덱스 24. today[24]=44, yesterday[24]=39 이므로 delta는 +5.
const makeData = (over = {}) => ({
    current: { temp: 25, condition: '흐림', icon: 'Cloud' },
    currentLocHour: 12,
    todayByHalfHour: halfHour(48, 20),
    yesterdayByHalfHour: halfHour(48, 15),
    dailyForecast: [{ dateKey: '2026-08-26', dayLabel: '오늘', tempMax: 30, tempMin: 24, prob: 40 }],
    ...over
});

describe('buildWidgetSummary', () => {
    it('fills every field from a complete weather payload', () => {
        const s = buildWidgetSummary(makeData(), '서울');

        expect(s.place).toBe('서울');
        expect(s.temp).toBe(25);
        expect(s.icon).toBe('Cloud');
        expect(s.condition).toBe('흐림');
        expect(s.tempMax).toBe(30);
        expect(s.tempMin).toBe(24);
        expect(s.prob).toBe(40);
    });

    it('takes the delta at the current half-hour index', () => {
        // currentLocHour 12 -> index 24 -> 44 - 39 = 5
        expect(buildWidgetSummary(makeData(), '서울').delta).toBe(5);
    });

    it('stores updatedAt as epoch milliseconds so the widget can subtract without parsing', () => {
        const before = Date.now();
        const s = buildWidgetSummary(makeData(), '서울');

        expect(typeof s.updatedAt).toBe('number');
        expect(s.updatedAt).toBeGreaterThanOrEqual(before);
        expect(s.updatedAt).toBeLessThanOrEqual(Date.now());
    });

    it('leaves delta null but keeps the rest when yesterday is missing', () => {
        const s = buildWidgetSummary(makeData({ yesterdayByHalfHour: null }), '서울');

        expect(s.delta).toBeNull();
        expect(s.temp).toBe(25);
        expect(s.tempMax).toBe(30);
    });

    it('leaves the daily fields null but keeps the rest when there is no daily forecast', () => {
        const s = buildWidgetSummary(makeData({ dailyForecast: null }), '서울');

        expect(s.tempMax).toBeNull();
        expect(s.tempMin).toBeNull();
        expect(s.prob).toBeNull();
        expect(s.temp).toBe(25);
        expect(s.delta).toBe(5);
    });

    it('returns null without the pieces it cannot do without', () => {
        expect(buildWidgetSummary(null, '서울')).toBeNull();
        expect(buildWidgetSummary(makeData({ current: null }), '서울')).toBeNull();
        expect(buildWidgetSummary(makeData({ todayByHalfHour: null }), '서울')).toBeNull();
    });

    it('does not throw when the current index falls outside the arrays', () => {
        const s = buildWidgetSummary(makeData({ currentLocHour: 99 }), '서울');

        expect(s).not.toBeNull();
        expect(s.delta).toBeNull();
        expect(s.temp).toBe(25);
    });

    it('tolerates a missing location name', () => {
        expect(buildWidgetSummary(makeData(), undefined).place).toBe('');
    });

    it('returns null when the current temperature is not a usable number', () => {
        expect(buildWidgetSummary(makeData({ current: { condition: '흐림', icon: 'Cloud' } }), '서울')).toBeNull();
        expect(buildWidgetSummary(makeData({ current: { temp: null, condition: '흐림', icon: 'Cloud' } }), '서울')).toBeNull();
    });

    it('keeps all eleven keys through JSON serialization', () => {
        const parsed = JSON.parse(JSON.stringify(buildWidgetSummary(makeData({ dailyForecast: null }), '서울')));

        expect(Object.keys(parsed).sort()).toEqual(
            [
                'condition', 'delta', 'icon', 'place', 'prob', 'temp',
                'tempMax', 'tempMin', 'updatedAt', 'yesterdayMax', 'yesterdayMin'
            ].sort()
        );
        // 값이 null이어도 키가 사라지면 안 된다 — 위젯이 키 존재로 판단한다
        expect(parsed.tempMax).toBeNull();
    });

    it('reports a zero delta rather than dropping it', () => {
        const same = Array.from({ length: 48 }, (_, i) => ({ temp: 20 + i }));
        const s = buildWidgetSummary(makeData({ todayByHalfHour: same, yesterdayByHalfHour: same }), '서울');

        expect(s.delta).toBe(0);
    });
});

describe('shortenPlace', () => {
    it('drops the coordinate parenthetical GPS locations carry', () => {
        expect(shortenPlace('내 주변 (37.46, 127.04)')).toBe('내 주변');
        expect(shortenPlace('내 주변 (-33.87, -151.21)')).toBe('내 주변');
    });

    it('keeps a parenthetical that is not a coordinate pair', () => {
        // 검색으로 고른 지역 이름에는 괄호가 정상적으로 들어갈 수 있다.
        expect(shortenPlace('서울 (강남)')).toBe('서울 (강남)');
        expect(shortenPlace('Springfield (IL)')).toBe('Springfield (IL)');
    });

    it('returns an empty string for a missing name', () => {
        expect(shortenPlace(null)).toBe('');
        expect(shortenPlace(undefined)).toBe('');
    });
});

describe('buildWidgetSummary yesterday range', () => {
    it('reports yesterday high and low from the observed half-hour series', () => {
        // yesterday = 15..62 across 48 points
        const s = buildWidgetSummary(makeData(), '서울');
        expect(s.yesterdayMax).toBe(62);
        expect(s.yesterdayMin).toBe(15);
    });

    it('reports null when yesterday has no finite temperature', () => {
        const s = buildWidgetSummary(
            makeData({ yesterdayByHalfHour: [{ temp: null }, { temp: NaN }, {}] }),
            '서울'
        );
        expect(s.yesterdayMax).toBeNull();
        expect(s.yesterdayMin).toBeNull();
    });

    it('ignores non-finite points instead of letting them poison the range', () => {
        const s = buildWidgetSummary(
            makeData({ yesterdayByHalfHour: [{ temp: 10 }, { temp: null }, { temp: 20 }] }),
            '서울'
        );
        expect(s.yesterdayMax).toBe(20);
        expect(s.yesterdayMin).toBe(10);
    });

    it('does not let a null temperature become a zero in the delta', () => {
        // Number(null) === 0 — 걸러내지 않으면 어제가 0°였던 것처럼 읽힌다.
        const s = buildWidgetSummary(
            makeData({ yesterdayByHalfHour: Array.from({ length: 48 }, () => ({ temp: null })) }),
            '서울'
        );
        expect(s.delta).toBeNull();
    });

    it('strips coordinates from the place it stores', () => {
        expect(buildWidgetSummary(makeData(), '내 주변 (37.46, 127.04)').place).toBe('내 주변');
    });
});
