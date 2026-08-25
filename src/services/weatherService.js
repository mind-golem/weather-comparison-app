// 30분 단위 상세 날씨 서비스 (Hardened)

import { buildPrecipBuckets } from './weeklyDetail';

// 24절기 데이터는 동일하게 유지
const SOLAR_TERMS = [
    { name: '소한', date: '01-05', meaning: '가장 추운 때예요. ❄️' },
    { name: '대한', date: '01-20', meaning: '겨울 추위의 끝자락이에요. ⛄' },
    { name: '입춘', date: '02-04', meaning: '봄의 시작을 알려요! 🌱' },
    { name: '우수', date: '02-19', meaning: '눈이 녹아 비가 되는 시기예요. ☔' },
    { name: '경칩', date: '03-05', meaning: '개구리가 잠에서 깨어나요. 🐸' },
    { name: '춘분', date: '03-20', meaning: '낮과 밤의 길이가 같아져요. 🌓' },
    { name: '청명', date: '04-05', meaning: '하늘이 맑아지는 시기예요. ☀️' },
    { name: '곡우', date: '04-20', meaning: '농사비가 내리는 시기예요. 🌾' },
    { name: '입하', date: '05-05', meaning: '여름의 시작을 알려요! ☀️' },
    { name: '소만', date: '05-21', meaning: '만물이 자라 가득 차요. 🌱' },
    { name: '망종', date: '06-05', meaning: '씨를 뿌리기 좋은 시기예요. 🌾' },
    { name: '하지', date: '06-21', meaning: '낮이 가장 긴 날이에요. ☀️' },
    { name: '소서', date: '07-07', meaning: '본격적인 더위가 시작돼요. 🥵' },
    { name: '대서', date: '07-22', meaning: '가장 더운 시기예요. 🔥' },
    { name: '입추', date: '08-07', meaning: '가을의 시작을 알려요! 🍂' },
    { name: '처서', date: '08-23', meaning: '일교차가 커지기 시작해요. 🌤️' },
    { name: '백로', date: '09-07', meaning: '이슬이 맺히기 시작해요. 💧' },
    { name: '추분', date: '09-22', meaning: '밤의 길이가 길어지기 시작해요. 🌙' },
    { name: '한로', date: '10-08', meaning: '찬 이슬이 맺히는 시기예요. ❄️' },
    { name: '상강', date: '10-23', meaning: '서리가 내리기 시작해요. 🌨️' },
    { name: '입동', date: '11-07', meaning: '겨울의 시작을 알려요! ❄️' },
    { name: '소설', date: '11-22', meaning: '첫눈이 내리는 시기예요. 🌨️' },
    { name: '대설', date: '12-07', meaning: '눈이 가장 많이 내려요. ❄️' },
    { name: '동지', date: '12-21', meaning: '밤이 가장 긴 날이에요. 🌙' }
];

export const formatRelativeDate = (diff, isFuture) => {
    if (diff === 0) return '오늘';
    if (diff === 1) return isFuture ? '내일' : '어제';
    return isFuture ? `${diff}일 후` : `${diff}일 전`;
};

export const getSolarTermInfo = (date = new Date()) => {
    const currentYear = date.getFullYear();
    const todayOnly = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const todayStr = `${(date.getMonth() + 1).toString().padStart(2, '0')}-${date.getDate().toString().padStart(2, '0')}`;

    const sortedTerms = SOLAR_TERMS.map(term => {
        const [month, day] = term.date.split('-').map(Number);
        let termDate = new Date(currentYear, month - 1, day);
        return { ...term, dateObj: termDate };
    }).sort((a, b) => a.dateObj - b.dateObj);

    const todayTerm = sortedTerms.find(t => t.date === todayStr);

    let prev = null;
    let next = null;

    for (let i = 0; i < sortedTerms.length; i++) {
        if (sortedTerms[i].dateObj > todayOnly) {
            next = sortedTerms[i];

            // 만약 오늘이 절기(todayTerm != null)라면, 
            // '이전 절기'는 sortedTerms에서 '오늘'의 인덱스보다 하나 앞선 녀석이어야 합니다.
            // todayTerm이 없다면, next의 바로 앞 녀석이 '가장 최근에 지난 절기'입니다.
            if (todayTerm) {
                // 오늘이 절기(예: 입춘)면, prev는 입춘의 바로 전 절기(대한)여야 함.
                // i는 next(우수)의 인덱스이므로, 입춘은 i-1임. 따라서 prev는 i-2가 되어야 함.
                // 인덱스가 음수가 될 경우 배열 끝으로 순환 처리
                const prevIndex = i - 2;
                prev = sortedTerms[prevIndex] || sortedTerms[sortedTerms.length + prevIndex];
            } else {
                prev = sortedTerms[i - 1] || sortedTerms[sortedTerms.length - 1];
            }
            break;
        }
    }

    if (!next) {
        next = { ...sortedTerms[0], dateObj: new Date(currentYear + 1, 0, 5) };
        if (todayTerm) {
            // 오늘이 절기라면 prev는 마지막에서 두번째
            prev = sortedTerms[sortedTerms.length - 2];
        } else {
            prev = sortedTerms[sortedTerms.length - 1];
        }
    }

    const getDiffDays = (d1, d2) => {
        const t1 = new Date(d1.getFullYear(), d1.getMonth(), d1.getDate()).getTime();
        const t2 = new Date(d2.getFullYear(), d2.getMonth(), d2.getDate()).getTime();
        return Math.floor(Math.abs(t1 - t2) / (1000 * 60 * 60 * 24));
    };

    const prevDiff = getDiffDays(todayOnly, prev.dateObj);
    const nextDiff = getDiffDays(next.dateObj, todayOnly);

    return {
        today: todayTerm ? { ...todayTerm } : null,
        prev: { ...prev, relativeText: formatRelativeDate(prevDiff, false) },
        next: { ...next, relativeText: formatRelativeDate(nextDiff, true) }
    };
};

