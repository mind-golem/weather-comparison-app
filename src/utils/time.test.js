import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { formatKoreanRelativeTime, formatKoreanClock } from './time';

describe('time utilities', () => {
    const originalDateNow = globalThis.Date.now;
    const MOCK_NOW = new Date('2024-05-20T12:00:00Z').getTime();

    beforeEach(() => {
        globalThis.Date.now = () => MOCK_NOW;
    });

    afterEach(() => {
        globalThis.Date.now = originalDateNow;
    });

    describe('formatKoreanRelativeTime', () => {
        it('returns default message for null or undefined input', () => {
            expect(formatKoreanRelativeTime(null)).toBe('업데이트 시간 없음');
            expect(formatKoreanRelativeTime(undefined)).toBe('업데이트 시간 없음');
            expect(formatKoreanRelativeTime('')).toBe('업데이트 시간 없음');
        });

        it('returns default message for invalid date string', () => {
            expect(formatKoreanRelativeTime('invalid-date')).toBe('업데이트 시간 없음');
        });

        it('returns "방금 전" for difference less than 1 minute', () => {
            const lessThanMinute = new Date(MOCK_NOW - 30 * 1000).toISOString();
            expect(formatKoreanRelativeTime(lessThanMinute)).toBe('방금 전');
        });

        it('returns "X분 전" for difference between 1 and 59 minutes', () => {
            const fiveMinutesAgo = new Date(MOCK_NOW - 5 * 60 * 1000).toISOString();
            expect(formatKoreanRelativeTime(fiveMinutesAgo)).toBe('5분 전');

            const fiftyNineMinutesAgo = new Date(MOCK_NOW - 59 * 60 * 1000).toISOString();
            expect(formatKoreanRelativeTime(fiftyNineMinutesAgo)).toBe('59분 전');
        });

        it('returns "X시간 전" for difference between 1 and 23 hours', () => {
            const oneHourAgo = new Date(MOCK_NOW - 60 * 60 * 1000).toISOString();
            expect(formatKoreanRelativeTime(oneHourAgo)).toBe('1시간 전');

            const twentyThreeHoursAgo = new Date(MOCK_NOW - 23 * 60 * 60 * 1000).toISOString();
            expect(formatKoreanRelativeTime(twentyThreeHoursAgo)).toBe('23시간 전');
        });

        it('returns "X일 전" for difference of 24 hours or more', () => {
            const oneDayAgo = new Date(MOCK_NOW - 24 * 60 * 60 * 1000).toISOString();
            expect(formatKoreanRelativeTime(oneDayAgo)).toBe('1일 전');

            const tenDaysAgo = new Date(MOCK_NOW - 10 * 24 * 60 * 60 * 1000).toISOString();
            expect(formatKoreanRelativeTime(tenDaysAgo)).toBe('10일 전');
        });

        it('returns "방금 전" for future dates (diffMs < 0)', () => {
            const futureDate = new Date(MOCK_NOW + 10000).toISOString();
            expect(formatKoreanRelativeTime(futureDate)).toBe('방금 전');
        });
    });

    describe('formatKoreanClock', () => {
        it('returns "--:--" for null or undefined input', () => {
            expect(formatKoreanClock(null)).toBe('--:--');
            expect(formatKoreanClock(undefined)).toBe('--:--');
        });

        it('returns "--:--" for invalid date string', () => {
            expect(formatKoreanClock('invalid-date')).toBe('--:--');
        });

        it('formats valid ISO string to HH:mm', () => {
            // Note: date.getHours() and getMinutes() use local time.
            // In CI/Sandbox it's usually UTC.
            const date = new Date('2024-05-20T14:30:00Z');
            const expectedHours = date.getHours().toString().padStart(2, '0');
            const expectedMinutes = date.getMinutes().toString().padStart(2, '0');
            const expected = `${expectedHours}:${expectedMinutes}`;

            expect(formatKoreanClock('2024-05-20T14:30:00Z')).toBe(expected);
        });
    });
});
