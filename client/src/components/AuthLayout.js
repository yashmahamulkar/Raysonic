import React, { useEffect, useState } from 'react';
import WorldMap from './WorldMap';
import '../static/auth.css';

export const EyeIcon = ({ open }) =>
  open ? (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ) : (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
      <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
      <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
      <line x1="2" x2="22" y1="2" y2="22" />
    </svg>
  );

export const MailIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect width="20" height="16" x="2" y="4" rx="2" />
    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
  </svg>
);

export const LockIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);

export const UserIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </svg>
);

export const PhoneIcon = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
  </svg>
);

const NETWORK_ARCS = [
  { start: { lat: 19.076, lng: 72.8777 }, end: { lat: 51.5074, lng: -0.1278 } },
  { start: { lat: 19.076, lng: 72.8777 }, end: { lat: 1.3521, lng: 103.8198 } },
  { start: { lat: 19.076, lng: 72.8777 }, end: { lat: 35.6762, lng: 139.6503 } },
  { start: { lat: 51.5074, lng: -0.1278 }, end: { lat: 40.7128, lng: -74.006 } },
  { start: { lat: 28.6139, lng: 77.209 }, end: { lat: -33.8688, lng: 151.2093 } },
];

const SECTORS = [
  { name: 'PANVEL', pct: '87%', color: '#ef4444' },
  { name: 'SEAWOODS', pct: '64%', color: '#6aa6ff' },
];

const HexEmblem = () => (
  <svg width="46" height="46" viewBox="0 0 48 48" fill="none" aria-hidden="true">
    <polygon points="24,3 42,13.5 42,34.5 24,45 6,34.5 6,13.5" stroke="#6aa6ff" strokeWidth="1.5" fill="rgba(59, 130, 255, 0.08)" />
    <circle cx="24" cy="18" r="2.5" fill="#6aa6ff" />
    <circle cx="17" cy="27" r="2.5" fill="#3b82ff" />
    <circle cx="31" cy="27" r="2.5" fill="#6aa6ff" />
    <path d="M24 18 L17 27 M24 18 L31 27 M17 27 L31 27" stroke="#6aa6ff" strokeWidth="1.2" opacity="0.7" />
  </svg>
);

const AuthLayout = ({ children }) => {
  const [timeStr, setTimeStr] = useState(() => new Date().toLocaleTimeString('en-GB', { hour12: false }));

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeStr(new Date().toLocaleTimeString('en-GB', { hour12: false }));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="hud-auth-page">
      <div className="hud-grid-bg" aria-hidden="true" />
      <WorldMap dots={NETWORK_ARCS} lineColor="#6aa6ff" />

      {/* Top HUD Bar */}
      <div className="hud-top-row" aria-hidden="true">
        <div className="hud-top-left">
          <img src="/landing/raysonic-logo-light.png" alt="Raysonics" style={{ height: 30, width: 'auto', display: 'block' }} />
        </div>
        <div className="hud-top-right">
          <HexEmblem />
        </div>
      </div>

      {/* Centered Translucent HUD Auth Console */}
      <main className="hud-center-wrap">
        <div className="hud-auth-card">
          <span className="hud-corner tl" aria-hidden="true" />
          <span className="hud-corner tr" aria-hidden="true" />
          <span className="hud-corner bl" aria-hidden="true" />
          <span className="hud-corner br" aria-hidden="true" />
          {children}
        </div>
      </main>

      {/* Bottom HUD Telemetry Strip */}
      <div className="hud-bottom-row" aria-hidden="true">
        <div className="hud-widget left">
          <div className="hud-clock-block">
            <span className="hud-micro-label">LOCAL TIME</span>
            <div className="hud-clock-val">{timeStr}</div>
          </div>
          <div className="hud-sector-panel">
            <div className="hud-panel-title">LIVE SECTORS</div>
            {SECTORS.map((s) => (
              <div key={s.name} className="hud-sector-row">
                <span>{s.name}</span>
                <span style={{ color: s.color }}>{s.pct}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="hud-widget center">
          <div className="hud-counter-num">24/7</div>
          <div className="hud-counter-sub">MONITORING</div>
        </div>

      </div>
    </div>
  );
};

export default AuthLayout;
