import React from 'react';
import { Cloud, CloudRain, Sun, Wind, Droplets, Calendar, Star } from 'lucide-react';
import { getSolarTermInfo } from '../services/weatherService';

/**
 * Android 마이그레이션을 위한 UI 구성 요소. 
 * React Native의 View/Text 구조와 유사하게 스타일을 객체화하여 관리합니다.
 */
const CurrentWeather = ({ data, locationName }) => {
    if (!data) return null;

    const now = new Date();
    const weekDays = ['일', '월', '화', '수', '목', '금', '토'];
    const dateStr = `${now.getMonth() + 1}월 ${now.getDate()}일 (${weekDays[now.getDay()]})`;

    const solarTerm = getSolarTermInfo(now);
    const { temp, humidity, windSpeed, description, icon, feelsLike } = data;

    const getIcon = (iconName) => {
        switch (iconName) {
            case 'Sun': return <Sun size={50} color="#FFD700" />;
            case 'Cloud': return <Cloud size={50} color="#E0E0E0" />;
            case 'CloudSun': return <Sun size={50} color="#FFD700" />;
            case 'CloudRain':
            case 'Rain': return <CloudRain size={50} color="#64B5F6" />;
            default: return <Sun size={50} color="#FFD700" />;
        }
    };

    return (
        <div className="card-container">
            {/* Header Section */}
            <div className="card-header">
                <div className="badge-wrapper">
                    <Calendar size={14} style={{ marginRight: 4 }} />
                    <span className="badge-text">{dateStr}</span>
                </div>
                <span className="location-hint">{locationName}</span>
            </div>

            {/* Main Temperature Section */}
            <div className="main-info-wrapper">
                <div className="temp-section">
                    <span className="temp-value">{temp}°</span>
                    <div className="condition-info">
                        <span className="condition-label">{description}</span>
                    </div>
                </div>
                <div className="icon-animation-box">
                    {getIcon(icon)}
                </div>
            </div>

            {/* Solar Terms Banner */}
            <div className={`solar-banner ${solarTerm.today ? 'has-today' : ''}`}>
                <div className="term-block side">
                    <div className="term-meta">
                        <span className="term-title">{solarTerm.prev.name}</span>
                        <span className="term-relative">{solarTerm.prev.relativeText}</span>
                    </div>
                    <span className="term-desc">{solarTerm.prev.meaning}</span>
                </div>

                <div className="divider-line" />

                {solarTerm.today && (
                    <>
                        <div className="term-block active-today">
                            <div className="term-meta">
                                <Star size={12} color="#FFD700" fill="#FFD700" />
                                <span className="term-title-main">오늘: {solarTerm.today.name}</span>
                            </div>
                            <span className="term-desc-main">{solarTerm.today.meaning}</span>
                        </div>
                        <div className="divider-line" />
                    </>
                )}

                <div className="term-block side">
                    <div className="term-meta">
                        <span className="term-title">{solarTerm.next.name}</span>
                        <span className="term-relative">{solarTerm.next.relativeText}</span>
                    </div>
                    <span className="term-desc">{solarTerm.next.meaning}</span>
                </div>
            </div>

            {/* Mini Info Footer */}
            <div className="card-footer">
                <div className="footer-item"><Wind size={12} style={{ marginRight: 4 }} /> {windSpeed}m/s</div>
                <div className="footer-item"><Droplets size={12} style={{ marginRight: 4 }} /> {humidity}%</div>
            </div>

            <style dangerouslySetInnerHTML={{
                __html: `
        .card-container {
          width: 100%;
          padding: 1.25rem; /* 20px */
          background: rgba(255, 255, 255, 0.08);
          border-radius: 1.75rem; /* 28px */
          border: 1px solid rgba(255, 255, 255, 0.1);
          display: flex;
          flex-direction: column;
          gap: 1rem; /* 16px */
          box-shadow: 0 0.625rem 1.875rem rgba(0,0,0,0.1);
        }
        .card-header { display: flex; justify-content: space-between; align-items: center; }
        .badge-wrapper {
          background: rgba(255, 255, 255, 0.15);
          padding: 0.375rem 0.75rem; /* 6px 12px */
          border-radius: 0.75rem; /* 12px */
          display: flex;
          align-items: center;
        }
        .badge-text { font-size: 0.85rem; font-weight: 700; color: white; }
        .location-hint { font-size: 0.75rem; opacity: 0.4; font-weight: 500; }

        .main-info-wrapper { display: flex; justify-content: space-between; align-items: center; }
        .temp-section { display: flex; align-items: flex-end; gap: 0.75rem; /* 12px */ }
        .temp-value { font-size: 3.8rem; font-weight: 950; letter-spacing: -3px; line-height: 1; }
        .condition-info { display: flex; flex-direction: column; margin-bottom: 0.375rem; /* 6px */ }
        .condition-label { font-size: 1.1rem; font-weight: 800; }
        .feels-label { font-size: 0.85rem; opacity: 0.5; }
        
        .icon-animation-box { animation: iconBounce 3s ease-in-out infinite; }
        @keyframes iconBounce { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-0.5rem); } }

        .solar-banner {
          background: rgba(0, 0, 0, 0.2);
          border-radius: 1.25rem; /* 20px */
          padding: 0.875rem; /* 14px */
          display: flex;
          align-items: stretch;
          gap: 0.625rem; /* 10px */
        }
        .term-block { flex: 1; display: flex; flex-direction: column; justify-content: center; }
        .term-meta { display: flex; align-items: baseline; gap: 0.3125rem; /* 5px */ margin-bottom: 0.25rem; /* 4px */ }
        .term-title { font-size: 0.9rem; font-weight: 800; color: #4facfe; }
        .term-relative { font-size: 0.65rem; opacity: 0.5; font-weight: 600; }
        .term-desc { font-size: 0.75rem; opacity: 0.8; margin: 0; line-height: 1.3; }
        
        .active-today { background: rgba(255, 255, 255, 0.05); border-radius: 0.625rem; /* 10px */ padding: 0.375rem; /* 6px */ }
        .term-title-main { font-size: 0.9rem; font-weight: 800; color: #FFD700; }
        .term-desc-main { font-size: 0.75rem; font-weight: 700; color: white; margin: 0; line-height: 1.3; }

        .divider-line { width: 1px; background: rgba(255, 255, 255, 0.1); margin: 0.375rem 0.125rem; /* 6px 2px */ }
        
        .card-footer { display: flex; gap: 1rem; /* 16px */ }
        .footer-item { display: flex; align-items: center; font-size: 0.8rem; font-weight: 600; opacity: 0.6; }

        @media (max-width: 400px) {
          .solar-banner { gap: 0.375rem; /* 6px */ padding: 0.625rem; /* 10px */ }
          .term-title, .term-title-main { font-size: 0.8rem; }
          .term-desc, .term-desc-main { font-size: 0.7rem; }
        }
      `}} />
        </div>
    );
};

export default CurrentWeather;
