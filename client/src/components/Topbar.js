import React, { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import { useLocation } from 'react-router-dom';
import '../static/topbar.css';

const PAGE_TITLES = {
  '/homepage': 'Safety Dashboard',
  '/monitor': 'Live Camera Monitor',
  '/location': 'Maps & Police Stations',
  '/gradio': 'Composite Sketch Studio',
  '/cctvpage': 'Register CCTV',
};

const Topbar = ({ onToggleMenu, isMenuOpen }) => {
  const location = useLocation();
  const [isNotificationPanelOpen, setNotificationPanelOpen] = useState(false);
  const [isProfilePanelOpen, setProfilePanelOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);

  const actionsRef = useRef(null);
  const username =
    localStorage.getItem('username') || sessionStorage.getItem('username') || 'Operator';
  const initials = username
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const pageTitle = PAGE_TITLES[location.pathname] || 'Raysonic Console';

  const fetchAlerts = useCallback(async () => {
    try {
      const res = await axios.get('/api/alerts', { params: { status_filter: 'active' } });
      setNotifications((res.data || []).slice(0, 5));
    } catch (err) {
      console.error('Failed to load notifications:', err);
    }
  }, []);

  useEffect(() => {
    fetchAlerts();
    const handleRefresh = () => fetchAlerts();
    window.addEventListener('raysonic:alerts-updated', handleRefresh);
    return () => window.removeEventListener('raysonic:alerts-updated', handleRefresh);
  }, [fetchAlerts]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (actionsRef.current && !actionsRef.current.contains(event.target)) {
        setNotificationPanelOpen(false);
        setProfilePanelOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="mobile-menu-btn"
          aria-label="Toggle navigation menu"
          aria-expanded={Boolean(isMenuOpen)}
          onClick={onToggleMenu}
        >
          <i className={`fa-solid ${isMenuOpen ? 'fa-xmark' : 'fa-bars'}`} aria-hidden="true"></i>
        </button>
        <h1 className="topbar-page-title">{pageTitle}</h1>
      </div>

      <div className="topbar-actions" ref={actionsRef}>
        <button
          type="button"
          className="notification-bell"
          aria-label="Notifications"
          aria-expanded={isNotificationPanelOpen}
          onClick={() => {
            setNotificationPanelOpen((prev) => !prev);
            setProfilePanelOpen(false);
          }}
        >
          <i className="fa-regular fa-bell" aria-hidden="true"></i>
          {notifications.length > 0 && <span className="notification-dot" aria-hidden="true" />}
        </button>

        <button
          type="button"
          className="user-photo"
          aria-label="User profile"
          aria-expanded={isProfilePanelOpen}
          onClick={() => {
            setProfilePanelOpen((prev) => !prev);
            setNotificationPanelOpen(false);
          }}
        >
          {initials}
        </button>

        {isNotificationPanelOpen && (
          <div className="notification-panel" role="region" aria-label="Recent notifications">
            <div className="notification-panel-head">
              Active Alerts
              <span>{notifications.length} active</span>
            </div>
            <ul>
              {notifications.length === 0 ? (
                <li>
                  <span>All alerts resolved</span>
                  <small>No active incidents</small>
                </li>
              ) : (
                notifications.map((item) => (
                  <li key={item.id}>
                    <span>{item.title}</span>
                    <small>{item.time} • {item.location}</small>
                  </li>
                ))
              )}
            </ul>
          </div>
        )}

        {isProfilePanelOpen && (
          <div className="profile-panel" role="region" aria-label="Operator profile">
            <div className="profile-avatar-lg">{initials}</div>
            <p>{username}</p>
            <span className="profile-role">Safety Operator</span>
          </div>
        )}
      </div>
    </header>
  );
};

export default Topbar;
