import React, { useEffect, useRef, useState, useCallback } from 'react';
import axios from 'axios';
import '../static/monitor.css';
import { WS_BASE_URL, DETECT_TRANSPORT } from '../config';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';

const Monitor = () => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const wsRef = useRef(null);
  const streamRef = useRef(null);
  const intervalRef = useRef(null);
  const httpLoopRef = useRef(false);

  const [annotatedFrame, setAnnotatedFrame] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [statusText, setStatusText] = useState('Camera on standby. Click Start Camera or upload an image.');
  const [maleCount, setMaleCount] = useState(0);
  const [femaleCount, setFemaleCount] = useState(0);
  const [trackedCount, setTrackedCount] = useState(0);
  const [lowLightEnhanced, setLowLightEnhanced] = useState(false);
  const [enhanceMode, setEnhanceMode] = useState('auto');
  const enhanceModeRef = useRef('auto');
  const [behaviorAlert, setBehaviorAlert] = useState('');
  const [chartData, setChartData] = useState([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [threatResult, setThreatResult] = useState(null);
  const [threatError, setThreatError] = useState('');

  const fetchChartData = useCallback(async () => {
    try {
      const chartResponse = await axios.get('/chartdata');
      const transformedData = chartResponse.data.timestamps.reduce((acc, timestamp, index) => {
        const date = new Date(timestamp).toLocaleDateString();
        if (!acc[date]) {
          acc[date] = { male_count: 0, female_count: 0 };
        }
        acc[date].male_count += chartResponse.data.male_count[index];
        acc[date].female_count += chartResponse.data.female_count[index];
        return acc;
      }, {});

      const sortedDates = Object.keys(transformedData).sort((a, b) => new Date(a) - new Date(b));
      setChartData(
        sortedDates.map((date) => ({
          date,
          male_count: transformedData[date].male_count,
          female_count: transformedData[date].female_count,
        }))
      );
    } catch (error) {
      console.error('Error fetching chart data:', error);
    }
  }, []);

  // Shared handler for one detection result, from either transport
  const applyResult = useCallback((data) => {
    if (data.annotated_frame) {
      setAnnotatedFrame(data.annotated_frame);
    }
    if (typeof data.male_count === 'number') setMaleCount(data.male_count);
    if (typeof data.female_count === 'number') setFemaleCount(data.female_count);
    if (typeof data.tracked_count === 'number') setTrackedCount(data.tracked_count);
    setLowLightEnhanced(Boolean(data.low_light_enhanced));
    if (data.following_detected) {
      setBehaviorAlert('Following behavior detected');
      window.dispatchEvent(new Event('raysonic:alerts-updated'));
    } else if (data.loitering_detected) {
      setBehaviorAlert('Loitering detected');
      window.dispatchEvent(new Event('raysonic:alerts-updated'));
    } else {
      setBehaviorAlert('');
    }
  }, []);

  const stopCamera = useCallback(() => {
    httpLoopRef.current = false;
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      clearTimeout(intervalRef.current);
      intervalRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setIsStreaming(false);
    setAnnotatedFrame('');
    setTrackedCount(0);
    setLowLightEnhanced(false);
    setBehaviorAlert('');
    setStatusText('Camera stopped. Click Start Camera or upload an image.');
  }, []);

  const startCamera = useCallback(async () => {
    if (isStreaming) return;
    setStatusText('Requesting camera access...');

    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480 },
        audio: false,
      });
      streamRef.current = mediaStream;
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
        await videoRef.current.play();
      }

      if (DETECT_TRANSPORT === 'http') {
        // HTTP mode: send one frame, wait for its result, then send the next
        httpLoopRef.current = true;
        setIsStreaming(true);
        setStatusText('Live detection active');
        const sendFrame = async () => {
          if (!httpLoopRef.current) return;
          if (videoRef.current && canvasRef.current) {
            const ctx = canvasRef.current.getContext('2d');
            ctx.drawImage(videoRef.current, 0, 0, 640, 480);
            const blob = await new Promise((resolve) => canvasRef.current.toBlob(resolve, 'image/jpeg', 0.7));
            if (blob && httpLoopRef.current) {
              const formData = new FormData();
              formData.append('file', blob, 'frame.jpg');
              try {
                const res = await axios.post(
                  `/api/detect?track=true&enhance_mode=${enhanceModeRef.current}`,
                  formData,
                  { headers: { 'Content-Type': 'multipart/form-data' } },
                );
                if (httpLoopRef.current) applyResult(res.data);
              } catch (err) {
                console.error('Frame detection error:', err);
                setStatusText('Detection request failed. Retrying...');
              }
            }
          }
          if (httpLoopRef.current) intervalRef.current = setTimeout(sendFrame, 250);
        };
        sendFrame();
        return;
      }

      const ws = new WebSocket(`${WS_BASE_URL}/ws/detect`);
      wsRef.current = ws;

      ws.onopen = () => {
        setIsStreaming(true);
        setStatusText('Live detection active');

        intervalRef.current = setInterval(() => {
          if (!videoRef.current || !canvasRef.current || ws.readyState !== WebSocket.OPEN) return;
          const ctx = canvasRef.current.getContext('2d');
          ctx.drawImage(videoRef.current, 0, 0, 640, 480);
          const dataUrl = canvasRef.current.toDataURL('image/jpeg', 0.7);
          ws.send(JSON.stringify({ frame: dataUrl, enhance_mode: enhanceModeRef.current }));
        }, 250);
      };

      ws.onmessage = (event) => {
        try {
          applyResult(JSON.parse(event.data));
        } catch (err) {
          console.error('Failed to parse detection payload:', err);
        }
      };

      ws.onerror = () => {
        setStatusText('WebSocket connection error.');
      };

      ws.onclose = () => {
        setIsStreaming(false);
      };
    } catch (err) {
      console.error('Camera access error:', err);
      setStatusText('Webcam unavailable. Upload an image below to run detection.');
    }
  }, [isStreaming, applyResult]);

  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('file', file);
    setStatusText('Analyzing uploaded image...');
    try {
      const res = await axios.post(`/api/detect?enhance_mode=${enhanceModeRef.current}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      if (res.data.annotated_frame) {
        setAnnotatedFrame(res.data.annotated_frame);
      }
      setMaleCount(res.data.male_count || 0);
      setFemaleCount(res.data.female_count || 0);
      setStatusText('Image detection complete.');
      fetchChartData();
    } catch (err) {
      console.error('Image detection error:', err);
      setStatusText('Image detection failed.');
    }
  };

  const handleAnalyzeThreat = async () => {
    if (!annotatedFrame || isAnalyzing) return;
    setIsAnalyzing(true);
    setThreatError('');
    try {
      const res = await axios.post('/api/analyze-threat', {
        frame: annotatedFrame,
        male_count: maleCount,
        female_count: femaleCount,
        location: 'CAM-15',
      });
      setThreatResult(res.data);
      if (res.data.alert_logged) {
        window.dispatchEvent(new Event('raysonic:alerts-updated'));
      }
    } catch (err) {
      const detail = err.response?.data?.detail;
      setThreatError(typeof detail === 'string' ? detail : 'Threat analysis failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const cycleEnhanceMode = () => {
    const next = enhanceMode === 'auto' ? 'force' : enhanceMode === 'force' ? 'off' : 'auto';
    setEnhanceMode(next);
    enhanceModeRef.current = next;
  };

  useEffect(() => {
    fetchChartData();
    startCamera();
    return () => {
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="monitor-page">
      {/* Left: Live Camera Feed */}
      <section className="monitor-card">
        <div className="monitor-card-header">
          <div className="monitor-title-group">
            <h2>Live Camera Monitor</h2>
            <p>CAM-15 • Seawoods Grand Central Mall Road</p>
          </div>
          <span className={`monitor-status-pill${isStreaming ? ' live' : ''}`}>
            <span className="monitor-status-dot" aria-hidden="true" />
            {isStreaming ? 'Live Feed' : 'Standby'}
          </span>
        </div>

        <div className="monitor-stage">
          <video ref={videoRef} width="640" height="480" style={{ display: 'none' }} muted playsInline />
          <canvas ref={canvasRef} width="640" height="480" style={{ display: 'none' }} />

          {annotatedFrame ? (
            <img src={annotatedFrame} alt="Live Camera Detection" />
          ) : (
            <div className="monitor-stage-empty">{statusText}</div>
          )}
        </div>

        <div className="monitor-controls">
          <div className="monitor-btn-group">
            {isStreaming ? (
              <button type="button" onClick={stopCamera} className="monitor-btn stop">
                Stop Camera
              </button>
            ) : (
              <button type="button" onClick={startCamera} className="monitor-btn start">
                Start Camera
              </button>
            )}
            <label className="monitor-btn upload">
              Upload Image
              <input type="file" accept="image/*" onChange={handleImageUpload} style={{ display: 'none' }} />
            </label>
            <button
              type="button"
              onClick={cycleEnhanceMode}
              className={`monitor-btn ${enhanceMode === 'force' ? 'enhance-on' : 'upload'}`}
              title="Toggle low-light night enhancement (Auto / ON / OFF)"
            >
              Night Enhance: {enhanceMode === 'force' ? 'ON' : enhanceMode === 'off' ? 'OFF' : 'Auto'}
            </button>
            <button
              type="button"
              onClick={handleAnalyzeThreat}
              className="monitor-btn analyze"
              disabled={!annotatedFrame || isAnalyzing}
            >
              {isAnalyzing ? 'Analyzing...' : 'Analyze Threat'}
            </button>
          </div>

          <div className="monitor-live-chips">
            {lowLightEnhanced && (
              <span className="monitor-chip" style={{ backgroundColor: '#f0fdfa', color: '#0f766e', border: '1px solid #99f6e4' }}>
                Night Enhance
              </span>
            )}
            {trackedCount > 0 && (
              <span className="monitor-chip" style={{ backgroundColor: '#f5f3ff', color: '#5525b0', border: '1px solid #ddd6fe' }}>
                IDs: {trackedCount}
              </span>
            )}
            {behaviorAlert && (
              <span className="monitor-chip" style={{ backgroundColor: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca' }}>
                {behaviorAlert}
              </span>
            )}
            <span className="monitor-chip male">Male: {maleCount}</span>
            <span className="monitor-chip female">Female: {femaleCount}</span>
          </div>
        </div>

        {threatError && (
          <div className="monitor-threat-box high" role="alert">
            <p className="monitor-threat-summary">{threatError}</p>
          </div>
        )}

        {threatResult && (
          <div className={`monitor-threat-box ${threatResult.risk_level.toLowerCase()}`} role="status">
            <div className="monitor-threat-head">
              <span>Threat Level: {threatResult.risk_level}</span>
              <span className="monitor-threat-action">{threatResult.recommended_action}</span>
            </div>
            <p className="monitor-threat-summary">{threatResult.summary}</p>
          </div>
        )}
      </section>

      {/* Right: Camera Details & Daily Trend */}
      <div className="monitor-right-col">
        <section className="monitor-card">
          <div className="monitor-card-header">
            <div className="monitor-title-group">
              <h2>Camera Telemetry</h2>
              <p>Active sector node metadata</p>
            </div>
          </div>

          <div className="monitor-meta-grid">
            <div className="monitor-kpi-tile">
              <span className="monitor-kpi-label">Current Males</span>
              <span className="monitor-kpi-value">{maleCount}</span>
            </div>
            <div className="monitor-kpi-tile">
              <span className="monitor-kpi-label">Current Females</span>
              <span className="monitor-kpi-value">{femaleCount}</span>
            </div>
          </div>

          <div className="monitor-cam-info">
            <div>
              <span>Camera ID</span>
              <strong>CAM-15</strong>
            </div>
            <div>
              <span>City / State</span>
              <strong>Navi Mumbai, MH</strong>
            </div>
            <div>
              <span>Location</span>
              <strong>Seawoods Mall Road</strong>
            </div>
            <div>
              <span>Status</span>
              <strong>{isStreaming ? 'Streaming' : 'Ready'}</strong>
            </div>
          </div>
        </section>

        <section className="monitor-card">
          <div className="monitor-card-header">
            <div className="monitor-title-group">
              <h2>Daily Count Chart</h2>
              <p>Historical detections by date</p>
            </div>
          </div>

          <div className="monitor-chart-wrap">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend verticalAlign="top" height={28} />
                <Area
                  type="monotone"
                  dataKey="male_count"
                  stroke="#36A2EB"
                  fill="#36A2EB"
                  fillOpacity={0.28}
                  name="Male Count"
                />
                <Area
                  type="monotone"
                  dataKey="female_count"
                  stroke="#FF6384"
                  fill="#FF6384"
                  fillOpacity={0.28}
                  name="Female Count"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </div>
  );
};

export default Monitor;
