import React from 'react';
import { ShieldCheck, AlertCircle, Thermometer, CloudRain, Droplets, Snowflake, CheckCircle2 } from 'lucide-react';

const ForecastVerification = ({ yesterday }) => {
    if (!yesterday || !Array.isArray(yesterday) || yesterday.length === 0) return null;

    // 1. 데이터 집계
    let maxProb = 0;
    let totalPrecip = 0;
    let totalTempDiff = 0;
    let snowCount = 0; // 영하에서 눈 여부 추정용

    yesterday.forEach(d => {
        // 기온 오차
        const fTemp = d.forecastedTemp !== undefined ? d.forecastedTemp : d.temp;
        totalTempDiff += Math.abs(fTemp - d.temp);

        // 강수 데이터
        maxProb = Math.max(maxProb, d.prob || 0);
        totalPrecip += (d.precip || 0);

        // 눈 가능성 체크 (기온 0도 이하에서 강수 발생)
        if (d.temp <= 0 && (d.precip || 0) > 0) snowCount++;
    });

    const avgTempDiff = (totalTempDiff / yesterday.length).toFixed(1);
    const totalPrecipFixed = totalPrecip.toFixed(1);
    const isSnow = snowCount > 0;

    // 2. 판정 로직
    // 기온 판정
    const isTempGood = avgTempDiff <= 2.0;
    const tempMessage = isTempGood
        ? "예보가 아주 정확했어요!"
        : "예보보다 차이가 컸어요.";
    const tempColor = isTempGood ? "#4caf50" : "#ff9800";

    // 강수 판정
    // 적중 조건: (예보확률 높음 & 비 옴) OR (예보확률 낮음 & 비 안옴)
    // 기준: 확률 40% 이상을 '비 예보'로 간주, 강수량 0.5mm 이상을 '비 옴'으로 간주
    const hasRainForecast = maxProb >= 40;
    const hasRealRain = totalPrecip >= 0.5;

    let rainStatus = 'accurate'; // accurate | missed | false_alarm
    if (hasRainForecast && hasRealRain) rainStatus = 'accurate';
    else if (!hasRainForecast && !hasRealRain) rainStatus = 'accurate';
    else if (!hasRainForecast && hasRealRain) rainStatus = 'missed'; // 예보 없었는데 비 옴
    else rainStatus = 'false_alarm'; // 예보 있었는데 안 옴

    const isRainGood = rainStatus === 'accurate';
    const rainColor = isRainGood ? "#64b5f6" : "#ef5350";

    const getRainMessage = () => {
        if (rainStatus === 'accurate') {
            return hasRealRain ? "예보대로 비가 내렸어요 ☔" : "예보대로 맑았어요 ☀️";
        }
        if (rainStatus === 'missed') return "예상치 못한 비가 내렸어요 😅";
        return "비 예보가 있었지만 빗맞았어요 ☁️";
    };

    return (
        <div className="verification-wrapper">
            <h3 className="section-title">✔ 어제 예보 검증</h3>

            <div className="verify-container">
                {/* 1. 기온 카드 */}
                <div className="verify-card">
                    <div className="card-header">
                        <div className="icon-box temp">
                            <Thermometer size={18} />
                        </div>
                        <span className="card-label">기온 정확도</span>
                        {isTempGood ? <ShieldCheck size={16} color="#4caf50" /> : <AlertCircle size={16} color="#ff9800" />}
                    </div>
                    <div className="comparison-text">
                        <span className="label">평균 오차</span>
                        <span className="value">±{avgTempDiff}°</span>
                    </div>
                    <div className="feedback-msg" style={{ color: tempColor }}>
                        {tempMessage}
                    </div>
                </div>

                {/* 2. 강수 카드 */}
                <div className="verify-card">
                    <div className="card-header">
                        <div className="icon-box rain">
                            {isSnow ? <Snowflake size={18} /> : <Droplets size={18} />}
                        </div>
                        <span className="card-label">{isSnow ? '강설' : '강수'} 정확도</span>
                        {isRainGood ? <ShieldCheck size={16} color="#64b5f6" /> : <AlertCircle size={16} color="#ef5350" />}
                    </div>
                    <div className="comparison-row">
                        <div className="comp-item">
                            <span className="sub-label">최대 예보</span>
                            <span className="comp-val">{maxProb}%</span>
                        </div>
                        <div className="arrow">→</div>
                        <div className="comp-item">
                            <span className="sub-label">실제 기록</span>
                            <span className="comp-val">{totalPrecipFixed}mm</span>
                        </div>
                    </div>
                    <div className="feedback-msg" style={{ color: rainColor }}>
                        {getRainMessage()}
                    </div>
                </div>
            </div>

            <style dangerouslySetInnerHTML={{
                __html: `
                .verification-wrapper {
                    margin-top: 1.25rem;
                    width: 100%;
                }
                .section-title {
                    font-size: 0.9rem;
                    font-weight: 700;
                    color: #94a3b8;
                    margin-bottom: 0.75rem;
                    padding-left: 0.25rem;
                }
                .verify-container {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 0.75rem;
                }
                @media (max-width: 400px) {
                    .verify-container { grid-template-columns: 1fr; }
                }

                .verify-card {
                    background: rgba(30, 41, 59, 0.4);
                    border: 1px solid rgba(255,255,255,0.08);
                    border-radius: 1rem;
                    padding: 1rem;
                    display: flex;
                    flex-direction: column;
                    gap: 0.75rem;
                }
                
                .card-header {
                    display: flex;
                    align-items: center;
                    gap: 0.5rem;
                    margin-bottom: 0.25rem;
                }
                .icon-box {
                    width: 2rem;
                    height: 2rem;
                    border-radius: 0.5rem;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                }
                .icon-box.temp { background: rgba(255, 138, 128, 0.1); color: #ff8a80; }
                .icon-box.rain { background: rgba(100, 181, 246, 0.1); color: #64b5f6; }
                
                .card-label {
                    flex: 1;
                    font-size: 0.85rem;
                    font-weight: 700;
                    color: #cbd5e1;
                }

                .comparison-text {
                    display: flex;
                    align-items: baseline;
                    gap: 0.375rem;
                }
                .comparison-text .label { font-size: 0.8rem; opacity: 0.6; }
                .comparison-text .value { font-size: 1.4rem; font-weight: 800; color: white; }

                .comparison-row {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    background: rgba(0,0,0,0.2);
                    padding: 0.5rem 0.75rem;
                    border-radius: 0.5rem;
                }
                .comp-item { display: flex; flex-direction: column; gap: 0.125rem; }
                .sub-label { font-size: 0.7rem; opacity: 0.5; }
                .comp-val { font-size: 0.95rem; font-weight: 700; color: white; }
                .arrow { color: #64748b; font-size: 0.9rem; }

                .feedback-msg {
                    font-size: 0.8rem;
                    font-weight: 700;
                    line-height: 1.3;
                }
            `}} />
        </div>
    );
};

export default ForecastVerification;
