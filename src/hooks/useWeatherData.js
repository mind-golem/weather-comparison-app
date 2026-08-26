import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchDailyForecast, fetchWeatherByCoords, isValidWeatherResponse } from '../services/weatherService';
import { getDateKeyFromApiTime, makeLocationBucket, pruneSnapshots, writeSnapshotIfAbsent } from '../services/forecastSnapshotStore';
import { Preferences } from '@capacitor/preferences';
import { buildWidgetSummary } from '../services/widgetSummary';

const CACHE_KEY = 'WEATHER_CACHE_V2';
const CACHE_SCHEMA_VERSION = 3;
const CACHE_TTL_MS = 3 * 60 * 60 * 1000;
const WIDGET_SUMMARY_KEY = 'widgetSummary';

/**
 * @typedef {Object} CacheEnvelope
 * @property {number} schemaVersion
 * @property {string} updatedAt
 * @property {'gps'|'manual'|'fallback'} source
 * @property {string} locationName
 * @property {{lat:number, lon:number}} location
 * @property {import('../services/weatherService').WeatherResponse} data
 */

const readCache = () => {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    try {
        const parsed = /** @type {CacheEnvelope} */ (JSON.parse(raw));
        if (
            parsed.schemaVersion !== CACHE_SCHEMA_VERSION ||
            !parsed.updatedAt ||
            !parsed.location ||
            !isValidWeatherResponse(parsed.data)
        ) {
            localStorage.removeItem(CACHE_KEY);
            return null;
        }
        return parsed;
    } catch (error) {
        console.error('Cache parse error:', error);
        localStorage.removeItem(CACHE_KEY);
        return null;
    }
};

const writeCache = (envelope) => {
    localStorage.setItem(CACHE_KEY, JSON.stringify(envelope));
};

// 위젯은 부가물이다. 저장에 실패해도 날씨 갱신 흐름을 막지 않는다.
const writeWidgetSummary = async (data, locationName) => {
    try {
        const summary = buildWidgetSummary(data, locationName);
        if (!summary) return;
        await Preferences.set({ key: WIDGET_SUMMARY_KEY, value: JSON.stringify(summary) });
    } catch (error) {
        console.warn('Widget summary write skipped:', error);
    }
};

/**
 * @returns {{
 *  weatherData: import('../services/weatherService').WeatherResponse | null,
 *  locationName: string,
 *  loading: boolean,
 *  fetchError: string | null,
 *  updatedAt: string | null,
 *  dataSource: 'gps'|'manual'|'fallback' | null,
 *  isStale: boolean,
 *  refreshByCoords: (args: {lat:number, lon:number, locationName:string, source:'gps'|'manual'|'fallback', forceLoading?: boolean}) => Promise<boolean>,
 *  hydrateFromCacheAndRevalidate: (resolver: () => Promise<{lat:number, lon:number, locationName:string, source:'gps'|'fallback'}>) => Promise<void>
 * }}
 */
export const useWeatherData = () => {
    const [weatherData, setWeatherData] = useState(null);
    const [locationName, setLocationName] = useState('위치를 찾는 중...');
    const [loading, setLoading] = useState(true);
    const [fetchError, setFetchError] = useState(null);
    const [updatedAt, setUpdatedAt] = useState(null);
    const [dataSource, setDataSource] = useState(null);
    const [nowTs, setNowTs] = useState(Date.now());
    const hasDataRef = useRef(false);

    const isStale = useMemo(() => {
        if (!updatedAt) return true;
        const ts = new Date(updatedAt).getTime();
        if (Number.isNaN(ts)) return true;
        return nowTs - ts > CACHE_TTL_MS;
    }, [nowTs, updatedAt]);

    const refreshByCoords = useCallback(async ({
        lat,
        lon,
        locationName: nextLocationName,
        source,
        forceLoading = false
    }) => {
        if (forceLoading || !hasDataRef.current) setLoading(true);
        setFetchError(null);

        try {
            // 주간 예보는 별도 경량 호출로 병렬 실행한다. 실패 시 null을 반환할 뿐
            // reject하지 않으므로 메인 날씨 갱신을 막지 않는다.
            const [fetched, daily] = await Promise.all([
                fetchWeatherByCoords(lat, lon),
                fetchDailyForecast(lat, lon)
            ]);
            if (!isValidWeatherResponse(fetched)) {
                throw new Error('Invalid API Data Structure');
            }
            const data = { ...fetched, dailyForecast: daily };

            const nowIso = new Date().toISOString();
            const envelope = {
                schemaVersion: CACHE_SCHEMA_VERSION,
                updatedAt: nowIso,
                source,
                locationName: nextLocationName,
                location: { lat, lon },
                data
            };

            try {
                const bucket = makeLocationBucket(lat, lon);
                const todayKey = getDateKeyFromApiTime(data.current.timeStr);
                if (todayKey) {
                    writeSnapshotIfAbsent(bucket, todayKey, nowIso, data.todayByHalfHour);
                    pruneSnapshots();
                }
            } catch (e) {
                console.warn('Snapshot write skipped:', e);
            }

            setWeatherData(data);
            setLocationName(nextLocationName);
            setUpdatedAt(nowIso);
            setDataSource(source);
            setLoading(false);
            hasDataRef.current = true;
            writeCache(envelope);
            writeWidgetSummary(data, nextLocationName);
            return true;
        } catch (error) {
            console.error('Weather Update Failed:', error);
            setFetchError('날씨 정보를 불러오지 못했어요.');
            if (!hasDataRef.current) setLoading(false);
            return false;
        }
    }, []);

    const hydrateFromCacheAndRevalidate = useCallback(async (resolver) => {
        const cached = readCache();
        if (cached) {
            setWeatherData(cached.data);
            setLocationName(cached.locationName);
            setUpdatedAt(cached.updatedAt);
            setDataSource(cached.source);
            setLoading(false);
            hasDataRef.current = true;
        }

        const next = await resolver();
        await refreshByCoords({
            lat: next.lat,
            lon: next.lon,
            locationName: next.locationName,
            source: next.source,
            forceLoading: !cached
        });
    }, [refreshByCoords]);

    useEffect(() => {
        const id = window.setInterval(() => {
            setNowTs(Date.now());
        }, 60000);
        return () => window.clearInterval(id);
    }, []);

    return {
        weatherData,
        locationName,
        loading,
        fetchError,
        updatedAt,
        dataSource,
        isStale,
        refreshByCoords,
        hydrateFromCacheAndRevalidate
    };
};
