import { useRef, useState } from 'react';

const WIDTH = 1000;
const HEIGHT = 320;
const PAD_X = 46;
const PAD_TOP = 22;
const PAD_BOTTOM = 44;
const GRID_STEP = 5; // 격자선 간격 (°)

const PRIMARY = '#4facfe';
const SECONDARY = '#94a3b8';
const WARM = '#ff8a80';
const COOL = '#64b5f6';

const round1 = (n) => Math.round(n * 10) / 10;

const WeatherGraph = ({ series, timeLabels, markerIndex = null, title }) => {
    // 훅은 early return보다 먼저.
    const [hoverIndex, setHoverIndex] = useState(null);
    const svgRef = useRef(null);

    const usable =
        Array.isArray(series) &&
        series.length === 2 &&
        series.every((s) => Array.isArray(s?.points) && s.points.length > 0);
    if (!usable) return null;

    // 포인트 개수는 계열에서 나온다 — 48이든 24든 같은 코드로 그려진다.
    const count = Math.min(series[0].points.length, series[1].points.length);
    if (count < 2) return null;

    const values = [...series[0].points.slice(0, count), ...series[1].points.slice(0, count)];
    const lo = Math.min(...values) - 2;
    const hi = Math.max(...values) + 2;
    const span = hi - lo;

    const getX = (i) => PAD_X + (i / (count - 1)) * (WIDTH - PAD_X * 2);
    const getY = (t) => HEIGHT - PAD_BOTTOM - ((t - lo) / span) * (HEIGHT - PAD_TOP - PAD_BOTTOM);
    const toPath = (points) =>
        points
            .slice(0, count)
            .map((t, i) => `${i === 0 ? 'M' : 'L'} ${getX(i)} ${getY(t)}`)
            .join(' ');

    // 5°의 배수 중 범위 안에 드는 값에 격자선을 긋는다
    const gridLines = [];
    for (let t = Math.ceil(lo / GRID_STEP) * GRID_STEP; t <= hi; t += GRID_STEP) gridLines.push(t);

    // x축 라벨은 0%, 25%, 50%, 75%, 100% 위치 다섯 곳
    const labelIdx = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(f * (count - 1)));

    const readIndex =
        hoverIndex ?? (markerIndex != null && markerIndex >= 0 && markerIndex < count ? markerIndex : count - 1);
    const primaryValue = series[0].points[readIndex];
    const secondaryValue = series[1].points[readIndex];
    const delta = primaryValue - secondaryValue;

    const pick = (e) => {
        if (!svgRef.current) return;
        const rect = svgRef.current.getBoundingClientRect();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;
        const svgX = (clientX - rect.left) * (WIDTH / rect.width);
        const inner = WIDTH - PAD_X * 2;
        let rel = svgX - PAD_X;
        if (rel < 0) rel = 0;
        if (rel > inner) rel = inner;
        setHoverIndex(Math.round((rel / inner) * (count - 1)));
    };

    const clear = () => setHoverIndex(null);

    return (
        <div className="graph-container fade-in">
            {title && <h3 className="graph-title">{title}</h3>}

            {/* 판독부는 그래프 밖 고정 위치에 둔다 — 폰에서 툴팁은 손가락에 가린다 */}
            <div className="graph-readout">
                <span className="graph-readout-time">{timeLabels?.[readIndex] ?? ''}</span>
                <span className="graph-readout-values">
                    <span className="graph-readout-primary">{round1(primaryValue)}°</span>
                    <span className="graph-readout-secondary">
                        {series[1].label} {round1(secondaryValue)}°
                    </span>
                    <span className="graph-readout-delta" style={{ color: delta >= 0 ? WARM : COOL }}>
                        {delta >= 0 ? '+' : '−'}
                        {round1(Math.abs(delta))}°
                    </span>
                </span>
            </div>

            <div
                className="svg-wrapper"
                ref={svgRef}
                onPointerMove={pick}
                onPointerLeave={clear}
                onTouchMove={pick}
                onTouchEnd={clear}
            >
                <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="weather-svg">
                    <rect width={WIDTH} height={HEIGHT} fill="transparent" />

                    {gridLines.map((t) => (
                        <g key={`grid-${t}`}>
                            <line
                                x1={PAD_X}
                                x2={WIDTH - PAD_X}
                                y1={getY(t)}
                                y2={getY(t)}
                                stroke="rgba(255,255,255,0.08)"
                                strokeWidth="2"
                            />
                            <text x="6" y={getY(t) - 6} fill="rgba(255,255,255,0.4)" fontSize="20">
                                {t}°
                            </text>
                        </g>
                    ))}

                    {labelIdx.map((i) => (
                        <text
                            key={`xlab-${i}`}
                            x={getX(i)}
                            y={HEIGHT - 12}
                            fill="rgba(255,255,255,0.4)"
                            fontSize="20"
                            textAnchor="middle"
                        >
                            {timeLabels?.[i] ?? ''}
                        </text>
                    ))}

                    <path
                        d={`${toPath(series[0].points)} L ${getX(count - 1)} ${HEIGHT - PAD_BOTTOM} L ${getX(0)} ${HEIGHT - PAD_BOTTOM} Z`}
                        fill={PRIMARY}
                        opacity="0.08"
                    />

                    <path
                        d={toPath(series[1].points)}
                        fill="none"
                        stroke={SECONDARY}
                        strokeWidth="4"
                        strokeDasharray="8 8"
                        opacity="0.7"
                    />
                    <path
                        d={toPath(series[0].points)}
                        fill="none"
                        stroke={PRIMARY}
                        strokeWidth="6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                    />

                    {markerIndex != null && markerIndex >= 0 && markerIndex < count && hoverIndex === null && (
                        <line
                            x1={getX(markerIndex)}
                            x2={getX(markerIndex)}
                            y1={PAD_TOP}
                            y2={HEIGHT - PAD_BOTTOM}
                            stroke="white"
                            strokeWidth="2"
                            strokeDasharray="4 4"
                            opacity="0.5"
                        />
                    )}

                    <line
                        x1={getX(readIndex)}
                        x2={getX(readIndex)}
                        y1={PAD_TOP}
                        y2={HEIGHT - PAD_BOTTOM}
                        stroke="white"
                        strokeWidth="2"
                        opacity="0.6"
                    />
                    <circle
                        cx={getX(readIndex)}
                        cy={getY(secondaryValue)}
                        r="7"
                        fill="#0f172a"
                        stroke={SECONDARY}
                        strokeWidth="3"
                    />
                    <circle cx={getX(readIndex)} cy={getY(primaryValue)} r="9" fill={PRIMARY} />
                </svg>
            </div>

            <div className="legend">
                <span className="legend-item">
                    <span className="dot blue"></span>
                    {series[0].label}
                </span>
                <span className="legend-item">
                    <span className="dot gray"></span>
                    {series[1].label}
                </span>
            </div>
        </div>
    );
};

export default WeatherGraph;
