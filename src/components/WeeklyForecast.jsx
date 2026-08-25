import { buildRangeAxis } from '../services/weeklyDetail';
import { resolveWeatherIcon } from './weatherIcons';

const WeeklyForecast = ({ days }) => {
    if (!Array.isArray(days) || days.length === 0) {
        return (
            <section className="glass-panel weekly-wrapper">
                <p className="weekly-empty">주간 예보를 불러오지 못했어요.</p>
            </section>
        );
    }

    // 축은 서비스가 계산한다 — 여기서 백분율을 다시 구하지 않는다.
    const axis = buildRangeAxis(days);

    return (
        <section className="glass-panel weekly-wrapper">
            <h3 className="section-title">📅 주간 예보</h3>
            <ul className="weekly-list">
                {days.map((day, i) => {
                    const Icon = resolveWeatherIcon(day.icon);
                    const bar = axis?.bars[i];
                    return (
                        <li key={day.dateKey} className="weekly-item">
                            <div className="weekly-row">
                                <span className="weekly-day">{day.dayLabel}</span>
                                <span className="weekly-sky">
                                    <Icon size={18} aria-label={day.condition} />
                                    <span className="weekly-prob">{day.prob}%</span>
                                </span>
                                {/* 최저·최고는 옆에 숫자로 나오므로 막대는 장식이다 */}
                                <span className="weekly-range" aria-hidden="true">
                                    {bar && (
                                        <span
                                            className="weekly-range-fill"
                                            style={{ left: `${bar.left}%`, width: `${bar.width}%` }}
                                        />
                                    )}
                                </span>
                                <span className="weekly-temps">
                                    <span className="temp-min">{day.tempMin}°</span>
                                    <span className="temp-max">{day.tempMax}°</span>
                                </span>
                            </div>
                        </li>
                    );
                })}
            </ul>
            {axis && (
                <p className="weekly-axis-note">
                    막대는 그 날의 최저–최고 구간이에요 · {axis.domainMin}° ~ {axis.domainMax}°
                </p>
            )}
        </section>
    );
};

export default WeeklyForecast;
