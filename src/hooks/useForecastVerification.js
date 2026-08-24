import { useEffect, useMemo, useState } from 'react';
import { getDateKeyFromApiTime, getSnapshot, makeLocationBucket, shiftDateKey, writeSnapshotIfAbsent } from '../services/forecastSnapshotStore';
import { fetchYesterdayForecast } from '../services/previousForecastService';

/**
 * 어제 예보 스냅샷을 반환한다.
 * 1) 로컬 스냅샷이 있으면 그대로 (30분 해상도)
 * 2) 없으면 Previous Runs API 폴백 → 스냅샷 저장소에 source와 함께 저장 (1시간 해상도)
 * 실패 시 null (검증 카드는 스냅샷 없음 상태로 동작).
 */
export const useForecastVerification = (weatherData) => {
    const [fallbackSnapshot, setFallbackSnapshot] = useState(null);

    // 원시값으로 유지한다 — weatherData 객체 identity가 갱신마다 바뀌어도
    // 좌표와 날짜가 같으면 아래 훅들이 재실행되지 않는다 (폴백 중복 호출 방지).
    const lat = weatherData?.location?.lat ?? null;
    const lon = weatherData?.location?.lon ?? null;
    const bucket = makeLocationBucket(lat, lon);
    const todayKey = getDateKeyFromApiTime(weatherData?.current?.timeStr);
    const yesterdayKey = todayKey ? shiftDateKey(todayKey, -1) : null;

    const localSnapshot = useMemo(
        () => (bucket && yesterdayKey ? getSnapshot(bucket, yesterdayKey) : null),
        [bucket, yesterdayKey]
    );

    useEffect(() => {
        if (!bucket || !yesterdayKey || localSnapshot) return;
        let cancelled = false;
        (async () => {
            const result = await fetchYesterdayForecast(lat, lon);
            if (cancelled || !result) return;
            // KST 고정이므로 보통 일치하지만, 날짜가 어긋나면 잘못된 검증 대신 표시 안 함
            if (result.dateKey !== yesterdayKey) return;
            writeSnapshotIfAbsent(bucket, yesterdayKey, new Date().toISOString(), result.points, 'previous_runs');
            setFallbackSnapshot(getSnapshot(bucket, yesterdayKey));
        })();
        return () => {
            cancelled = true;
        };
    }, [bucket, yesterdayKey, lat, lon, localSnapshot]);

    return localSnapshot ?? fallbackSnapshot;
};
