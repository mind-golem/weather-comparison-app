import { useEffect, useRef } from 'react';

const BAR_MIN = 12;
const BAR_RANGE = 40;

const HalfHourStrip = ({ points, currentIndex }) => {
    // 훅은 early return보다 먼저.
    const scrollRef = useRef(null);

    useEffect(() => {
        const box = scrollRef.current;
        if (!box) return;
        const cell = box.querySelector('[data-current="true"]');
        if (!cell) return;
        // 현재 시각 칸이 가운데 오도록
        box.scrollLeft = Math.max(0, cell.offsetLeft - box.clientWidth / 2 + cell.clientWidth / 2);
    }, [currentIndex, points]);

    if (!Array.isArray(points) || points.length === 0) return null;

    const temps = points.map((p) => Number(p?.temp ?? 0));
    const lo = Math.min(...temps);
    const hi = Math.max(...temps);
    const span = hi - lo || 1;

    return (
        <section className="strip-wrap">
            <h3 className="section-title">🕐 30분 단위</h3>
            <div className="strip-scroll" ref={scrollRef}>
                {points.map((point, i) => {
                    const temp = Number(point?.temp ?? 0);
                    const prob = Number(point?.prob ?? 0);
                    const time = String(point?.displayTime ?? '');
                    const height = Math.round(BAR_MIN + ((temp - lo) / span) * BAR_RANGE);
                    return (
                        <div
                            key={`${time}-${i}`}
                            className={i < currentIndex ? 'strip-cell is-past' : 'strip-cell'}
                            data-current={i === currentIndex ? 'true' : undefined}
                        >
                            <span className="strip-temp">{temp}°</span>
                            {/* 트랙 높이는 고정. 막대는 바닥에서 위로 자란다 —
                                아래로 길어지면 "더 덥다"로 읽히지 않는다. */}
                            <span className="strip-bar-track">
                                <span className="strip-bar" style={{ height: `${height}px` }} />
                            </span>
                            <span className="strip-prob">{prob > 0 ? `${prob}%` : ''}</span>
                            <span className={time.endsWith(':00') ? 'strip-time is-hour' : 'strip-time'}>{time}</span>
                        </div>
                    );
                })}
            </div>
        </section>
    );
};

export default HalfHourStrip;
