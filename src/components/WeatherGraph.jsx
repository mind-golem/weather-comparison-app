import React, { useState, useRef } from 'react';

const WeatherGraph = ({ today, yesterday, currentIndex }) => {
    if (!today || !yesterday) return null;

    const [hoverIndex, setHoverIndex] = useState(null);
    const svgRef = useRef(null);

    // 24시간치 데이터 (48개 포인트)
    const dataPoints = 48;
    const width = 1000; // SVG 내부 좌표계 너비
    const height = 300; // SVG 내부 좌표계 높이
    const padding = 40;

    // 데이터 슬라이싱 (그래프 범위를 벗어나지 않도록 제한)
    const limitedToday = today.slice(0, dataPoints);
    const limitedYesterday = yesterday.slice(0, dataPoints);

    // 1. Min/Max 기온 구하기 (Y축 스케일링용)
    const allTemps = [
        ...limitedToday.map(d => d.temp),
        ...limitedYesterday.map(d => d.temp)
    ];
    const minTemp = Math.min(...allTemps) - 2;
    const maxTemp = Math.max(...allTemps) + 2;
    const tempRange = maxTemp - minTemp;

    // 2. 좌표 변환 함수
    const getX = (index) => (index / (dataPoints - 1)) * (width - (padding * 2)) + padding;
    const getY = (temp) => height - padding - ((temp - minTemp) / tempRange) * (height - (padding * 2));

    // 3. 패스(Path) 데이터 생성
    const createPath = (data) => {
        return data.map((d, i) => {
            const x = getX(i);
            const y = getY(d.temp);
            return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
        }).join(' ');
    };

    const todayPath = createPath(limitedToday);
    const yesterdayPath = createPath(limitedYesterday);

    // 현재 시간 마커 위치
    const currentX = getX(currentIndex);

    // 인터랙션 핸들러
    const handlePointerMove = (e) => {
        if (!svgRef.current) return;
        const rect = svgRef.current.getBoundingClientRect();
        const clientX = e.touches ? e.touches[0].clientX : e.clientX;

        // SVG 내부 좌표계로 변환 (viewBox scale 고려)
        const scaleX = width / rect.width;
        const svgX = (clientX - rect.left) * scaleX;

        // 패딩 제외한 실제 그래프 영역 내에서의 비율 계산
        const graphWidth = width - (padding * 2);
        let relativeX = svgX - padding;

        // 범위 제한
        if (relativeX < 0) relativeX = 0;
        if (relativeX > graphWidth) relativeX = graphWidth;

        // 가장 가까운 인덱스 찾기
        const index = Math.round((relativeX / graphWidth) * (dataPoints - 1));
        setHoverIndex(index);
    };

    const handlePointerLeave = () => {
        setHoverIndex(null);
    };

    const activeIndex = hoverIndex !== null ? hoverIndex : null;

    return (
        <div className="graph-container fade-in">
            <h3 className="graph-title">24시간 기온 비교</h3>
            <div className="legend">
                <span className="legend-item"><span className="dot blue"></span>오늘</span>
                <span className="legend-item"><span className="dot gray"></span>어제</span>
            </div>

            <div className="svg-wrapper"
                ref={svgRef}
                onPointerMove={handlePointerMove}
                onPointerLeave={handlePointerLeave}
                onTouchMove={handlePointerMove}
                onTouchEnd={handlePointerLeave}
            >
                <svg viewBox={`0 0 ${width} ${height}`} className="weather-svg">
                    {/* 터치/마우스 이벤트를 위한 투명 레이어 */}
                    <rect width={width} height={height} fill="transparent" />

                    {/* 어제 그래프 (회색 점선) */}
                    <path
                        d={yesterdayPath}
                        fill="none"
                        stroke="#94a3b8"
                        strokeWidth="4"
                        strokeDasharray="8 8"
                        opacity="0.6"
                    />

                    {/* 오늘 그래프 (파란색 실선) */}
                    <path
                        d={todayPath}
                        fill="none"
                        stroke="#4facfe"
                        strokeWidth="6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        filter="url(#glow)"
                        style={{ opacity: activeIndex !== null ? 0.6 : 1, transition: 'opacity 0.2s' }}
                    />

                    {/* 활성화된 상태면 오늘 라인 하이라이트 */}
                    {activeIndex !== null && (
                        <circle cx={getX(activeIndex)} cy={getY(limitedToday[activeIndex].temp)} r="6" fill="#4facfe" stroke="white" strokeWidth="2" />
                    )}

                    {/* 현재 시간 마커 (호버 중이 아닐 때만 표시하거나, 항상 표시하되 흐리게) */}
                    {activeIndex === null && (
                        <>
                            <line
                                x1={currentX} y1={padding}
                                x2={currentX} y2={height - padding}
                                stroke="white"
                                strokeWidth="2"
                                strokeDasharray="4 4"
                                opacity="0.8"
                            />
                            <circle cx={currentX} cy={getY(limitedToday[currentIndex].temp)} r="8" fill="white" stroke="#4facfe" strokeWidth="3" />
                        </>
                    )}

                    {/* 드래그 인터랙션: 가이드 라인 및 툴팁 */}
                    {activeIndex !== null && (
                        <g>
                            {/* 수직 가이드 라인 */}
                            <line
                                x1={getX(activeIndex)} y1={padding}
                                x2={getX(activeIndex)} y2={height - padding}
                                stroke="white"
                                strokeWidth="2"
                                opacity="0.8"
                            />

                            {/* 툴팁 박스 */}
                            <foreignObject
                                x={Math.min(getX(activeIndex) + 15, width - 240)}
                                y={padding}
                                width="220"
                                height="160"
                                style={{ overflow: 'visible' }}
                            >
                                <div className="graph-tooltip">
                                    <div className="tooltip-time">{limitedToday[activeIndex].displayTime || '00:00'}</div>
                                    <div className="tooltip-row">오늘: <span className="val blue">{limitedToday[activeIndex].temp}°</span></div>
                                    <div className="tooltip-row">어제: <span className="val gray">{limitedYesterday[activeIndex].temp}°</span></div>
                                </div>
                            </foreignObject>
                        </g>
                    )}

                    {/* 필터 정의 (Glow 효과) */}
                    <defs>
                        <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
                            <feGaussianBlur stdDeviation="4" result="blur" />
                            <feComposite in="SourceGraphic" in2="blur" operator="over" />
                        </filter>
                    </defs>
                </svg>
            </div>

            <style dangerouslySetInnerHTML={{
                __html: `
        .graph-container {
          background: rgba(0, 0, 0, 0.2);
          border-radius: 20px;
          padding: 20px;
          margin-top: 10px;
          margin-bottom: 20px;
          touch-action: none; /* 터치 스크롤 방지 (그래프 드래그 시) */
        }
        .graph-title { margin: 0 0 10px 0; font-size: 0.9rem; opacity: 0.8; }
        .legend { display: flex; gap: 12px; margin-bottom: 10px; font-size: 0.8rem; opacity: 0.8; }
        .legend-item { display: flex; align-items: center; gap: 6px; }
        .dot { width: 8px; height: 8px; border-radius: 50%; }
        .dot.blue { background: #4facfe; }
        .dot.gray { background: #94a3b8; }
        
        .svg-wrapper { width: 100%; position: relative; cursor: crosshair; }
        .weather-svg { width: 100%; height: auto; overflow: visible; }
        
        .graph-tooltip {
            background: rgba(15, 23, 42, 0.95);
            border: 1px solid rgba(255,255,255,0.2);
            padding: 16px;
            border-radius: 18px;
            color: white;
            font-size: 1.2rem;
            box-shadow: 0 8px 25px rgba(0,0,0,0.5);
            pointer-events: none;
            min-width: 180px;
        }
        .tooltip-time { font-size: 1.4rem; font-weight: 800; margin-bottom: 10px; border-bottom: 1px solid rgba(255,255,255,0.15); padding-bottom: 8px; }
        .tooltip-row { display: flex; justify-content: space-between; margin-bottom: 6px; font-weight: 500; }
        .val { font-weight: 800; font-size: 1.4rem; }
        .val.blue { color: #4facfe; }
        .val.gray { color: #94a3b8; }
      `}} />
        </div>
    );
};

export default WeatherGraph;
