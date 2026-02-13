import { describe, expect, it } from 'vitest';
import { computeVerification } from './forecastVerification';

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

