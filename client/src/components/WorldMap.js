import React, { useMemo } from 'react';
import DottedMap from 'dotted-map';

const SVG_WIDTH = 800;
const SVG_HEIGHT = 400;

function projectPoint(lat, lng) {
  const x = (lng + 180) * (SVG_WIDTH / 360);
  const y = (90 - lat) * (SVG_HEIGHT / 180);
  return { x, y };
}

function createCurvedPath(start, end) {
  const midX = (start.x + end.x) / 2;
  const midY = Math.min(start.y, end.y) - 48;
  return `M ${start.x} ${start.y} Q ${midX} ${midY} ${end.x} ${end.y}`;
}

const WorldMap = ({ dots = [], lineColor = '#6aa6ff' }) => {
  const svgMapDataUri = useMemo(() => {
    const map = new DottedMap({ height: 110, grid: 'diagonal' });
    const svgString = map.getSVG({
      radius: 0.25,
      color: '#3b82ff45',
      shape: 'circle',
      backgroundColor: 'transparent',
    });
    return `data:image/svg+xml;utf8,${encodeURIComponent(svgString)}`;
  }, []);

  return (
    <div className="hud-worldmap-wrap" aria-hidden="true">
      <img
        src={svgMapDataUri}
        className="hud-worldmap-base"
        alt=""
        draggable={false}
      />

      <svg viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`} className="hud-worldmap-overlay">
        <defs>
          <linearGradient id="hud-arc-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={lineColor} stopOpacity="0" />
            <stop offset="20%" stopColor={lineColor} stopOpacity="0.9" />
            <stop offset="80%" stopColor="#3b82ff" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#3b82ff" stopOpacity="0" />
          </linearGradient>
        </defs>

        {dots.map((dot, i) => {
          const startPoint = projectPoint(dot.start.lat, dot.start.lng);
          const endPoint = projectPoint(dot.end.lat, dot.end.lng);
          const d = createCurvedPath(startPoint, endPoint);

          return (
            <g key={`arc-${i}`}>
              <path
                d={d}
                fill="none"
                stroke="url(#hud-arc-grad)"
                strokeWidth="1.4"
                strokeDasharray="5 4"
                className="hud-arc"
                style={{ animationDelay: `${i * 0.4}s` }}
              />
              {[startPoint, endPoint].map((pt, idx) => (
                <g key={`pt-${i}-${idx}`}>
                  <circle cx={pt.x} cy={pt.y} r="2.8" fill={lineColor} />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="2.8"
                    fill={lineColor}
                    opacity="0.45"
                    className="hud-pulse"
                    style={{ animationDelay: `${(i + idx) * 0.3}s` }}
                  />
                </g>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export default WorldMap;
