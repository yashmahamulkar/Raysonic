import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { MapContainer, TileLayer, Marker, Popup, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { ToastContainer, toast } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import 'leaflet/dist/leaflet.css';
import '../static/cctvpage.css';
import markerIconPng from 'leaflet/dist/images/marker-icon.png';

const customMarkerIcon = new L.Icon({
  iconUrl: markerIconPng,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

const CCTVForm = () => {
  const [address, setAddress] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [status, setStatus] = useState('active');
  const [markerPosition, setMarkerPosition] = useState(null);
  const [isSearching, setIsSearching] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [cctvList, setCctvList] = useState([]);

  const fetchCctvs = async () => {
    try {
      const res = await axios.get('/cctvdata');
      setCctvList(res.data || []);
    } catch (error) {
      console.error('Failed to fetch CCTVs:', error);
    }
  };

  useEffect(() => {
    fetchCctvs();
  }, []);

  const geocodeAddress = async () => {
    if (!address.trim()) {
      toast.error('Please enter an address to search.');
      return;
    }

    setIsSearching(true);
    const nominatimUrl = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(address.trim())}&format=json&limit=1`;

    try {
      const response = await axios.get(nominatimUrl);
      if (response.data.length > 0) {
        const location = response.data[0];
        const lat = Number(location.lat).toFixed(6);
        const lon = Number(location.lon).toFixed(6);
        setLatitude(lat);
        setLongitude(lon);
        setMarkerPosition([Number(lat), Number(lon)]);
        toast.success('Location found and pinned on map.');
      } else {
        toast.error('No results found for that address.');
      }
    } catch (error) {
      toast.error('Geocoding failed: ' + error.message);
    } finally {
      setIsSearching(false);
    }
  };

  const handleClear = () => {
    setAddress('');
    setLatitude('');
    setLongitude('');
    setMarkerPosition(null);
    setStatus('active');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!latitude || !longitude) {
      toast.error('Please search an address or click the map to pin coordinates.');
      return;
    }

    setIsSubmitting(true);
    try {
      await axios.post('/api/cctv', {
        latitude: Number(latitude),
        longitude: Number(longitude),
        status,
      });
      toast.success('CCTV node registered successfully.');
      handleClear();
      fetchCctvs();
    } catch (error) {
      toast.error('Error registering CCTV: ' + (error.response?.data?.detail || error.response?.data?.message || 'Unknown error'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleStatus = async (cctv) => {
    const nextStatus = cctv.status === 'active' ? 'inactive' : 'active';
    try {
      await axios.patch(`/api/cctv/${cctv.cctvid}`, { status: nextStatus });
      setCctvList((prev) =>
        prev.map((item) => (item.cctvid === cctv.cctvid ? { ...item, status: nextStatus } : item))
      );
      toast.info(`CAM-${cctv.cctvid} set to ${nextStatus}.`);
    } catch (error) {
      toast.error('Failed to update camera status.');
    }
  };

  const handleDeleteCctv = async (cctvid) => {
    try {
      await axios.delete(`/api/cctv/${cctvid}`);
      setCctvList((prev) => prev.filter((item) => item.cctvid !== cctvid));
      toast.success(`CAM-${cctvid} removed.`);
    } catch (error) {
      toast.error('Failed to delete camera.');
    }
  };

  const LocationMarker = () => {
    const map = useMapEvents({
      click(e) {
        const lat = e.latlng.lat.toFixed(6);
        const lng = e.latlng.lng.toFixed(6);
        setLatitude(lat);
        setLongitude(lng);
        setMarkerPosition([Number(lat), Number(lng)]);
      },
    });

    useEffect(() => {
      if (markerPosition) {
        map.flyTo(markerPosition, 14);
      }
    }, [markerPosition, map]);

    return markerPosition ? (
      <Marker position={markerPosition} icon={customMarkerIcon}>
        <Popup>
          Lat: {markerPosition[0]}, Lng: {markerPosition[1]}
        </Popup>
      </Marker>
    ) : null;
  };

  return (
    <div className="cctvpage-container">
      <section className="cctv-card">
        <div className="cctv-card-header">
          <div>
            <h2>Register CCTV Node</h2>
            <p>Search an address or click on the map to set camera coordinates.</p>
          </div>
        </div>

        <form className="cctv-form" onSubmit={handleSubmit}>
          <div className="cctv-field">
            <label className="cctv-label" htmlFor="cctv-address">
              Search Location
            </label>
            <div className="cctv-search-row">
              <input
                id="cctv-address"
                type="text"
                className="cctv-input"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    geocodeAddress();
                  }
                }}
                placeholder="e.g., Seawoods Grand Central, Navi Mumbai"
              />
              <button
                type="button"
                className="cctv-search-btn"
                onClick={geocodeAddress}
                disabled={isSearching}
              >
                <i className="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
                {isSearching ? 'Searching...' : 'Find'}
              </button>
            </div>
          </div>

          <div className="cctv-coords-grid">
            <div className="cctv-field">
              <label className="cctv-label" htmlFor="latitude">
                Latitude
              </label>
              <input
                id="latitude"
                type="text"
                className="cctv-input mono"
                value={latitude}
                placeholder="Click map..."
                readOnly
              />
            </div>

            <div className="cctv-field">
              <label className="cctv-label" htmlFor="longitude">
                Longitude
              </label>
              <input
                id="longitude"
                type="text"
                className="cctv-input mono"
                value={longitude}
                placeholder="Click map..."
                readOnly
              />
            </div>
          </div>

          <div className="cctv-field">
            <span className="cctv-label" id="cctv-status-label">
              Initial Node Status
            </span>
            <div className="cctv-status-grid" role="radiogroup" aria-labelledby="cctv-status-label">
              <button
                type="button"
                role="radio"
                aria-checked={status === 'active'}
                className={`cctv-status-btn${status === 'active' ? ' active' : ''}`}
                onClick={() => setStatus('active')}
              >
                <span className="cctv-dot online" aria-hidden="true" />
                Active
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={status === 'inactive'}
                className={`cctv-status-btn${status === 'inactive' ? ' active' : ''}`}
                onClick={() => setStatus('inactive')}
              >
                <span className="cctv-dot offline" aria-hidden="true" />
                Inactive
              </button>
            </div>
          </div>

          <div className="cctv-actions-row">
            <button type="button" className="cctv-clear-btn" onClick={handleClear}>
              Clear
            </button>
            <button type="submit" className="cctv-submit-btn" disabled={isSubmitting}>
              {isSubmitting ? 'Registering...' : 'Register CCTV'}
            </button>
          </div>
        </form>

        <div className="cctv-list-section">
          <div className="cctv-list-header">
            Registered Cameras
            <span>{cctvList.length} total</span>
          </div>
          <div className="cctv-list-scroll">
            {cctvList.length === 0 ? (
              <div className="cctv-node-row" style={{ color: '#64748b' }}>
                No registered cameras yet.
              </div>
            ) : (
              cctvList.map((cam) => (
                <div key={cam.cctvid} className="cctv-node-row">
                  <div className="cctv-node-info">
                    <span className={`cctv-dot ${cam.status === 'active' ? 'online' : 'offline'}`} />
                    <span className="cctv-node-id">CAM-{cam.cctvid}</span>
                    <span className="cctv-node-coords">
                      {Number(cam.latitude).toFixed(4)}, {Number(cam.longitude).toFixed(4)}
                    </span>
                  </div>
                  <div className="cctv-node-actions">
                    <button
                      type="button"
                      className="cctv-mini-btn"
                      onClick={() => handleToggleStatus(cam)}
                    >
                      {cam.status === 'active' ? 'Disable' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      className="cctv-mini-btn danger"
                      onClick={() => handleDeleteCctv(cam.cctvid)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      <section className="cctv-card">
        <div className="cctv-card-header">
          <div>
            <h2>Location Picker</h2>
            <p>Click anywhere on the map to place or move the camera pin.</p>
          </div>
          <span className={`cctv-pin-badge${markerPosition ? ' pinned' : ''}`}>
            {markerPosition ? `${markerPosition[0]}, ${markerPosition[1]}` : 'No pin placed'}
          </span>
        </div>

        <div className="cctv-map-wrap">
          <MapContainer center={[19.0760, 72.8777]} zoom={13} className="cctvpage-map">
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <LocationMarker />
          </MapContainer>
        </div>
      </section>

      <ToastContainer position="bottom-right" />
    </div>
  );
};

export default CCTVForm;
