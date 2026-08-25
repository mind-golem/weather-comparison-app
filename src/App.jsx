import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, MapPin, RefreshCcw, ThermometerSnowflake } from 'lucide-react';
import './App.css';
import CurrentWeather from './components/CurrentWeather';
import ForecastVerification from './components/ForecastVerification';
import HalfHourStrip from './components/HalfHourStrip';
import LocationModal from './components/LocationModal';
import SmartTimeline from './components/SmartTimeline';
import WeatherGraph from './components/WeatherGraph';
import WeeklyForecast from './components/WeeklyForecast';
import { useForecastVerification } from './hooks/useForecastVerification';
import { useLocation } from './hooks/useLocation';
import { useWeatherData } from './hooks/useWeatherData';
import { buildComparisonSeries } from './services/weeklyDetail';

function App() {
    const [showLocationModal, setShowLocationModal] = useState(false);
    const [showGraph, setShowGraph] = useState(false);
    const [activeTab, setActiveTab] = useState('today');

    const { resolveCurrentLocation } = useLocation();
    const {
        weatherData,
        locationName,
        loading,
        fetchError,
        refreshByCoords,
        hydrateFromCacheAndRevalidate
    } = useWeatherData();

    const currentHourIndex = weatherData?.currentLocHour !== undefined ? weatherData.currentLocHour * 2 : 0;

    useEffect(() => {
        hydrateFromCacheAndRevalidate(resolveCurrentLocation);
    }, [hydrateFromCacheAndRevalidate, resolveCurrentLocation]);

    const requestLocation = async () => {
        setShowLocationModal(false);
        const resolved = await resolveCurrentLocation();
        await refreshByCoords({
            lat: resolved.lat,
            lon: resolved.lon,
            locationName: resolved.locationName,
            source: resolved.source,
            forceLoading: !weatherData
        });
    };

    const handleCitySelect = async (city) => {
        setShowLocationModal(false);
        setShowGraph(false);
        await refreshByCoords({
            lat: city.lat,
            lon: city.lon,
            locationName: city.name,
            source: 'manual',
            forceLoading: true
        });
    };

    const briefingMessage = useMemo(() => {
        if (!weatherData) return '데이터를 비교하고 있어요...';
        const todayHour = weatherData?.todayByHalfHour?.[currentHourIndex];
        const yestHour = weatherData?.yesterdayByHalfHour?.[currentHourIndex];
        if (!todayHour || !yestHour) return '데이터를 비교하고 있어요...';

        const diff = todayHour.temp - yestHour.temp;
        const diffVal = Math.abs(diff).toFixed(1);
        return `오늘은 어제 같은 시간보다 기온이 ${diffVal}° ${diff > 0 ? '높아요.' : '낮아요.'}`;
    }, [currentHourIndex, weatherData]);

    const verificationSnapshot = useForecastVerification(weatherData);

    // 오늘 탭 그래프는 days를 쓰지 않지만(index 0 분기는 반나절 배열만 본다)
    // 함수가 days[index]의 존재를 확인하므로 빈 객체 하나로 충분하다.
    const todayVsYesterday = buildComparisonSeries({
        days: weatherData?.dailyForecast ?? [{}],
        index: 0,
        todayByHalfHour: weatherData?.todayByHalfHour,
        yesterdayByHalfHour: weatherData?.yesterdayByHalfHour
    });

    return (
        <div className="app-container">
            <header className="main-header">
                <button
                    className="logo-section logo-button"
                    onClick={() => setShowLocationModal(true)}
                    aria-label="지역 선택 열기"
                >
                    <div className="icon-box">
                        <MapPin size={20} color="white" />
                    </div>
                    <div className="title-wrap">
                        <h1>오늘어때</h1>
                        <span className="location-text">{locationName} ▼</span>
                    </div>
                </button>

                <button onClick={requestLocation} className="refresh-btn" aria-label="현재 위치로 새로고침">
                    <RefreshCcw size={20} color="white" />
                </button>
            </header>

            <main className="content">
                {!loading && weatherData && weatherData.current ? (
                    <div className="fade-in weather-content-wrapper">
                        <div className="fixed-top-area">
                            <CurrentWeather locationName={locationName} data={weatherData.current} />

                            <section
                                className="glass-panel briefing-card clickable"
                                onClick={() => setShowGraph((prev) => !prev)}
                                role="button"
                                tabIndex={0}
                                aria-expanded={showGraph}
                                aria-controls="weather-graph-content"
                                onKeyDown={(event) => {
                                    if (event.key === 'Enter' || event.key === ' ') {
                                        event.preventDefault();
                                        setShowGraph((prev) => !prev);
                                    }
                                }}
                            >
                                <div className="brief-row">
                                    <div className="brief-icon">
                                        <ThermometerSnowflake size={24} color="#4facfe" />
                                    </div>
                                    <div className="brief-text">
                                        <h3>오늘의 날씨 톡!</h3>
                                        <div className="brief-content">
                                            <p>
                                                {briefingMessage}
                                                <br />
                                                {weatherData?.todayByHalfHour?.[currentHourIndex]?.prob > 50
                                                    ? '비가 올 확률이 높아요, 우산 챙기세요! ☔'
                                                    : '맑은 하늘을 즐겨보세요! ☀️'}
                                            </p>
                                            <div className="expand-icon">
                                                {showGraph ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {showGraph && (
                                    <div id="weather-graph-content">
                                        <WeatherGraph
                                            title="24시간 기온 비교"
                                            series={todayVsYesterday?.series}
                                            timeLabels={todayVsYesterday?.timeLabels}
                                            markerIndex={currentHourIndex}
                                        />
                                    </div>
                                )}
                            </section>
                        </div>

                        <div className="scrollable-list">
                            <div className="timeline-tabs" role="tablist" aria-label="예보 기간 선택">
                                <button
                                    type="button"
                                    role="tab"
                                    id="tab-today"
                                    aria-selected={activeTab === 'today'}
                                    aria-controls="tabpanel-today"
                                    className="tab-btn"
                                    onClick={() => setActiveTab('today')}
                                >
                                    오늘
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    id="tab-weekly"
                                    aria-selected={activeTab === 'weekly'}
                                    aria-controls="tabpanel-weekly"
                                    className="tab-btn"
                                    onClick={() => setActiveTab('weekly')}
                                >
                                    주간
                                </button>
                            </div>
                            {activeTab === 'today' ? (
                                <div role="tabpanel" id="tabpanel-today" aria-labelledby="tab-today">
                                    <SmartTimeline
                                        today={weatherData?.todayByHalfHour}
                                        currentHourIndex={currentHourIndex}
                                        tomorrow={weatherData?.dailyForecast?.[1]}
                                    />
                                    <HalfHourStrip
                                        points={weatherData?.todayByHalfHour}
                                        currentIndex={currentHourIndex}
                                    />
                                    <ForecastVerification
                                        snapshot={verificationSnapshot}
                                        actualYesterday={weatherData?.yesterdayByHalfHour}
                                    />
                                </div>
                            ) : (
                                <div role="tabpanel" id="tabpanel-weekly" aria-labelledby="tab-weekly">
                                    <WeeklyForecast
                                        days={weatherData?.dailyForecast}
                                        todayByHalfHour={weatherData?.todayByHalfHour}
                                        yesterdayByHalfHour={weatherData?.yesterdayByHalfHour}
                                    />
                                </div>
                            )}
                        </div>
                    </div>
                ) : !loading && !weatherData ? (
                    <div className="loading-container" role="alert" aria-live="assertive">
                        <div className="sad-face" aria-hidden="true">😢</div>
                        <p>{fetchError || '날씨 정보를 불러오지 못했어요.'}</p>
                        <button onClick={requestLocation} className="refresh-btn retry-btn">
                            다시 시도하기
                        </button>
                    </div>
                ) : (
                    <div className="loading-container" role="status" aria-live="polite">
                        <div className="spinner" aria-hidden="true" />
                        <p>기분 좋은 날씨 정보를 가져오고 있어요...</p>
                    </div>
                )}
            </main>

            <footer className="footer">
                <p>© 2026 오늘어때 • 실시간 기상 데이터 제공</p>
            </footer>

            <LocationModal
                isOpen={showLocationModal}
                onClose={() => setShowLocationModal(false)}
                onSelectCurrentLocation={requestLocation}
                onSelectCity={handleCitySelect}
            />
        </div>
    );
}

export default App;
