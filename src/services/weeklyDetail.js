// 주간 상세 화면이 쓰는 계산들. 순수 함수라 vitest로 직접 검증된다.

/** 6시간 구간 라벨. 00-06, 06-12, 12-18, 18-24 순서에 대응한다. */
export const BUCKET_LABELS = ['새벽', '오전', '오후', '밤'];

const HOURS_PER_BUCKET = 6;

/**
 * 하루치 시간별 강수확률을 6시간 네 구간으로 묶는다.
 * 각 구간은 최댓값을 쓴다 — "그 시간대에 비를 만날 가능성"을 묻는 값이므로
 * 한 시간이라도 높으면 높게 잡아야 한다.
 * @param {Array<number|null>} hourlyProbs 길이 24 이상
 * @returns {Array<{label: string, prob: number}> | null}
 */
export const buildPrecipBuckets = (hourlyProbs) => {
    if (!Array.isArray(hourlyProbs) || hourlyProbs.length < 24) return null;

    return BUCKET_LABELS.map((label, bucket) => {
        let max = 0;
        for (let h = bucket * HOURS_PER_BUCKET; h < (bucket + 1) * HOURS_PER_BUCKET; h++) {
            const value = Number(hourlyProbs[h] ?? 0);
            if (Number.isFinite(value) && value > max) max = value;
        }
        return { label, prob: Math.round(max) };
    });
};
