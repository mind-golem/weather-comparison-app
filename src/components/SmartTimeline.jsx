import React from 'react';
import { ArrowUp, ArrowDown, Clock } from 'lucide-react';

const SmartTimeline = ({ today, currentHourIndex }) => {
    // 1. 극단적인 안전장치: 데이터가 없으면 무조건 빈 값 반환
    if (!today || !Array.isArray(today) || today.length === 0) return null;

    try {
        // 미래 데이터 추출
        // 인덱스 안전 범위 보장
        const safeIndex = Math.max(0, Math.min(currentHourIndex, today.length - 1));
        const futureData = today.slice(safeIndex + 1);

        if (futureData.length === 0) return null;

        // 2. 간단한 로직: 최고/최저 기온 찾기 (단일 루프로 최적화)
        let maxItem = futureData[0];
        let minItem = futureData[0];

        for (let i = 1; i < futureData.length; i++) {
            const item = futureData[i];
            if (item.temp > maxItem.temp) {
                maxItem = item;
            } else if (item.temp < minItem.temp) {
                minItem = item;
            }
        }

        const maxTemp = maxItem.temp;
        const minTemp = minItem.temp;

        // 표시할 데이터 준비
        const items = [];

        if (maxItem) {
            items.push({
                label: '오늘 최고',
                temp: maxTemp,
                time: maxItem.displayTime, // displayTime이 "HH:MM" 형식이라 가정
                icon: <ArrowUp size={20} color="#ff8a80" />,
                bg: 'rgba(255, 138, 128, 0.1)'
            });
        }

        // 최저 기온 (최고랑 다를 때만, 혹은 2도 이상 차이날 때만 등 조건 최소화)
        if (minItem && minTemp < maxTemp - 1) {
            items.push({
                label: '오늘 최저',
                temp: minTemp,
                time: minItem.displayTime,
                icon: <ArrowDown size={20} color="#81c784" />,
                bg: 'rgba(129, 199, 132, 0.1)'
            });
        }

        if (items.length === 0) return null;

        return (
            <div className="timeline-wrap">
                <h3 className="timeline-title">
                    <Clock size={16} /> 남은 하루 예보
                </h3>

                <div className="timeline-grid">
                    {items.map((item, idx) => (
                        <div key={idx} className="timeline-card">
                            <div className="timeline-meta">
                                <span className="timeline-time">{item.time}</span>
                                <span className="timeline-label">{item.label}</span>
                            </div>
                            <div className="timeline-temp-wrap">
                                <span className="timeline-temp">{item.temp}°</span>
                                <div className="timeline-icon" style={{ background: item.bg }}>
                                    {item.icon}
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        );

    } catch (e) {
        // 어떤 에러가 나더라도 앱 전체가 죽지 않도록 null 반환
        console.error("SimpleTimeline Render Error", e);
        return null;
    }
};

export default SmartTimeline;
