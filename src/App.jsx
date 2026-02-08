import React, { useState, useEffect, useRef } from 'react';
import './App.css';
import CurrentWeather from './components/CurrentWeather';
import SmartTimeline from './components/SmartTimeline';
import ForecastVerification from './components/ForecastVerification';
import { fetchWeatherByCoords } from './services/weatherService';
import WeatherGraph from './components/WeatherGraph';
import { MapPin, RefreshCcw, ThermometerSnowflake, X, ChevronDown, ChevronUp } from 'lucide-react';
import { Geolocation } from '@capacitor/geolocation';

const CACHE_KEY = 'weather_data_cache';
const LOCATION_KEY = 'location_name_cache';

const LOCATIONS = [
  { name: '서울', lat: 37.5665, lon: 126.9780 },
  { name: '부산', lat: 35.1796, lon: 129.0756 },
  { name: '인천', lat: 37.4563, lon: 126.7052 },
  { name: '대구', lat: 35.8714, lon: 128.6014 },
  { name: '대전', lat: 36.3504, lon: 127.3845 },
  { name: '광주', lat: 35.1595, lon: 126.8526 },
  { name: '제주', lat: 33.4996, lon: 126.5312 },
];

function App() {
  const [weatherData, setWeatherData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [locationName, setLocationName] = useState('위치를 찾는 중...');
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [showGraph, setShowGraph] = useState(false);

  // 클로저 내에서 최신 데이터 유무를 확인하기 위한 Ref
  const hasDataRef = useRef(false);

  // SWR: 데이터 가져오기 (캐시가 있으면 loading=false 상태로 백그라운드 업데이트)
  const getWeatherData = async (lat, lon, nameOverride) => {
    // 이미 데이터가 있다면(캐시 등) 로딩 표시를 하지 않음 (Ref 사용으로 클로저 문제 해결)
    if (!hasDataRef.current) setLoading(true);

    try {
      // console.log(`fetching weather for ${lat}, ${lon}`);
      const data = await fetchWeatherByCoords(lat, lon);

      // [긴급 수정] API 데이터 무결성 검사
      if (!data || !data.current || !Array.isArray(data.todayByHalfHour) || !Array.isArray(data.yesterdayByHalfHour)) {
        throw new Error("Invalid API Data Structure");
      }

      setWeatherData(data);
      hasDataRef.current = true; // 데이터 수신 표시
      setLoading(false);

      const newLocationName = nameOverride || `내 주변 (${lat.toFixed(2)}, ${lon.toFixed(2)})`;
      setLocationName(newLocationName);

      // 캐시 저장
      localStorage.setItem(CACHE_KEY, JSON.stringify(data));
      localStorage.setItem(LOCATION_KEY, newLocationName);
      // console.log("🔄 백그라운드 업데이트 완료");
    } catch (err) {
      console.error("Weather Update Failed:", err);

      // 에러 발생 시: 기존 데이터(캐시/Ref)가 있다면 유지, 없다면 에러 처리
      if (hasDataRef.current) {
        // console.log("데이터 갱신 실패, 캐시 데이터 유지");
        setLoading(false);
      } else {
        // 캐시도 없고 호출도 실패한 경우 -> 서울 기준 폴백 시도
        if (nameOverride !== '서울 (위치 정보 없음)' && nameOverride !== '서울') {
          // console.log("데이터 갱신 실패, 서울 기준으로 폴백 시도");
          getWeatherData(37.5665, 126.9780, '서울 (위치 정보 없음)');
        } else {
          setLoading(false);
          setLocationName('날씨 정보를 불러오지 못했어요 😢 (오프라인)');
        }
      }
    }
  };

  const requestLocation = async () => {
    setShowLocationModal(false);
    if (!hasDataRef.current) setLoading(true);

    try {
      // 1. 권한 상태 확인
      const permissionStatus = await Geolocation.checkPermissions();
      // console.log('Permission status:', permissionStatus);

      // 2. 권한이 없거나 prompt 상태라면 권한 요청
      if (permissionStatus.location === 'prompt' || permissionStatus.location === 'prompt-with-rationale') {
        const requested = await Geolocation.requestPermissions();
        if (requested.location !== 'granted') {
          throw new Error('User denied location permission');
        }
      } else if (permissionStatus.location === 'denied') {
        // 이미 거부된 경우 - 설정 등으로 유도하거나 폴백 사용
        throw new Error('Location permission denied previously');
      }

      // 3. 현재 위치 가져오기 (정확도 높게, 타임아웃 10초)
      const position = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 10000
      });

      // console.log('Got position:', position);
      getWeatherData(position.coords.latitude, position.coords.longitude);

    } catch (e) {
      console.error("Geolocation Error:", e);
      // 권한 거부나 에러 시 서울로 폴백
      getWeatherData(37.5665, 126.9780, '서울 (위치 정보 없음)');
    }
  };

  const handleCitySelect = (city) => {
    setShowLocationModal(false);
    // 도시 변경 시: 명확한 UX를 위해 로딩 표시 및 Ref 초기화
    hasDataRef.current = false;
    setWeatherData(null);
    getWeatherData(city.lat, city.lon, city.name);
  };

  useEffect(() => {
    // 앱 실행 시 캐시 로드
    const cachedData = localStorage.getItem(CACHE_KEY);
    const cachedLocation = localStorage.getItem(LOCATION_KEY);

    if (cachedData && cachedLocation) {
      try {
        const parsedData = JSON.parse(cachedData);
        // 캐시 데이터 구조 유효성 검사 (필수 필드 확인)
        if (parsedData && parsedData.current && Array.isArray(parsedData.todayByHalfHour) && Array.isArray(parsedData.yesterdayByHalfHour)) {
          setWeatherData(parsedData);
          hasDataRef.current = true; // 캐시 로드 성공 표시
          setLocationName(cachedLocation);
          setLoading(false);
          // console.log("🚀 캐시 데이터 로드 완료");
        } else {
          // console.log("⚠️ 캐시 데이터 형식이 구버전이거나 손상되어 무시합니다.");
          localStorage.removeItem(CACHE_KEY);
        }
      } catch (e) {
        console.error("캐시 파싱 오류:", e);
        localStorage.removeItem(CACHE_KEY);
      }
    }

    // 백그라운드에서 최신 데이터 요청
    requestLocation();
  }, []);

  const getBriefingMessage = () => {
    if (!weatherData) return null;

    // weatherData.currentLocHour: API가 주는 현재 위치의 시간 (0~23)
    // todayByHalfHour: 30분 간격 데이터 (00:00, 00:30, 01:00 ... )
    // hour * 2 => XX:00 정각 인덱스
    const hourIdx = weatherData?.currentLocHour !== undefined ? weatherData.currentLocHour * 2 : 0;

    // 데이터 범위 보호 (Optional Chaining으로 안전하게 접근)
    const todayHour = weatherData?.todayByHalfHour?.[hourIdx];
    const yestHour = weatherData?.yesterdayByHalfHour?.[hourIdx];

    if (!todayHour || !yestHour) {
      return <>데이터를 비교하고 있어요...</>;
    }

    const diff = todayHour.temp - yestHour.temp;
    const diffVal = Math.abs(diff).toFixed(1);

    return (
      <div className="brief-content">
        <p>
          오늘은 어제 같은 시간보다 기온이 <strong>{diffVal}° {diff > 0 ? '높아요.' : '낮아요.'}</strong><br />
          {todayHour.prob > 50 ? '비가 올 확률이 높아요, 우산 챙기세요! ☔' : '맑은 하늘을 즐겨보세요! ☀️'}
        </p>
        <div className="expand-icon">
          {showGraph ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
        </div>
      </div>
    );
  };

  return (
    <div className="app-container">
      <header className="main-header">
        <div className="logo-section" onClick={() => setShowLocationModal(true)} style={{ cursor: 'pointer' }}>
          <div className="icon-box">
            <MapPin size={20} color="white" />
          </div>
          <div>
            <h1>오늘어때</h1>
            <span className="location-text">{locationName} ▼</span>
          </div>
        </div>

        <button onClick={requestLocation} className="refresh-btn">
          <RefreshCcw size={20} color="white" />
        </button>
      </header>

      <main className="content">
        {!loading && weatherData && weatherData.current ? (
          <div className="fade-in weather-content-wrapper">
            {/* 고정 영역: 현재 날씨 + 브리핑 */}
            <div className="fixed-top-area">
              <CurrentWeather locationName={locationName} data={weatherData.current} />

              <div
                className="glass-panel briefing-card clickable"
                onClick={() => setShowGraph(!showGraph)}
              >
                <div className="brief-row">
                  <div className="brief-icon">
                    <ThermometerSnowflake size={24} color="#4facfe" />
                  </div>
                  <div className="brief-text">
                    <h3>오늘의 날씨 톡!</h3>
                    {getBriefingMessage()}
                  </div>
                </div>

                {/* 그래프 섹션 (확장 시 표시) */}
                {showGraph && (
                  <WeatherGraph
                    today={weatherData?.todayByHalfHour}
                    yesterday={weatherData?.yesterdayByHalfHour}
                    currentIndex={weatherData?.currentLocHour ? weatherData.currentLocHour * 2 : 0}
                  />
                )}
              </div>
            </div>

            {/* 스크롤 영역: 스마트 타임라인 & 예보 검증 */}
            <div className="scrollable-list">
              <SmartTimeline
                today={weatherData?.todayByHalfHour}
                currentHourIndex={weatherData?.currentLocHour ? weatherData.currentLocHour * 2 : 0}
              />
              <ForecastVerification
                yesterday={weatherData?.yesterdayByHalfHour}
              />
            </div>
          </div>
        ) : !loading && !weatherData ? ( // Error State
          <div className="loading-container">
            <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>😢</div>
            <p>{locationName}</p>
            <button onClick={requestLocation} className="refresh-btn" style={{ marginTop: '1rem', width: 'auto', padding: '10px 20px' }}>
              다시 시도하기
            </button>
          </div>
        ) : (
          <div className="loading-container">
            <div className="spinner"></div>
            <p>기분 좋은 날씨 정보를 가져오고 있어요...</p>
          </div>
        )}
      </main>

      <footer className="footer">
        <p>© 2026 오늘어때 • 실시간 기상 데이터 제공</p>
      </footer>

      {/* Location Modal */}
      {showLocationModal && (
        <div className="modal-overlay" onClick={() => setShowLocationModal(false)}>
          <div className="modal-content" onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <h3>지역 선택</h3>
              <button onClick={() => setShowLocationModal(false)} className="close-btn">
                <X size={20} color="white" />
              </button>
            </div>
            <div className="location-grid">
              <button className="location-btn current-loc" onClick={requestLocation}>
                <MapPin size={16} /> 내 위치 찾기
              </button>
              {LOCATIONS.map(loc => (
                <button key={loc.name} className="location-btn" onClick={() => handleCitySelect(loc)}>
                  {loc.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <style dangerouslySetInnerHTML={{
        __html: `
        :root {
          --accent-color: #4facfe;
          --bg-dark: #0f172a;
          --modal-bg: #1e293b;
        }
        * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
        body { background: var(--bg-dark); color: white; margin: 0; font-family: 'Pretendard', sans-serif; }
        
        .app-container { 
            width: 100%;
            max-width: 28rem; /* max-w-md */
            margin: 0 auto; /* mx-auto */
            padding: 1rem;
            min-height: 100vh;
            display: flex;
            flex-direction: column;
        }

        .main-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 0.625rem; /* 10px */
            padding: 0.25rem; /* 4px */
            flex-shrink: 0;
        }
        .logo-section { display: flex; align-items: center; gap: 0.75rem; /* 12px */ }
        .icon-box { 
            background: var(--accent-color); 
            padding: 0.625rem; /* 10px */ 
            border-radius: 0.875rem; /* 14px */ 
            box-shadow: 0 0.25rem 0.75rem rgba(79, 172, 254, 0.3); 
        }
        h1 { margin: 0; fontSize: 1.4rem; font-weight: 900; letter-spacing: -0.5px; }
        .location-text { font-size: 0.8rem; opacity: 0.6; display: block; margin-top: 0.125rem; /* 2px */ }
        
        .refresh-btn { 
            background: rgba(255,255,255,0.08); 
            border: none; 
            padding: 0.75rem; /* 12px */ 
            border-radius: 0.875rem; /* 14px */ 
            cursor: pointer;
            transition: background 0.2s;
        }
        .refresh-btn:active { background: rgba(255,255,255,0.15); }

        .content { 
            flex: 1; 
            display: flex; 
            flex-direction: column; 
        }
        
        .weather-content-wrapper {
            display: flex;
            flex-direction: column;
        }

        .fixed-top-area {
            flex-shrink: 0;
            margin-bottom: 0.625rem; /* 10px */
        }

        .scrollable-list {
            flex: 1;
            padding-bottom: 1.25rem; /* 20px */
        }

        .briefing-card {
            margin: 1rem 0; /* 15px */
            padding: 1.125rem; /* 18px */
            background: rgba(255,255,255,0.05);
            border-radius: 1.25rem; /* 20px */
            border: 1px solid rgba(255, 255, 255, 0.05);
            transition: all 0.2s;
            display: flex;
            flex-direction: column;
            gap: 0.625rem; /* 10px */
        }
        .briefing-card.clickable { cursor: pointer; }
        .briefing-card.clickable:active { background: rgba(255,255,255,0.08); transform: scale(0.99); }
        
        .brief-row {
            display: flex;
            gap: 1rem; /* 15px -> 1rem */
            align-items: center;
            width: 100%;
        }

        .brief-icon { background: rgba(79, 172, 254, 0.1); padding: 0.75rem; /* 12px */ border-radius: 50%; height: fit-content; }
        .brief-text { flex: 1; }
        .brief-text h3 { margin: 0 0 0.25rem 0; /* 4px */ font-size: 1rem; color: var(--accent-color); }
        
        .brief-content { display: flex; justify-content: space-between; align-items: flex-end; }
        .brief-content p { margin: 0; font-size: 0.95rem; line-height: 1.5; opacity: 0.9; }
        .expand-icon { opacity: 0.5; }

        .loading-container { 
            height: 60vh; 
            display: flex; 
            flex-direction: column; 
            justify-content: center; 
            align-items: center; 
            gap: 1.25rem; /* 20px */
        }
        .spinner {
            width: 2.5rem; /* 40px */
            height: 2.5rem; /* 40px */
            border: 4px solid rgba(255,255,255,0.1);
            border-left-color: var(--accent-color);
            border-radius: 50%;
            animation: spin 1s linear infinite;
        }
        @keyframes spin { to { transform: rotate(360deg); } }
        
        .fade-in { animation: fadeIn 0.5s ease-out; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(0.625rem); } to { opacity: 1; transform: translateY(0); } }

        .footer { text-align: center; padding: 0.625rem 0; /* 10px */ opacity: 0.3; font-size: 0.75rem; flex-shrink: 0; }
        
        /* Modal Styles */
        .modal-overlay {
            position: fixed; top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(0,0,0,0.7);
            display: flex; justify-content: center; align-items: center;
            z-index: 1000;
            backdrop-filter: blur(5px);
            animation: fadeIn 0.2s ease-out;
        }
        .modal-content {
            background: var(--modal-bg);
            width: 90%;
            max-width: 25rem; /* 400px */
            border-radius: 1.5rem; /* 24px */
            padding: 1.5rem; /* 24px */
            box-shadow: 0 0.625rem 2.5rem rgba(0,0,0,0.5);
            border: 1px solid rgba(255,255,255,0.1);
            animation: slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1);
        }
        @keyframes slideUp { from { transform: translateY(3.125rem); opacity: 0; } to { transform: translateY(0); opacity: 1; } }

        .modal-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.25rem; /* 20px */ }
        .modal-header h3 { margin: 0; font-size: 1.2rem; }
        .close-btn { background: none; border: none; padding: 0.25rem; /* 4px */ cursor: pointer; color: white; opacity: 0.6; }
        
        .location-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; /* 12px */ }
        .location-btn {
            background: rgba(255,255,255,0.05);
            border: none;
            padding: 0.875rem; /* 14px */
            border-radius: 0.75rem; /* 12px */
            color: white;
            font-size: 0.95rem;
            cursor: pointer;
            transition: all 0.2s;
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 0.5rem; /* 8px */
        }
        .location-btn:hover { background: rgba(255,255,255,0.1); }
        .location-btn.current-loc { grid-column: span 2; background: var(--accent-color); color: white; font-weight: bold; }

        @media (max-width: 380px) {
          .app-container { padding: 0.75rem; /* 12px */ }
          h1 { font-size: 1.2rem; }
        }
      `}} />
    </div>
  );
}

export default App;
