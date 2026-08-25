import { ArrowDown, ArrowUp, Clock, CloudRain, CloudSnow, Droplets, Sunrise } from 'lucide-react';
import { buildDayOutlook } from '../services/dayOutlook';
import { resolveWeatherIcon } from './weatherIcons';

const Card = ({ time, label, value, icon, bg, compact = false }) => (
    <div className="timeline-card">
        <div className="timeline-meta">
            <span className="timeline-time">{time}</span>
            <span className="timeline-label">{label}</span>
        </div>
        <div className="timeline-temp-wrap">
            <span className={compact ? 'timeline-temp compact' : 'timeline-temp'}>{value}</span>
            <div className="timeline-icon" style={{ background: bg }}>
                {icon}
            </div>
        </div>
    </div>
);

const renderCards = (outlook) => {
    if (outlook.kind === 'precipitation') {
        const isSnow = outlook.precipType === 'snow';
        const word = isSnow ? '눈' : '비';
        const PrecipIcon = isSnow ? CloudSnow : CloudRain;
        // 10mm 이상은 소수점을 버린다 — "128.4mm"는 카드 폭을 넘겨 줄바꿈이 난다
        const amount = outlook.totalPrecip >= 10 ? Math.round(outlook.totalPrecip) : outlook.totalPrecip;
        return [
            <Card
                key="start"
                time={outlook.startTime}
                label={`${word} 시작`}
                value={`${outlook.maxProb}%`}
                icon={<PrecipIcon size={20} color="#4facfe" />}
                bg="rgba(79, 172, 254, 0.12)"
            />,
            <Card
                key="amount"
                time="예상"
                label="강수량"
                value={`${amount}mm`}
                icon={<Droplets size={20} color="#4facfe" />}
                bg="rgba(79, 172, 254, 0.12)"
                compact
            />
        ];
    }

    if (outlook.kind === 'temperature') {
        return outlook.items.map((item) => (
            <Card
                key={item.label}
                time={item.time}
                label={item.label}
                value={`${item.temp}°`}
                icon={
                    item.direction === 'up' ? (
                        <ArrowUp size={20} color="#ff8a80" />
                    ) : (
                        <ArrowDown size={20} color="#81c784" />
                    )
                }
                bg={item.direction === 'up' ? 'rgba(255, 138, 128, 0.1)' : 'rgba(129, 199, 132, 0.1)'}
            />
        ));
    }

    // 카드 하나에 큰 숫자는 하나만 들어간다 — 좁은 2열 카드에서 "24° → 30°"는 줄바꿈이 난다.
    // 최저는 작은 윗줄에 두고 최고를 큰 숫자로 세운다. "내일"은 섹션 제목이 이미 말한다.
    const TomorrowIcon = resolveWeatherIcon(outlook.icon);
    return [
        <Card
            key="temps"
            time={`최저 ${outlook.tempMin}°`}
            label="최고"
            value={`${outlook.tempMax}°`}
            icon={<TomorrowIcon size={20} color="#cbd5e1" />}
            bg="rgba(203, 213, 225, 0.12)"
        />,
        <Card
            key="prob"
            time="강수확률"
            label={outlook.condition}
            value={`${outlook.prob}%`}
            icon={<Droplets size={20} color="#4facfe" />}
            bg="rgba(79, 172, 254, 0.12)"
        />
    ];
};

const SmartTimeline = ({ today, currentHourIndex, tomorrow }) => {
    const outlook = buildDayOutlook({ points: today, currentIndex: currentHourIndex, tomorrow });
    if (!outlook) return null;

    return (
        <div className="timeline-wrap">
            <h3 className="timeline-title">
                {outlook.kind === 'tomorrow' ? <Sunrise size={16} /> : <Clock size={16} />} {outlook.title}
            </h3>

            <div className="timeline-grid">{renderCards(outlook)}</div>
        </div>
    );
};

export default SmartTimeline;
