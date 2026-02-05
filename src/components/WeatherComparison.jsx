import React, { useState, useEffect } from 'react';
import { Cloud, CloudRain, Sun, Wind, CheckCircle, AlertCircle, TrendingUp, TrendingDown, Clock } from 'lucide-react';

const WeatherComparison = ({ today, yesterday }) => {
    const [selectedHour, setSelectedHour] = useState(null);
    const [currentTime, setCurrentTime] = useState(new Date().getTime());

    useEffect(() => {
        const timer = setInterval(() => setCurrentTime(new Date().getTime()), 60000);
        return () => clearInterval(timer);
    }, []);

    if (!today || !yesterday) return null;

    // 현재 시간 이후의 데이터만 필터링 (최대 24시간치)
    const futureData = today.filter(item => item.fullTime >= currentTime - 1800000).slice(0, 48); // 30분 단위 48개 = 24시간

    const getIcon = (iconName, size = 18) => {
        switch (iconName) {
            case 'Sun': return <Sun size={size} color="#FFD700" />;
            case 'Cloud': return <Cloud size={size} color="#E8E8E8" />;
            case 'CloudSun': return <Sun size={size} color="#FFD700" />;
            case 'CloudRain':
            case 'Rain': return <CloudRain size={size} color="#64B5F6" />;
            default: return <Sun size={size} color="#FFD700" />;
        }
    };

    const checkAccuracy = (forecasted, actualPrecip) => {
        if (forecasted >= 70 && actualPrecip === 0) return { status: 'FAIL', reason: '비 확률이 높았는데 안 왔어요! ⛈️' };
        if (forecasted < 30 && actualPrecip > 0.5) return { status: 'FAIL', reason: '비 소식이 없었는데 비가 왔어요! ☔' };
        return { status: 'PASS', reason: '예보가 꽤 정확했어요! 👍' };
    };

    return (
        <div className="comp-container">
            <div style={{ padding: '0.5rem', marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                <div>
                    <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800 }}>앞으로의 날씨</h2>
                    <p style={{ margin: '4px 0 0 0', fontSize: '0.85rem', opacity: 0.6 }}>지금부터 24시간 동안 (30분 단위)</p>
                </div>
                <div style={{ fontSize: '0.75rem', opacity: 0.5, display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Clock size={12} />
                    어제와 비교중
                </div>
            </div>

            <div className="scroll-wrapper">
                {futureData.map((item, index) => {
                    // 어제의 동일한 시각 데이터 찾기 (displayTime 기준 혹은 인덱스 기준)
                    // 여기서는 displayTime이 같은 어제 데이터를 가져옵니다.
                    const yest = yesterday.find(y => y.displayTime === item.displayTime) || yesterday[0];

                    const isFirst = index === 0;
                    const accuracy = checkAccuracy(yest.forecastedProb, yest.precip);
                    const accuracy = checkAccuracy(yest.forecastedProb, yest.precip);
                    const tempDiff = item.temp - yest.temp;

                    return (
                        <div key={index} className="hour-group">
                            <div
                                onClick={() => setSelectedHour(selectedHour === index ? null : index)}
                                className={`hour-row ${isFirst ? 'now' : ''}`}
                            >
                                <div className="time-col">
                                    <span className="time-text">{item.displayTime}</span>
                                    {isFirst && <span className="now-badge">지금</span>}
                                </div>

                                <div className="temp-col">
                                    <div className="main-temp">{item.temp}°</div>
                                    <div className="sub-val">어제 {yest.temp}°</div>
                                </div>

                                <div className="feels-col">
                                    <div className="feels-val" style={{ color: tempDiff > 0 ? '#ff8a80' : '#81c784' }}>
                                        {tempDiff > 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                                        {Math.abs(tempDiff)}°
                                    </div>
                                    <div className="sub-label">기온차이</div>
                                </div>

                                <div className="rain-col">
                                    <div className="rain-info">
                                        {getIcon(item.icon)}
                                        <span>{item.prob}%</span>
                                    </div>
                                    <div className="sub-val">어제 {yest.prob}%</div>
                                </div>

                                <div className="acc-col">
                                    {accuracy.status === 'PASS' ?
                                        <CheckCircle size={20} color="#4caf50" opacity={0.6} /> :
                                        <AlertCircle size={20} color="#ff5252" />
                                    }
                                </div>
                            </div>

                            {selectedHour === index && (
                                <div className="detail-box">
                                    <div className="detail-header">
                                        <span className={`status-tag ${accuracy.status.toLowerCase()}`}>
                                            {accuracy.status === 'PASS' ? '예보 적중' : '예보 빗나감'}
                                        </span>
                                        <span className="detail-reason">{accuracy.reason}</span>
                                    </div>
                                    <div className="detail-grid">
                                        <div className="detail-item">
                                            <span className="label">어제 이 시간 예상 강수확률</span>
                                            <span className="val">{yest.forecastedProb}%</span>
                                        </div>
                                        <div className="detail-item">
                                            <span className="label">어제 실제 강우량</span>
                                            <span className="val">{yest.precip}mm</span>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>

            <style dangerouslySetInnerHTML={{
                __html: `
        .comp-container { width: 100%; box-sizing: border-box; }
        .hour-group { margin-bottom: 8px; }
        .hour-row {
          display: grid;
          grid-template-columns: 70px 1fr 1fr 1fr 40px;
          align-items: center;
          padding: 12px 12px;
          background: rgba(255,255,255,0.05);
          border-radius: 16px;
          transition: all 0.2s;
          cursor: pointer;
          border: 1px solid rgba(255,255,255,0.03);
        }
        .hour-row.now {
          background: rgba(79, 172, 254, 0.15);
          border: 1.5px solid #4facfe;
        }
        .time-col { display: flex; flex-direction: column; gap: 2px; }
        .time-text { font-size: 0.9rem; font-weight: 700; color: white; }
        .now-badge { font-size: 0.65rem; background: #4facfe; color: white; padding: 2px 5px; border-radius: 4px; width: fit-content; text-align: center; }
        
        .temp-col, .rain-col, .feels-col { display: flex; flex-direction: column; align-items: center; }
        .main-temp { font-size: 1rem; font-weight: 800; }
        .sub-val { font-size: 0.7rem; opacity: 0.4; margin-top: 1px; }
        .sub-label { font-size: 0.65rem; opacity: 0.3; }
        
        .feels-val { display: flex; alignItems: center; gap: 2px; font-weight: 700; font-size: 0.9rem; }
        .rain-info { display: flex; alignItems: center; gap: 4px; font-weight: 600; font-size: 0.9rem; }
        
        .detail-box {
          background: rgba(255,255,255,0.02);
          border-radius: 0 0 16px 16px;
          padding: 15px;
          margin-top: -8px;
          border: 1px solid rgba(255,255,255,0.05);
          animation: slideDown 0.2s ease-out;
        }
        @keyframes slideDown { from { opacity: 0; transform: translateY(-5px); } to { opacity: 1; transform: translateY(0); } }
        
        .detail-header { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
        .status-tag { padding: 3px 6px; border-radius: 4px; font-size: 0.7rem; font-weight: 700; }
        .status-tag.pass { background: rgba(76,175,80,0.15); color: #81c784; }
        .status-tag.fail { background: rgba(255,82,82,0.15); color: #ff8a80; }
        .detail-reason { font-size: 0.8rem; opacity: 0.9; }
        
        .detail-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .detail-item { display: flex; flex-direction: column; gap: 2px; }
        .detail-item .label { font-size: 0.65rem; opacity: 0.4; }
        .detail-item .val { font-size: 0.9rem; font-weight: 700; }
      `}} />
        </div>
    );
};

export default WeatherComparison;
