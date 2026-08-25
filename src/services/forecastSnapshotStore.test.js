import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { getDateKeyFromApiTime, makeLocationBucket, shiftDateKey, writeSnapshotIfAbsent, getSnapshot, pruneSnapshots } from './forecastSnapshotStore';

const createMemoryLocalStorage = () => {
    const map = new Map();
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => map.set(k, String(v)),
        removeItem: (k) => map.delete(k)
    };
};

describe('forecastSnapshotStore', () => {
    let originalLocalStorage;

    beforeEach(() => {
        originalLocalStorage = globalThis.localStorage;
        globalThis.localStorage = createMemoryLocalStorage();
    });

    afterEach(() => {
        globalThis.localStorage = originalLocalStorage;
        vi.restoreAllMocks();
    });

    it('creates stable bucket by rounding', () => {
        expect(makeLocationBucket(37.56654, 126.97801)).toBe('37.57:126.98');
    });

    it('returns null for invalid coordinates', () => {
        expect(makeLocationBucket('abc', 126.97)).toBeNull();
        expect(makeLocationBucket(37.56, 'def')).toBeNull();
        expect(makeLocationBucket(undefined, 126.97)).toBeNull();
        expect(makeLocationBucket(37.56, null)).toBeNull();
        expect(makeLocationBucket(NaN, 126.97)).toBeNull();
        expect(makeLocationBucket(37.56, Infinity)).toBeNull();
    });

    it('returns null for coordinates out of range', () => {
        expect(makeLocationBucket(91, 126.97)).toBeNull();
        expect(makeLocationBucket(-91, 126.97)).toBeNull();
        expect(makeLocationBucket(37.56, 181)).toBeNull();
        expect(makeLocationBucket(37.56, -181)).toBeNull();
    });

    it('extracts date key from api time', () => {
        expect(getDateKeyFromApiTime('2026-02-13T15:00')).toBe('2026-02-13');
    });

    it('shifts date key across boundaries', () => {
        expect(shiftDateKey('2026-01-01', -1)).toBe('2025-12-31');
    });

    it('writes snapshot only once per day/bucket', () => {
        const bucket = '37.57:126.98';
        const key = '2026-02-13';
        writeSnapshotIfAbsent(bucket, key, '2026-02-13T01:00:00.000Z', [{ displayTime: '00:00', temp: 1, prob: 10, precip: 0 }]);
        writeSnapshotIfAbsent(bucket, key, '2026-02-13T02:00:00.000Z', [{ displayTime: '00:00', temp: 9, prob: 90, precip: 1 }]);
        const snap = getSnapshot(bucket, key);
        expect(snap.capturedAt).toBe('2026-02-13T01:00:00.000Z');
        expect(snap.points[0].temp).toBe(1);
    });

    it('prunes snapshots to max entries', () => {
        const bucket = 'b';
        for (let i = 0; i < 5; i++) {
            writeSnapshotIfAbsent(bucket, `2026-02-0${i + 1}`, `2026-02-0${i + 1}T00:00:00.000Z`, [{ displayTime: '00:00', temp: 1, prob: 10, precip: 0 }]);
        }
        pruneSnapshots(3);
        expect(getSnapshot(bucket, '2026-02-01')).toBeNull();
        expect(getSnapshot(bucket, '2026-02-05')).not.toBeNull();
    });

    it('persists optional source field on fallback snapshots', () => {
        const points = [{ displayTime: '00:00', temp: 25, prob: 10, precip: 0 }];
        writeSnapshotIfAbsent('37.57:126.98', '2026-08-08', '2026-08-09T09:00:00.000Z', points, 'previous_runs');
        const snap = getSnapshot('37.57:126.98', '2026-08-08');
        expect(snap.source).toBe('previous_runs');
        expect(snap.points).toHaveLength(1);
    });

    it('omits source field when not provided (legacy call shape)', () => {
        const points = [{ displayTime: '00:00', temp: 25, prob: 10, precip: 0 }];
        writeSnapshotIfAbsent('37.57:126.98', '2026-08-07', '2026-08-08T09:00:00.000Z', points);
        const snap = getSnapshot('37.57:126.98', '2026-08-07');
        expect('source' in snap).toBe(false);
    });

    it('writes snapshots at schema version 2', () => {
        writeSnapshotIfAbsent('37.57:126.98', '2026-08-24', '2026-08-25T09:00:00.000Z', [
            { displayTime: '00:00', temp: 25, prob: 10, precip: 0 }
        ]);
        const stored = JSON.parse(globalThis.localStorage.getItem('FORECAST_SNAPSHOTS_V1'));
        expect(stored.schemaVersion).toBe(2);
        expect(stored.items[0].schemaVersion).toBe(2);
    });

    it('ignores snapshots written under schema version 1', () => {
        // 절반값 precip을 담은 구버전 저장분을 직접 심는다
        globalThis.localStorage.setItem('FORECAST_SNAPSHOTS_V1', JSON.stringify({
            schemaVersion: 1,
            items: [{
                schemaVersion: 1,
                bucket: '37.57:126.98',
                dateKey: '2026-08-24',
                capturedAt: '2026-08-25T09:00:00.000Z',
                points: [{ displayTime: '00:00', temp: 25, prob: 10, precip: 4.4 }]
            }]
        }));
        expect(getSnapshot('37.57:126.98', '2026-08-24')).toBeNull();
    });
});
