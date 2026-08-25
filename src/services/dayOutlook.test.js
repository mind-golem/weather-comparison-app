import { describe, expect, it } from 'vitest';
import { buildDayOutlook, RAIN_LIKELY_PROB, TEMP_SWING_MIN } from './dayOutlook';

// 기본값을 갖는 포인트 하나. 관심 있는 필드만 덮어쓴다.
const pt = (over = {}) => ({ displayTime: '12:00', temp: 20, prob: 0, precip: 0, icon: 'Sun', ...over });

const TOMORROW = {
    dateKey: '2026-08-26',
    dayLabel: '수',
    icon: 'CloudRain',
    condition: '비',
    tempMax: 31,
    tempMin: 24,
    prob: 20
};

describe('buildDayOutlook', () => {
    it('exposes the thresholds it decides with', () => {
        expect(RAIN_LIKELY_PROB).toBe(40);
        expect(TEMP_SWING_MIN).toBe(3);
    });

    it('reports rain when the rest of the day is wet', () => {
        const points = [
            pt({ displayTime: '19:00', temp: 27 }),
            pt({ displayTime: '20:00', temp: 26, prob: 60, precip: 1.2 }),
            pt({ displayTime: '21:00', temp: 25, prob: 80, precip: 1.8 })
        ];
        const out = buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW });

        expect(out.kind).toBe('precipitation');
        expect(out.title).toBe('남은 하루 예보');
        expect(out.precipType).toBe('rain');
        expect(out.startTime).toBe('20:00');
        expect(out.maxProb).toBe(80);
        expect(out.totalPrecip).toBe(3);
    });

    it('calls it snow when a remaining point carries the Snow icon', () => {
        const points = [
            pt({ displayTime: '19:00' }),
            pt({ displayTime: '20:00', prob: 70, precip: 0.5, icon: 'Snow' })
        ];
        const out = buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW });

        expect(out.kind).toBe('precipitation');
        expect(out.precipType).toBe('snow');
    });

    it('treats a probability exactly at the threshold as rain', () => {
        const points = [pt({ displayTime: '19:00' }), pt({ displayTime: '20:00', prob: 40 })];
        expect(buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW }).kind).toBe('precipitation');
    });

    it('does not call it rain just below the threshold', () => {
        const points = [pt({ displayTime: '19:00' }), pt({ displayTime: '20:00', prob: 39 })];
        expect(buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW }).kind).not.toBe('precipitation');
    });

    it('reports measurable rain even when the probability is low', () => {
        const points = [pt({ displayTime: '19:00' }), pt({ displayTime: '20:00', prob: 10, precip: 0.4 })];
        const out = buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW });

        expect(out.kind).toBe('precipitation');
        expect(out.startTime).toBe('20:00');
    });

    it('reports the remaining temperature swing when the day stays dry', () => {
        const points = [
            pt({ displayTime: '12:00', temp: 20 }),
            pt({ displayTime: '14:00', temp: 30 }),
            pt({ displayTime: '20:00', temp: 25 })
        ];
        const out = buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW });

        expect(out.kind).toBe('temperature');
        expect(out.title).toBe('남은 하루 예보');
        expect(out.items).toEqual([
            { label: '남은 시간 최고', time: '14:00', temp: 30, direction: 'up' },
            { label: '남은 시간 최저', time: '20:00', temp: 25, direction: 'down' }
        ]);
    });

    it('treats a swing exactly at the threshold as worth showing', () => {
        const points = [
            pt({ displayTime: '12:00', temp: 20 }),
            pt({ displayTime: '18:00', temp: 25 }),
            pt({ displayTime: '20:00', temp: 22 })
        ];
        expect(buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW }).kind).toBe('temperature');
    });

    it('falls through to tomorrow when the swing is too small to mention', () => {
        const points = [
            pt({ displayTime: '12:00', temp: 20 }),
            pt({ displayTime: '18:00', temp: 25 }),
            pt({ displayTime: '20:00', temp: 23 })
        ];
        const out = buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW });

        expect(out.kind).toBe('tomorrow');
        expect(out.title).toBe('내일 미리보기');
        expect(out.tempMin).toBe(24);
        expect(out.tempMax).toBe(31);
        expect(out.prob).toBe(20);
        expect(out.condition).toBe('비');
        expect(out.icon).toBe('CloudRain');
    });

    it('falls through to tomorrow late at night when one point remains', () => {
        // 22시 시나리오: 남은 것이 23:00 하나뿐이라 변화폭이 0이다
        const points = [
            pt({ displayTime: '14:00', temp: 30 }),
            pt({ displayTime: '22:00', temp: 26 }),
            pt({ displayTime: '23:00', temp: 25 })
        ];
        expect(buildDayOutlook({ points, currentIndex: 1, tomorrow: TOMORROW }).kind).toBe('tomorrow');
    });

    it('falls through to tomorrow when the index is past the end of the day', () => {
        const points = [pt({ temp: 20 }), pt({ temp: 30 }), pt({ temp: 25 })];
        expect(buildDayOutlook({ points, currentIndex: 99, tomorrow: TOMORROW }).kind).toBe('tomorrow');
    });

    it('returns null when it would fall through to tomorrow but has no tomorrow', () => {
        const points = [pt({ temp: 20 }), pt({ temp: 21 })];
        expect(buildDayOutlook({ points, currentIndex: 0, tomorrow: null })).toBeNull();
    });

    it('returns null without usable points', () => {
        expect(buildDayOutlook({ points: null, currentIndex: 0, tomorrow: TOMORROW })).toBeNull();
        expect(buildDayOutlook({ points: [], currentIndex: 0, tomorrow: TOMORROW })).toBeNull();
    });

    it('never labels anything "오늘 최고"', () => {
        const points = [
            pt({ displayTime: '12:00', temp: 20 }),
            pt({ displayTime: '14:00', temp: 30 }),
            pt({ displayTime: '20:00', temp: 25 })
        ];
        const out = buildDayOutlook({ points, currentIndex: 0, tomorrow: TOMORROW });

        expect(JSON.stringify(out)).not.toContain('오늘 최고');
        expect(JSON.stringify(out)).not.toContain('오늘 최저');
    });
});