/**
 * @typedef {Object} WeatherPoint
 * @property {number} fullTime
 * @property {string} displayTime
 * @property {number} temp
 * @property {number} feelsLike
 * @property {number} prob
 * @property {number} precip
 * @property {number} wind
 * @property {string} icon
 * @property {string} condition
 */

/**
 * @typedef {Object} WeatherResponse
 * @property {{ temp:number, condition:string, humidity:number, windSpeed:number, feelsLike:number, description:string, icon:string, timeStr:string }} current
 * @property {number} currentLocHour
 * @property {WeatherPoint[]} todayByHalfHour
 * @property {WeatherPoint[]} yesterdayByHalfHour
 * @property {{ lat:number, lon:number }} location
 */

/**
 * Validate the core shape needed by UI components.
 * @param {unknown} data
 * @returns {boolean}
 */
export const isValidWeatherResponse = (data) => {
    if (!data || typeof data !== 'object') return false;
    const candidate = /** @type {WeatherResponse} */ (data);
    return Boolean(
        candidate.current &&
        Array.isArray(candidate.todayByHalfHour) &&
        Array.isArray(candidate.yesterdayByHalfHour) &&
        typeof candidate.currentLocHour === 'number'
    );
};

export const fetchWithTimeout = async (resource, options = {}) => {
    const { timeout = 8000 } = options;
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeout);
    const response = await fetch(resource, {
        ...options,
        signal: controller.signal
    });
    clearTimeout(id);
    return response;
};

