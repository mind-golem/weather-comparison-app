import { useMemo } from 'react';
import { AlertCircle, CheckCircle2, CloudRain, ShieldCheck, Thermometer } from 'lucide-react';
import { alignPointsForVerification, computeVerification } from '../services/forecastVerification';

const ForecastVerification = ({ snapshot, actualYesterday }) => {
    const result = useMemo(() => {
        if (!snapshot?.points || !Array.isArray(actualYesterday) || actualYesterday.length === 0) return null;
        const aligned = alignPointsForVerification(snapshot.points, actualYesterday);
        if (!aligned) return null;
        return computeVerification({
            snapshotPoints: aligned.snapshotPoints,
            actualPoints: aligned.actualPoints
        });
    }, [actualYesterday, snapshot]);

    if (!Array.isArray(actualYesterday) || actualYesterday.length === 0) return null;

    if (!snapshot) {
        return (
            <section className="verification-wrapper">
                <h3 className="section-title">✔ 어제 예보 검증</h3>
                <div className="verify-empty">
                    <div className="verify-empty-icon"><AlertCircle size={18} /></div>
                    <div>
                        <p className="verify-empty-title">어제 저장된 예보가 없어요.</p>
                        <p className="verify-empty-caption">오늘부터 자동으로 저장해두고, 내일 검증해드릴게요.</p>
                    </div>
                </div>
            </section>
        );
    }

    if (!result) return null;

    const tempColor = result.isTempGood ? 'var(--ok)' : 'var(--warn)';
    const rainColor = result.rainStatus === 'accurate' ? 'var(--info)' : 'var(--bad)';

    return (
        <section className="verification-wrapper">
            <h3 className="section-title">✔ 어제 예보 검증</h3>
            <p className="section-subtitle">어제 저장한 예보(앱) vs 어제 기록(Open-Meteo)</p>

            <div className="verify-container">
                <div className="verify-card">
                    <div className="card-header">
                        <div className="icon-box temp">
                            <Thermometer size={18} />
                        </div>
                        <span className="card-label">기온 정확도</span>
                        {result.isTempGood ? <ShieldCheck size={16} color="var(--ok)" /> : <AlertCircle size={16} color="var(--warn)" />}
                    </div>
                    <div className="comparison-text">
                        <span className="label">평균 오차</span>
                        <span className="value">±{result.tempMae}°</span>
                    </div>
                    <div className="feedback-msg" style={{ color: tempColor }}>
                        {result.tempLabel}
                    </div>
                </div>

                <div className="verify-card">
                    <div className="card-header">
                        <div className="icon-box rain">
                            <CloudRain size={18} />
                        </div>
                        <span className="card-label">강수 정확도</span>
                        {result.rainStatus === 'accurate'
                            ? <CheckCircle2 size={16} color="var(--info)" />
                            : <AlertCircle size={16} color="var(--bad)" />
                        }
                    </div>
                    <div className="comparison-row">
                        <div className="comp-item">
                            <span className="sub-label">예보</span>
                            <span className="comp-val">{result.forecastPrecip}mm</span>
                        </div>
                        <div className="arrow">→</div>
                        <div className="comp-item">
                            <span className="sub-label">실제 기록</span>
                            <span className="comp-val">{result.totalPrecip}mm</span>
                        </div>
                    </div>
                    <div className="feedback-msg" style={{ color: rainColor }}>
                        {result.rainLabel}
                    </div>
                </div>
            </div>
        </section>
    );
};

export default ForecastVerification;

