import { describe, expect, it } from 'vitest';
import { BUCKET_LABELS, buildPrecipBuckets } from './weeklyDetail';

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
