const SNAPSHOT_KEY = 'FORECAST_SNAPSHOTS_V1';
const SNAPSHOT_SCHEMA_VERSION = 1;

/**
 * @typedef {Object} SnapshotPoint
 * @property {string} displayTime
 * @property {number} temp
 * @property {number} prob
 * @property {number} precip
 */

/**
 * @typedef {Object} ForecastSnapshot
 * @property {number} schemaVersion
 * @property {string} bucket
 * @property {string} dateKey
 * @property {string} capturedAt
 * @property {SnapshotPoint[]} points
 * @property {string} [source] 폴백 출처 (예: 'previous_runs'). 로컬 캡처 스냅샷에는 없음.
 */

const getStorage = () => {
    if (!globalThis?.localStorage) {
        throw new Error('localStorage is not available');
    }
    return globalThis.localStorage;
};

const safeParse = (raw) => {
    if (!raw) return null;
    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
};

const readAll = () => {
    const storage = getStorage();
    const parsed = safeParse(storage.getItem(SNAPSHOT_KEY));
    if (!parsed || typeof parsed !== 'object') return [];
    if (parsed.schemaVersion !== SNAPSHOT_SCHEMA_VERSION) return [];
    if (!Array.isArray(parsed.items)) return [];
    return parsed.items;
};

const writeAll = (items) => {
    const storage = getStorage();
    storage.setItem(SNAPSHOT_KEY, JSON.stringify({
        schemaVersion: SNAPSHOT_SCHEMA_VERSION,
        items
    }));
};

export const makeLocationBucket = (lat, lon) => {
    if (lat === null || lon === null) {
        return null;
    }

    const latNum = Number(lat);
    const lonNum = Number(lon);

    if (!Number.isFinite(latNum) || !Number.isFinite(lonNum)) {
        return null;
    }

    // Latitude must be between -90 and 90, Longitude between -180 and 180
    if (latNum < -90 || latNum > 90 || lonNum < -180 || lonNum > 180) {
        return null;
    }

    const latRounded = Math.round(latNum * 100) / 100;
    const lonRounded = Math.round(lonNum * 100) / 100;
    return `${latRounded.toFixed(2)}:${lonRounded.toFixed(2)}`;
};

export const getDateKeyFromApiTime = (timeStr) => {
    if (!timeStr || typeof timeStr !== 'string') return null;
    // "YYYY-MM-DDThh:mm" -> "YYYY-MM-DD"
    if (timeStr.length < 10) return null;
    return timeStr.slice(0, 10);
};

export const shiftDateKey = (dateKey, deltaDays) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey || '');
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const baseUtc = Date.UTC(year, month - 1, day);
    const shifted = new Date(baseUtc + deltaDays * 24 * 60 * 60 * 1000);
    const y = shifted.getUTCFullYear();
    const m = (shifted.getUTCMonth() + 1).toString().padStart(2, '0');
    const d = shifted.getUTCDate().toString().padStart(2, '0');
    return `${y}-${m}-${d}`;
};

export const getSnapshot = (bucket, dateKey) => {
    if (!bucket || !dateKey) return null;
    const items = readAll();
    const hit = items.find((it) => it?.bucket === bucket && it?.dateKey === dateKey);
    if (!hit) return null;
    if (hit.schemaVersion !== SNAPSHOT_SCHEMA_VERSION) return null;
    if (!Array.isArray(hit.points)) return null;
    return /** @type {ForecastSnapshot} */ (hit);
};

export const writeSnapshotIfAbsent = (bucket, dateKey, capturedAt, points, source) => {
    if (!bucket || !dateKey || !capturedAt || !Array.isArray(points)) return;
    const items = readAll();
    const exists = items.some((it) => it?.bucket === bucket && it?.dateKey === dateKey);
    if (exists) return;

    /** @type {SnapshotPoint[]} */
    const mapped = points.map((p) => ({
        displayTime: p.displayTime,
        temp: p.temp,
        prob: p.prob,
        precip: p.precip ?? 0
    }));

    items.push({
        schemaVersion: SNAPSHOT_SCHEMA_VERSION,
        bucket,
        dateKey,
        capturedAt,
        points: mapped,
        ...(source ? { source } : {})
    });
    writeAll(items);
};

export const pruneSnapshots = (maxEntries = 60) => {
    const items = readAll();
    if (items.length <= maxEntries) return;
    const sorted = [...items].sort((a, b) => {
        const ta = new Date(a?.capturedAt || 0).getTime();
        const tb = new Date(b?.capturedAt || 0).getTime();
        return tb - ta;
    });
    writeAll(sorted.slice(0, maxEntries));
};

