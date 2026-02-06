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

        // 2. 간단한 로직: 최고/최저 기온 찾기
        // 복잡한 map/filter 체인 제거, 단순 for문 사용 권장하지만 여기선 Math.max 사용
        const temps = futureData.map(d => d.temp);
        const maxTemp = Math.max(...temps);
        const minTemp = Math.min(...temps);

        const maxItem = futureData.find(d => d.temp === maxTemp);
        const minItem = futureData.find(d => d.temp === minTemp);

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
            <div style={{ marginTop: '1.25rem', width: '100%' }}>
                <h3 style={{
                    fontSize: '0.9rem',
                    color: '#94a3b8',
                    fontWeight: 'bold',
                    marginBottom: '0.625rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.375rem'
                }}>
                    <Clock size={16} /> 남은 하루 예보
                </h3>

                <div style={{ display: 'flex', gap: '0.625rem' }}>
                    {items.map((item, idx) => (
                        <div key={idx} style={{
                            flex: 1,
                            background: 'rgba(30, 41, 59, 0.6)',
                            borderRadius: '1rem',
                            padding: '1rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            border: '1px solid rgba(255,255,255,0.05)'
                        }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                                <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>{item.time}</span>
                                <span style={{ fontSize: '0.95rem', fontWeight: 'bold' }}>{item.label}</span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <span style={{ fontSize: '1.5rem', fontWeight: 'bold' }}>{item.temp}°</span>
                                <div style={{
                                    padding: '0.5rem',
                                    borderRadius: '50%',
                                    background: item.bg,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                }}>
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