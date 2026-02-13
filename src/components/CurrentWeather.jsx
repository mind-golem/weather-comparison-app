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
        <section className="card-container">
            <div className="card-header">
                <div className="badge-wrapper">
                    <Calendar size={14} style={{ marginRight: 4 }} />
                    <span className="badge-text">{dateStr}</span>
                </div>
                <span className="location-hint">{locationName}</span>
            </div>

            <div className="main-info-wrapper">
                <div className="temp-section">
                    <span className="temp-value">{temp}°</span>
                    <div className="condition-info">
                        <span className="condition-label">{description}</span>
                        <span className="feels-label">체감 {feelsLike}°</span>
                    </div>
                </div>
                <div className="icon-animation-box">
                    {getIcon(icon)}
                </div>
            </div>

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

            <div className="card-footer">
                <div className="footer-item"><Wind size={12} style={{ marginRight: 4 }} /> {windSpeed}m/s</div>
                <div className="footer-item"><Droplets size={12} style={{ marginRight: 4 }} /> {humidity}%</div>
            </div>
        </section>
    );
};

export default CurrentWeather;