export const fetchWeatherByCoords = async (lat, lon) => {
    // [Timezone Fix] KST 강제 설정 (Asia/Seoul)
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,wind_speed_10m&minutely_15=temperature_2m,apparent_temperature,precipitation,wind_speed_10m,weather_code&timezone=Asia%2FSeoul&past_days=1&forecast_days=2`;

    try {
        const response = await fetchWithTimeout(url);
        if (!response.ok) {
            throw new Error(`Weather API Error: ${response.status}`);
        }
        const data = await response.json();
        const currentInfo = getWeatherDescription(data.current.weather_code);

        // 30분 단위 데이터 처리 전담 함수
        const processWeatherData = (minutelyData, startIdx, count) => {
            const result = [];
            for (let i = startIdx; i < startIdx + count; i += 2) {
                const date = new Date(minutelyData.time[i]);
                const hourlyIdx = Math.floor(i / 4);
                const prob = data.hourly.precipitation_probability[hourlyIdx] || 0;

                result.push({
                    fullTime: date.getTime(),
                    displayTime: `${date.getHours().toString().padStart(2, '0')}:${date.getMinutes().toString().padStart(2, '0')}`,
                    temp: Math.round(minutelyData.temperature_2m[i]),
                    feelsLike: Math.round(minutelyData.apparent_temperature[i]),
                    prob: prob,
                    precip: (minutelyData.precipitation[i] ?? 0) + (minutelyData.precipitation[i + 1] ?? 0),
                    wind: Math.round(minutelyData.wind_speed_10m[i]),
                    icon: getWeatherDescription(minutelyData.weather_code[i]).icon,
                    condition: getWeatherDescription(minutelyData.weather_code[i]).description
                });
            }
            return result;
        };

        const yesterday30m = processWeatherData(data.minutely_15, 0, 96);
        // [Bug Fix] 오늘 데이터도 24시간(96포인트)만 가져오도록 수정 (기존 192는 내일까지 포함됨)
        const today30m = processWeatherData(data.minutely_15, 96, 96);

        // 현재 위치의 시간(시)을 API 응답 문자열에서 직접 추출 (기기 타임존 의존성 제거)
        // 형식: "YYYY-MM-DDThh:mm" -> "hh" 추출
        const currentLocHour = parseInt(data.current.time.split('T')[1].split(':')[0], 10);

        return {
            current: {
                temp: Math.round(data.current.temperature_2m),
                condition: currentInfo.description,
                humidity: data.current.relative_humidity_2m,
                windSpeed: Math.round(data.current.wind_speed_10m),
                feelsLike: Math.round(data.current.apparent_temperature),
                description: currentInfo.description,
                icon: currentInfo.icon,
                timeStr: data.current.time // 디버깅/표시용 원본 시간
            },
            currentLocHour, // App.jsx에서 인덱스 계산용으로 사용
            todayByHalfHour: today30m,
            yesterdayByHalfHour: yesterday30m,
            location: { lat, lon }
        };
    } catch (error) {
        console.error("Weather Fetch Error:", error);
        throw error;
    }
};

const getWeatherDescription = (code) => {
    const codes = {
        0: { description: '말끔한 하늘', icon: 'Sun' },
        1: { description: '대체로 맑음', icon: 'Sun' },
        2: { description: '구름 조금', icon: 'CloudSun' },
        3: { description: '흐림', icon: 'Cloud' },
        45: { description: '안개', icon: 'Cloud' },
        48: { description: '안개', icon: 'Cloud' },
        51: { description: '약한 가랑비', icon: 'CloudRain' },
        61: { description: '비', icon: 'Rain' },
        80: { description: '소나기', icon: 'Rain' },
        95: { description: '천둥번개', icon: 'CloudRain' },
        71: { description: '약한 눈', icon: 'Snow' },
        73: { description: '눈', icon: 'Snow' },
        75: { description: '강한 눈', icon: 'Snow' },
        77: { description: '싸락눈', icon: 'Snow' },
        85: { description: '소나기눈', icon: 'Snow' },
        86: { description: '강한 소나기눈', icon: 'Snow' },
    };
    return codes[code] || { description: '구름 많음', icon: 'Cloud' };
};

const DAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

/**
 * 앞으로 7일(오늘 포함) 일별 예보. 실패 시 null — 호출측은 메인 날씨와 독립적으로 처리한다.
 * @param {number} lat
 * @param {number} lon
 * @returns {Promise<Array<{dateKey:string, dayLabel:string, icon:string, condition:string, tempMax:number, tempMin:number, prob:number, hourlyTemps: number[]|null, precipBuckets: Array<{label:string, prob:number}>|null}> | null>}
 */
export const fetchDailyForecast = async (lat, lon) => {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&hourly=temperature_2m,precipitation_probability&timezone=Asia%2FSeoul&forecast_days=7`;

    try {
        const response = await fetchWithTimeout(url);
        if (!response.ok) return null;
        const data = await response.json();

        const daily = data?.daily;
        if (!daily || !Array.isArray(daily.time) || daily.time.length === 0) return null;
        const { weather_code, temperature_2m_max, temperature_2m_min, precipitation_probability_max } = daily;
        const sameLength = (arr) => Array.isArray(arr) && arr.length === daily.time.length;
        if (![weather_code, temperature_2m_max, temperature_2m_min].every(sameLength)) return null;

        // 시간별 블록은 선택 사항이다. 없거나 짧으면 daily 부분만 정상 반환한다.
        const hourly = data?.hourly;
        const expectedHours = daily.time.length * 24;
        const hasHourly =
            Boolean(hourly) &&
            Array.isArray(hourly.temperature_2m) &&
            hourly.temperature_2m.length >= expectedHours &&
            Array.isArray(hourly.precipitation_probability) &&
            hourly.precipitation_probability.length >= expectedHours;

        return daily.time.map((dateKey, i) => {
            const info = getWeatherDescription(weather_code[i]);
            const dayIdx = new Date(`${dateKey}T00:00:00`).getDay();
            const start = i * 24;
            return {
                dateKey,
                dayLabel: i === 0 ? '오늘' : DAY_LABELS[dayIdx],
                icon: info.icon,
                condition: info.description,
                tempMax: Math.round(temperature_2m_max[i]),
                tempMin: Math.round(temperature_2m_min[i]),
                prob: Number(precipitation_probability_max?.[i] ?? 0),
                hourlyTemps: hasHourly
                    ? hourly.temperature_2m.slice(start, start + 24).map((t) => {
                          const value = Number(t);
                          return t == null || !Number.isFinite(value) ? null : Math.round(value * 10) / 10;
                      })
                    : null,
                precipBuckets: hasHourly
                    ? buildPrecipBuckets(hourly.precipitation_probability.slice(start, start + 24))
                    : null
            };
        });
    } catch (error) {
        console.warn('Daily forecast fetch failed:', error);
        return null;
    }
};
