import { describe, expect, it } from 'vitest';
import { alignPointsForVerification, computeVerification } from './forecastVerification';

describe('computeVerification', () => {
    it('marks accurate when no rain forecast and no rain happened', () => {
        const res = computeVerification({
            snapshotPoints: [{ temp: 10, prob: 0 }],
            actualPoints: [{ temp: 11, prob: 0, precip: 0 }]
        });
        expect(res.rainStatus).toBe('accurate');
    });

    it('marks missed when rain happened but max prob below threshold', () => {
        const res = computeVerification({
            snapshotPoints: [{ temp: 10, prob: 0 }],
            actualPoints: [{ temp: 10, prob: 0, precip: 1.0 }]
        });
        expect(res.rainStatus).toBe('missed');
    });

    it('marks false alarm when rain forecast but no rain happened', () => {
        const res = computeVerification({
            snapshotPoints: [{ temp: 10, prob: 0 }],
            actualPoints: [{ temp: 10, prob: 80, precip: 0 }]
        });
        expect(res.rainStatus).toBe('false_alarm');
    });
});

describe('alignPointsForVerification', () => {
    const makePoints = (count, stepMinutes) => Array.from({ length: count }, (_, i) => {
        const mins = i * stepMinutes;
        const h = String(Math.floor(mins / 60)).padStart(2, '0');
        const m = String(mins % 60).padStart(2, '0');
        return { displayTime: `${h}:${m}`, temp: 20, prob: 0, precip: 0 };
    });

    it('passes 30-min snapshots through unchanged', () => {
        const result = alignPointsForVerification(makePoints(48, 30), makePoints(48, 30));
        expect(result.snapshotPoints).toHaveLength(48);
        expect(result.actualPoints).toHaveLength(48);
    });

    it('filters actuals to on-the-hour entries for hourly snapshots', () => {
        const result = alignPointsForVerification(makePoints(24, 60), makePoints(48, 30));
        expect(result.actualPoints).toHaveLength(24);
        expect(result.actualPoints.every((p) => p.displayTime.endsWith(':00'))).toBe(true);
    });

    it('returns null for non-array input', () => {
        expect(alignPointsForVerification(null, [])).toBeNull();
        expect(alignPointsForVerification([], undefined)).toBeNull();
    });
});
