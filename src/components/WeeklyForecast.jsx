import { Cloud, CloudRain, CloudSun, Sun } from 'lucide-react';

const ICON_MAP = { Sun, CloudSun, Cloud, CloudRain, Rain: CloudRain };

const WeeklyForecast = ({ days }) => {
    if (!Array.isArray(days) || days.length === 0) {
        return (
            <section className="glass-panel weekly-wrapper">
                <p className="weekly-empty">주간 예보를 불러오지 못했어요.</p>
            </section>
        );
    }

    return (
        <section className="glass-panel weekly-wrapper">
            <h3 className="section-title">📅 주간 예보</h3>
            <ul className="weekly-list">
                {days.map((day) => {
                    const Icon = ICON_MAP[day.icon] || Cloud;
                    return (
                        <li key={day.dateKey} className="weekly-row">
                            <span className="weekly-day">{day.dayLabel}</span>
                            <Icon size={20} aria-label={day.condition} />
                            <span className="weekly-prob">{day.prob}%</span>
                            <span className="weekly-temps">
                                <span className="temp-min">{day.tempMin}°</span>
                                <span className="temp-max">{day.tempMax}°</span>
                            </span>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
};

export default WeeklyForecast;
