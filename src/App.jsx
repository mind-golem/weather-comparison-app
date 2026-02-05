import React, { useState, useEffect } from 'react';
import './App.css';
import CurrentWeather from './components/CurrentWeather';
import WeatherComparison from './components/WeatherComparison';
import { fetchWeatherByCoords } from './services/weatherService';
import { MapPin, RefreshCcw, Navigation, ThermometerSnowflake } from 'lucide-react';

function App() {
  const [weatherData, setWeatherData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [locationName, setLocationName] = useState('위치를 찾는 중...');

  const getWeatherData = (lat, lon) => {
    setLoading(true);
    fetchWeatherByCoords(lat, lon).then(data => {
      setWeatherData(data);
      setLoading(false);
      setLocationName(`내 주변 (${lat.toFixed(2)}, ${lon.toFixed(2)})`);
    }).catch(err => {
      console.error(err);
      setLoading(false);
      setLocationName('날씨 정보를 불러오지 못했어요 😢');
    });
  };

  const requestLocation = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          getWeatherData(position.coords.latitude, position.coords.longitude);
        },
        () => {
          // 권한 거부 시 서울 기준
          getWeatherData(37.5665, 126.9780);
          setLocationName('서울 (위치 정보 없음)');
        }
      );
    } else {
      getWeatherData(37.5665, 126.9780);
      setLocationName('서울');
    }
  };

  useEffect(() => {
    requestLocation();
  }, []);

  return (
    <div className="app-container">
      <header className="main-header">
        <div className="logo-section">
          <div className="icon-box">
            <Navigation size={20} color="white" />
          </div>
          <div>
            <h1>오늘어때</h1>
            <span className="location-text">{locationName}</span>
          </div>
        </div>

        <button onClick={requestLocation} className="refresh-btn">
          <RefreshCcw size={20} color="white" />
        </button>
      </header>

      <main className="content">
        {!loading && weatherData ? (
          <div className="fade-in">
            <CurrentWeather locationName={locationName} data={weatherData.current} />

            <div className="glass-panel briefing-card">
              <div className="brief-icon">
                <ThermometerSnowflake size={24} color="#4facfe" />
              </div>
              <div className="brief-text">
                <h3>오늘의 날씨 톡!</h3>
                <p>
                  {(() => {
                    // 기기 시간이 아닌, API가 알려준 '현지 시간' 기준으로 인덱스를 잡습니다.
                    // todayByHalfHour는 30분 간격 (00:00, 00:30, 01:00...)
                    // 따라서 시(Hour) * 2 를 하면 해당 시간의 정각 데이터 인덱스가 나옵니다.
                    // (현재 분이 30분 넘었는지까지 체크하면 더 좋겠지만, 간단히 정각 기준으로 비교해도 무방)
                    const hourIdx = weatherData.currentLocHour * 2;

                    const todayHour = weatherData.todayByHalfHour[hourIdx] || weatherData.todayByHalfHour[0];
                    const yestHour = weatherData.yesterdayByHalfHour[hourIdx] || weatherData.yesterdayByHalfHour[0];
                    const diff = todayHour.feelsLike - yestHour.feelsLike;
                    return (
                      <>
                        오늘은 어제보다 체감 온도가 <strong>{Math.abs(diff)}° {diff > 0 ? '높아요.' : '낮아요.'}</strong><br />
                        {todayHour.prob > 50 ? '우산을 챙기는 게 좋을 것 같아요! ☔' : '맑은 하늘을 즐겨보세요! ☀️'}
                      </>
                    );
                  })()}
                </p>
              </div>
            </div>

            <WeatherComparison
              today={weatherData.todayByHalfHour}
              yesterday={weatherData.yesterdayByHalfHour}
            />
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

      <style dangerouslySetInnerHTML={{
        __html: `
        :root {
          --accent-color: #4facfe;
          --bg-dark: #0f172a;
        }
        * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
        body { background: var(--bg-dark); color: white; margin: 0; font-family: 'Pretendard', sans-serif; }
        
        .app-container { 
            padding: 16px; 
            max-width: 500px; 
            margin: 0 auto; 
            min-height: 100vh;
            display: flex;
            flex-direction: column;
        }

        .main-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 20px;
            padding: 4px;
        }
        .logo-section { display: flex; align-items: center; gap: 12px; }
        .icon-box { background: var(--accent-color); padding: 10px; border-radius: 14px; box-shadow: 0 4px 12px rgba(79, 172, 254, 0.3); }
        h1 { margin: 0; fontSize: 1.4rem; font-weight: 900; letter-spacing: -0.5px; }
        .location-text { font-size: 0.8rem; opacity: 0.6; display: block; margin-top: 2px; }
        
        .refresh-btn { 
            background: rgba(255,255,255,0.08); 
            border: none; 
            padding: 12px; 
            border-radius: 14px; 
            cursor: pointer;
            transition: background 0.2s;
        }
        .refresh-btn:active { background: rgba(255,255,255,0.15); }

        .content { flex: 1; }
        
        .briefing-card {
            margin: 15px 0;
            padding: 18px;
            display: flex;
            gap: 15px;
            align-items: center;
            background: rgba(255,255,255,0.05);
            border-radius: 20px;
        }
        .brief-icon { background: rgba(79, 172, 254, 0.1); padding: 12px; border-radius: 50%; }
        .brief-text h3 { margin: 0 0 4px 0; font-size: 1rem; color: var(--accent-color); }
        .brief-text p { margin: 0; font-size: 0.95rem; line-height: 1.5; opacity: 0.9; }

        .loading-container { 
            height: 60vh; 
            display: flex; 
            flex-direction: column; 
            justify-content: center; 
            align-items: center; 
            gap: 20px;
        }
        .spinner {
            width: 40px;
            height: 40px;
            border: 4px solid rgba(255,255,255,0.1);
            border-left-color: var(--accent-color);
            border-radius: 50%;
            animation: spin 1s linear infinite;
        }
        @keyframes spin { to { transform: rotate(360deg); } }
        
        .fade-in { animation: fadeIn 0.5s ease-out; }
        @keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }

        .footer { text-align: center; padding: 20px 0; opacity: 0.3; font-size: 0.75rem; }
        
        @media (max-width: 380px) {
          .app-container { padding: 12px; }
          h1 { font-size: 1.2rem; }
        }
      `}} />
    </div>
  );
}

export default App;
