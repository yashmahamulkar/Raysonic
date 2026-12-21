import axios from 'axios';

const rawApiUrl = import.meta.env.VITE_API_URL || '';
export const API_BASE_URL = rawApiUrl.replace(/\/+$/, '');

export const WS_BASE_URL = API_BASE_URL
  ? API_BASE_URL.replace(/^http/, 'ws')
  : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;

// How live camera frames reach the backend: 'ws' (WebSocket stream) or 'http'
// (one POST per frame, for hosts without WebSockets such as AWS Lambda)
export const DETECT_TRANSPORT = (import.meta.env.VITE_DETECT_TRANSPORT || 'ws').toLowerCase() === 'http' ? 'http' : 'ws';

if (API_BASE_URL) {
  axios.defaults.baseURL = API_BASE_URL;
}

export default API_BASE_URL;
