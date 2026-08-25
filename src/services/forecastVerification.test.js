import { describe, expect, it } from 'vitest';
import { alignPointsForVerification, computeVerification } from './forecastVerification';

describe('computeVerification', () => {
    it('marks accurate when neither forecast nor reality had rain', () => {
        const res = computeVerification({
            snapshotPoints: [{ temp: 10, prob: 0, precip: 0 }],
            actualPoints: [{ temp: 11, prob: 0, precip: 0 }]
        });
        expect(res.rainStatus).toBe('accurate');
        expect(res.rainLabel).toBe('예보대로 맑았어요.');
    });

    it('marks accurate when both forecast and reality had rain', () => {
        const res = computeVerification({
            snapshotPoints: [{ temp: 10, prob: 0, precip: 3.0 }],
            actualPoints: [{ temp: 10, prob: 0, precip: 4.0 }]
        });
        expect(res.rainStatus).toBe('accurate');
        expect(res.rainLabel).toBe('예보대로 비가 내렸어요.');
    });

    it('marks missed when rain happened but the forecast had none', () => {
        const res = computeVerification({
            snapshotPoints: [{ temp: 10, prob: 0, precip: 0 }],
            actualPoints: [{ temp: 10, prob: 0, precip: 1.0 }]
        });
        expect(res.rainStatus).toBe('missed');
    });

    it('marks false alarm when the forecast had rain but reality did not', () => {
        const res = computeVerification({
            snapshotPoints: [{ temp: 10, prob: 0, precip: 2.0 }],
            actualPoints: [{ temp: 10, prob: 0, precip: 0 }]
        });
        expect(res.rainStatus).toBe('false_alarm');
    });

    it('reads the forecast total from the snapshot, not the actuals', () => {
        const res = computeVerification({
            snapshotPoints: [{ temp: 10, prob: 0, precip: 1.5 }, { temp: 10, prob: 0, precip: 2.0 }],
            actualPoints: [{ temp: 10, prob: 99, precip: 0.25 }, { temp: 10, prob: 99, precip: 0.25 }]
        });
        expect(res.forecastPrecip).toBe(3.5);
        expect(res.totalPrecip).toBe(0.5);
        expect(res.maxProb).toBeUndefined();
    });

    it('ignores probability entirely when deciding rain status', () => {
        // 실제값 prob이 100%여도 강수량이 없으면 비가 온 것으로 치지 않는다
        const res = computeVerification({
            snapshotPoints: [{ temp: 10, prob: 0, precip: 0 }],
            actualPoints: [{ temp: 10, prob: 100, precip: 0 }]
        });
        expect(res.rainStatus).toBe('accurate');
    });

    it('rounds before thresholding so the displayed total and verdict agree', () => {
        // 원시 합계 0.46mm는 0.5mm 미만이지만 반올림하면 0.5mm로 표시된다.
        // 판정도 반올림된 값 기준이어야 카드에 "0.5mm"라고 쓰고도 "비가 안 왔다"고 말하는 모순이 생기지 않는다.
        const res = computeVerification({
            snapshotPoints: [{ temp: 10, prob: 0, precip: 0 }],
            actualPoints: [{ temp: 10, prob: 0, precip: 0.46 }]
        });
        expect(res.totalPrecip).toBe(0.5);
        expect(res.rainStatus).toBe('missed');
    });

    it('returns null for empty input', () => {
        expect(computeVerification({ snapshotPoints: [], actualPoints: [] })).toBeNull();
        expect(computeVerification({ snapshotPoints: null, actualPoints: [] })).toBeNull();
    });
});

describe('alignPointsForVerification', () => {
    // stepMinutes 간격으로 count개. precip은 포인트마다 1mm씩 둬서 합계를 검증한다.
    const makePoints = (count, stepMinutes, precipEach = 0) => Array.from({ length: count }, (_, i) => {
        const mins = i * stepMinutes;
        const h = String(Math.floor(mins / 60)).padStart(2, '0');
        const m = String(mins % 60).padStart(2, '0');
        return { displayTime: `${h}:${m}`, temp: 20, prob: 0, precip: precipEach };
    });

    it('passes 30-min snapshots through unchanged', () => {
        const result = alignPointsForVerification(makePoints(48, 30), makePoints(48, 30));
        expect(result.snapshotPoints).toHaveLength(48);
        expect(result.actualPoints).toHaveLength(48);
    });

    it('resamples 30-min actuals to the hourly snapshot resolution', () => {
        const result = alignPointsForVerification(makePoints(24, 60), makePoints(48, 30));
        expect(result.snapshotPoints).toHaveLength(24);
        expect(result.actualPoints).toHaveLength(24);
        expect(result.actualPoints.every((p) => p.displayTime.endsWith(':00'))).toBe(true);
    });

    it('sums precipitation into the hourly bucket instead of dropping it', () => {
        // 실제값 48개 x 1mm = 48mm. 리샘플 후에도 총합이 보존되어야 한다.
        const result = alignPointsForVerification(makePoints(24, 60), makePoints(48, 30, 1));
        const total = result.actualPoints.reduce((sum, p) => sum + p.precip, 0);
        expect(total).toBe(48);
        // 각 시간대는 :00과 :30 두 항목의 합이므로 2mm
        expect(result.actualPoints[0].precip).toBe(2);
    });

    it('samples temperature from the on-the-hour entry', () => {
        const actuals = makePoints(48, 30);
        actuals[0].temp = 11; // 00:00
        actuals[1].temp = 99; // 00:30 — 합산되면 안 되고 선택되어서도 안 된다
        const result = alignPointsForVerification(makePoints(24, 60), actuals);
        expect(result.actualPoints[0].temp).toBe(11);
    });

    it('takes the max probability within each hour', () => {
        const actuals = makePoints(48, 30);
        actuals[0].prob = 10;
        actuals[1].prob = 70;
        const result = alignPointsForVerification(makePoints(24, 60), actuals);
        expect(result.actualPoints[0].prob).toBe(70);
    });

    it('drops snapshot points that have no matching actual hour, keeping arrays paired', () => {
        // 실제값에서 01시대(인덱스 2,3)를 제거한다
        const actuals = makePoints(48, 30).filter((p) => !p.displayTime.startsWith('01:'));
        const result = alignPointsForVerification(makePoints(24, 60), actuals);
        expect(result.snapshotPoints).toHaveLength(23);
        expect(result.actualPoints).toHaveLength(23);
        expect(result.snapshotPoints.some((p) => p.displayTime === '01:00')).toBe(false);
    });

    it('returns null for non-array input', () => {
        expect(alignPointsForVerification(null, [])).toBeNull();
        expect(alignPointsForVerification([], undefined)).toBeNull();
    });
});
