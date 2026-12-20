import React, { useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import { MapContainer, TileLayer, Marker, Popup, Circle, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import policestationmarker from '../static/images/policestationmarker.png';
import activemarker from '../static/images/activecctvmarker3.png';
import inactivemarker from '../static/images/inactivecctvmarker3.png';
import '../static/mapscomponent.css';

function MapEvents({ onBoundsChange }) {
  const map = useMapEvents({
    moveend() {
      onBoundsChange(map.getBounds());
    },
  });

  useEffect(() => {
    onBoundsChange(map.getBounds());
  }, [map, onBoundsChange]);

  return null;
}

function filterDataByBounds(data, bounds) {
  return data.filter((element) => {
    const { lat, lon } = element;
    if (lat === undefined || lon === undefined) return false;
    return bounds.contains(L.latLng(lat, lon));
  });
}

function clusterMarkers(data, threshold = 0.005) {
  const clustered = [];
  data.forEach((element) => {
    const { lat, lon, tags } = element;
    if (!lat || !lon) return;

    let added = false;
    for (const cluster of clustered) {
      const distance = Math.hypot(lat - cluster.center.lat, lon - cluster.center.lon);
      if (distance < threshold) {
        cluster.points.push(element);
        cluster.center.lat = (cluster.center.lat + lat) / 2;
        cluster.center.lon = (cluster.center.lon + lon) / 2;
        cluster.name = cluster.points[0].tags?.name || '';
        added = true;
        break;
      }
    }

    if (!added) {
      clustered.push({
        center: { lat, lon },
        points: [element],
        name: tags?.name || '',
      });
    }
  });

  return clustered;
}

function CombinedMap() {
  const [data, setData] = useState([]);
  const [cctvData, setCctvData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [bounds, setBounds] = useState(null);
  const [mapType, setMapType] = useState('both');

  useEffect(() => {
    const loadMapData = async () => {
      setLoading(true);
      try {
        const [policeRes, cctvRes] = await Promise.all([
          fetch('/static/policestation.json').then((r) => r.json()),
          axios.get('/cctvdata'),
        ]);
        setData(policeRes.elements || []);
        setCctvData(cctvRes.data || []);
      } catch (error) {
        console.error('Error loading map data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadMapData();
  }, []);

  const handleBoundsChange = useCallback((newBounds) => {
    setBounds(newBounds);
  }, []);

  const filteredData = bounds ? filterDataByBounds(data, bounds) : [];
  const clusteredData = clusterMarkers(filteredData);

  const getMarkerIcon = (status) =>
    L.icon({
      iconUrl: status === 'active' ? activemarker : inactivemarker,
      iconSize: [27, 27],
      iconAnchor: [13, 27],
      popupAnchor: [0, -27],
    });

  const policeIcon = L.icon({
    iconUrl: policestationmarker,
    iconSize: [25, 25],
    iconAnchor: [12, 25],
    popupAnchor: [0, -25],
  });

  return (
    <div className="maps-page">
      <section className="maps-card">
        <div className="maps-header">
          <div className="maps-title-group">
            <h2>Geospatial Surveillance Map</h2>
            <p>
              {loading
                ? 'Loading map layers...'
                : `${cctvData.length} CCTV nodes • ${clusteredData.length} police stations in view`}
            </p>
          </div>

          <div className="maps-filter-group" role="tablist" aria-label="Map layer filter">
            {[
              { id: 'both', label: 'All Layers' },
              { id: 'cctv', label: 'CCTV Nodes' },
              { id: 'police', label: 'Police Stations' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={mapType === tab.id}
                className={`maps-filter-btn${mapType === tab.id ? ' active' : ''}`}
                onClick={() => setMapType(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="maps-canvas-wrap">
          <MapContainer center={[19.0760, 72.8777]} zoom={12} className="maps-leaflet">
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <MapEvents onBoundsChange={handleBoundsChange} />

            {(mapType === 'police' || mapType === 'both') &&
              clusteredData.map((cluster, index) => (
                <Marker
                  key={`police-${index}`}
                  position={[cluster.center.lat, cluster.center.lon]}
                  icon={policeIcon}
                >
                  <Popup>
                    <strong>Police Station:</strong>
                    <br />
                    {cluster.name || 'Police Station'}
                  </Popup>
                </Marker>
              ))}

            {(mapType === 'cctv' || mapType === 'both') &&
              cctvData.map((cctv) => (
                <React.Fragment key={`cctv-${cctv.cctvid}`}>
                  <Marker
                    position={[cctv.latitude, cctv.longitude]}
                    icon={getMarkerIcon(cctv.status)}
                  >
                    <Popup>
                      <strong>CCTV ID:</strong> {cctv.cctvid} <br />
                      <strong>Status:</strong> {cctv.status}
                    </Popup>
                  </Marker>
                  <Circle
                    center={[cctv.latitude, cctv.longitude]}
                    radius={20}
                    color="blue"
                    fillColor="blue"
                    fillOpacity={0.2}
                  />
                </React.Fragment>
              ))}
          </MapContainer>
        </div>
      </section>
    </div>
  );
}

export default CombinedMap;
