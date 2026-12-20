import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer, Label, Legend } from 'recharts';
import { MapContainer, TileLayer, Marker, Popup, Circle } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css'; // Import Leaflet CSS
import '../static/dashboard4.css'; 
import activemarker from '../static/images/activecctvmarker3.png';
import inactivemarker from '../static/images/inactivecctvmarker3.png';
import cctvalertlogo from '../static/images/cctvalert2.png';
import sosalertlogo from '../static/images/sosphone.png';

function Dashboard3() {
  const [totalPeople, setTotalPeople] = useState(0);
  const [maleCount, setMaleCount] = useState(0);
  const [femaleCount, setFemaleCount] = useState(0);
  const [chartData, setChartData] = useState([]); // For chart data
  const [cctvData, setCctvData] = useState([]); // For CCTV data
  const [alerts, setAlerts] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      try {
        const [homepageResponse, chartResponse, cctvResponse, alertsResponse] = await Promise.all([
          axios.get('/homepagedata'),
          axios.get('/chartdata'),
          axios.get('/cctvdata'),
          axios.get('/api/alerts', { params: { status_filter: 'active' } }),
        ]);

        setTotalPeople(homepageResponse.data.total_people);
        setMaleCount(homepageResponse.data.male_count);
        setFemaleCount(homepageResponse.data.female_count);

        // Transform chart data to aggregate by day
        const transformedData = chartResponse.data.timestamps.reduce((acc, timestamp, index) => {
          const date = new Date(timestamp).toLocaleDateString(); // Convert timestamp to date string
          if (!acc[date]) {
            acc[date] = { male_count: 0, female_count: 0 };
          }
          acc[date].male_count += chartResponse.data.male_count[index];
          acc[date].female_count += chartResponse.data.female_count[index];
          return acc;
        }, {});

        const sortedDates = Object.keys(transformedData).sort((a, b) => new Date(a) - new Date(b));
        const formattedChartData = sortedDates.map(date => ({
          date: date,
          male_count: transformedData[date].male_count,
          female_count: transformedData[date].female_count
        }));

        setChartData(formattedChartData);
        setCctvData(cctvResponse.data); // Store CCTV data
        setAlerts(alertsResponse.data || []);

      } catch (error) {
        console.error('Error fetching data:', error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchData();
  }, []);

  // Custom marker icon based on CCTV status
  const getMarkerIcon = (status) => {
    return L.icon({
      iconUrl: status === 'active' ? activemarker : inactivemarker,
      iconSize: [27, 27], // Adjust size here
      iconAnchor: [10, 34],
      popupAnchor: [1, -34],
    });
  };

  // Function to create circular region around marker
  const getCircle = (lat, lng) => {
    return (
      <Circle
        center={[lat, lng]}
        radius={20} // Radius in meters
        color="blue"
        fillColor="blue"
        fillOpacity={0.2}
      />
    );
  };

  const handleResolveAlert = async (alertId) => {
    try {
      await axios.patch(`/api/alerts/${alertId}`, { status: 'resolved' });
      setAlerts((prev) => prev.filter((a) => a.id !== alertId));
      window.dispatchEvent(new Event('raysonic:alerts-updated'));
    } catch (error) {
      console.error('Failed to resolve alert:', error);
    }
  };

  const surveillanceAlerts = alerts.filter((a) => a.category === 'surveillance');
  const sosAlerts = alerts.filter((a) => a.category === 'sos');

  const activeCamerasCount = cctvData.filter((c) => c.status === 'active').length;

  return (
    <div className="dashboard-shell" aria-busy={isLoading}>
      <div className="right_top">
        <div className="top_1">
          <div className="kpi-meta">
            <div className="card-heading">People Detected</div>
            {isLoading ? (
              <>
                <div className="dash-skeleton-light kpi-skeleton-val" />
                <div className="dash-skeleton-light kpi-skeleton-sub" />
              </>
            ) : (
              <>
                <div className="card-value">{totalPeople}</div>
                <div className="kpi-sub">Male: {maleCount} • Female: {femaleCount}</div>
              </>
            )}
          </div>
          <div className="kpi-icon-badge">
            <i className="fas fa-users"></i>
          </div>
        </div>

        <div className="top_2">
          <div className="kpi-meta">
            <div className="card-heading">Total Alerts</div>
            {isLoading ? (
              <>
                <div className="dash-skeleton-light kpi-skeleton-val" />
                <div className="dash-skeleton-light kpi-skeleton-sub" />
              </>
            ) : (
              <>
                <div className="card-value">{surveillanceAlerts.length + sosAlerts.length}</div>
                <div className="kpi-sub">{sosAlerts.length} SOS • {surveillanceAlerts.length} Surveillance</div>
              </>
            )}
          </div>
          <div className="kpi-icon-badge">
            <i className="fas fa-bell"></i>
          </div>
        </div>

        <div className="top_3">
          <div className="kpi-meta">
            <div className="card-heading">Active Cameras</div>
            {isLoading ? (
              <>
                <div className="dash-skeleton-light kpi-skeleton-val" />
                <div className="dash-skeleton-light kpi-skeleton-sub" />
              </>
            ) : (
              <>
                <div className="card-value">{cctvData.length > 0 ? `${activeCamerasCount}/${cctvData.length}` : '0/0'}</div>
                <div className="kpi-sub">Connected sector nodes</div>
              </>
            )}
          </div>
          <div className="kpi-icon-badge">
            <i className="fas fa-video"></i>
          </div>
        </div>
      </div>

      <div className="rightbottom">
        <div className="rightbottomleft">
          <div className="rightbottom-map">
            {isLoading ? (
              <div className="dash-skeleton map-skeleton" aria-label="Loading map..." />
            ) : (
              <MapContainer center={[19.0330, 73.0297]} zoom={12}>
                <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />

                {cctvData.map((cctv) => (
                  <React.Fragment key={cctv.cctvid}>
                    <Marker
                      position={[cctv.latitude, cctv.longitude]}
                      icon={getMarkerIcon(cctv.status)}
                    >
                      <Popup>
                        <strong>CCTV ID:</strong> {cctv.cctvid} <br />
                        <strong>Status:</strong> {cctv.status} <br />
                      </Popup>
                    </Marker>
                    {getCircle(cctv.latitude, cctv.longitude)}
                  </React.Fragment>
                ))}
              </MapContainer>
            )}
          </div>

          <div className="rightbottom_chart">
            <div className="chartheading">
              <span>Daily Count</span>
              <span className="chart-sub">Male vs Female detections</span>
            </div>
            {isLoading ? (
              <div className="dash-skeleton chart-skeleton" aria-label="Loading chart..." />
            ) : (
              <ResponsiveContainer>
                <AreaChart data={chartData}>
                  <XAxis dataKey="date">
                    <Label value="Date" offset={0} position="insideBottom" />
                  </XAxis>
                  <YAxis>
                    <Label value="Count" angle={-90} position="insideLeft" />
                  </YAxis>
                  <Tooltip />
                  <Legend layout="vertical" align="right" verticalAlign="top" />
                  <Area
                    type="monotone"
                    dataKey="male_count"
                    stroke="#36A2EB"
                    fill="#36A2EB"
                    fillOpacity={0.3}
                    name="Male Count"
                  />
                  <Area
                    type="monotone"
                    dataKey="female_count"
                    stroke="#FF6384"
                    fill="#FF6384"
                    fillOpacity={0.3}
                    name="Female Count"
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rightbottomright">
          <section className="alert-panel-card" aria-label="Surveillance Alerts">
            <div className="alert-panel-header">
              <div className="alert-header-left">
                <div className="alert-header-icon">
                  <img src={cctvalertlogo} alt="Surveillance Alerts" />
                </div>
                <h2 className="warning_heading">Surveillance Alerts</h2>
              </div>
              <span className="alert-header-count">{surveillanceAlerts.length} events</span>
            </div>
            <div className="warning_content">
              <div className="alert_list">
                {surveillanceAlerts.length === 0 ? (
                  <div className="alert-row" style={{ gridTemplateColumns: '1fr', color: '#64748b' }}>
                    No active surveillance alerts.
                  </div>
                ) : (
                  surveillanceAlerts.map((item) => (
                    <div key={item.id} className="alert-row">
                      <span className="alert-dot surveillance" aria-hidden="true" />
                      <span className="alert-time">{item.time}</span>
                      <span className="alert-msg">{item.title}</span>
                      <span className="alert-loc">{item.location}</span>
                      <button
                        type="button"
                        className="alert-resolve-btn"
                        onClick={() => handleResolveAlert(item.id)}
                        title="Mark resolved"
                      >
                        Resolve
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>

          <section className="alert-panel-card" aria-label="SOS Alerts">
            <div className="alert-panel-header">
              <div className="alert-header-left">
                <div className="alert-header-icon">
                  <img src={sosalertlogo} alt="SOS Alerts" />
                </div>
                <h2 className="warning_heading">SOS Alerts</h2>
              </div>
              <span className="alert-header-count">{sosAlerts.length} alerts</span>
            </div>
            <div className="warning_content">
              <div className="alert_list">
                {sosAlerts.length === 0 ? (
                  <div className="alert-row" style={{ gridTemplateColumns: '1fr', color: '#64748b' }}>
                    No active SOS alerts.
                  </div>
                ) : (
                  sosAlerts.map((item) => (
                    <div key={item.id} className="alert-row">
                      <span className="alert-dot sos" aria-hidden="true" />
                      <span className="alert-time">{item.time}</span>
                      <span className="alert-msg">{item.title}</span>
                      <span className="alert-loc">{item.location}</span>
                      <button
                        type="button"
                        className="alert-resolve-btn"
                        onClick={() => handleResolveAlert(item.id)}
                        title="Mark resolved"
                      >
                        Resolve
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

export default Dashboard3;
