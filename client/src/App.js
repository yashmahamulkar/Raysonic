import React, { useState } from 'react';
import { BrowserRouter as Router, Route, Routes, Navigate } from 'react-router-dom';
import Navbar from './components/Navbar';
import './App.css';
import Dashboard3 from './components/Dashboard3';
import '@fortawesome/fontawesome-free/css/all.min.css';
import Monitor from './components/Monitor';
import LoginForm from './components/Login'; // Ensure this path is correct
import SignupForm from './components/Signup'; // Import the Signup form
import Topbar from './components/Topbar';
import GradioApp from './components/GradioApp'; // Import the GradioApp component
import CctvForm from './components/CctvPage';
import MapsComponent from './components/MapsComponent'; // Import the Maps component
import PoliceStationsMap from './components/Policestationmap';
import LandingPage from './components/LandingPage';
function AppShell({ username, onLogout, mobileNavOpen, setMobileNavOpen, children }) {
  return (
    <div className="box">
      {mobileNavOpen && (
        <button
          type="button"
          className="mobile-nav-backdrop"
          aria-label="Close navigation menu"
          onClick={() => setMobileNavOpen(false)}
        />
      )}
      <div className={`box_left ${mobileNavOpen ? 'open' : ''}`}>
        <Navbar
          onLogout={onLogout}
          username={username}
          onNavigate={() => setMobileNavOpen(false)}
        />
      </div>
      <div className="box_right" id="box_rightid">
        <Topbar onToggleMenu={() => setMobileNavOpen((prev) => !prev)} isMenuOpen={mobileNavOpen} />
        {children}
      </div>
    </div>
  );
}

function App() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [username, setUsername] = useState(''); // Store username here
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const handleLogin = (username) => {
    setIsAuthenticated(true); // Set authentication status to true
    setUsername(username);    // Store the username
  };

  const handleLogout = () => {
    localStorage.removeItem('username');
    localStorage.removeItem('token');
    sessionStorage.removeItem('username');
    sessionStorage.removeItem('token');
    setIsAuthenticated(false); // Set authentication status to false
    setUsername(''); // Clear the username on logout
    setMobileNavOpen(false);
  };

  return (
    <Router>
      <Routes>
        {/* Route for login */}
        <Route
          path="/login"
          element={!isAuthenticated ? <LoginForm onLogin={handleLogin} /> : <Navigate to="/homepage" />}
        />

        {/* Route for signup */}
        <Route
          path="/signup"
          element={!isAuthenticated ? <SignupForm /> : <Navigate to="/homepage" />}
        />
  
        {/* Protected routes */}
        <Route
          path="/homepage"
          element={isAuthenticated ? (
            <AppShell
              username={username}
              onLogout={handleLogout}
              mobileNavOpen={mobileNavOpen}
              setMobileNavOpen={setMobileNavOpen}
            >
              <Dashboard3 />
            </AppShell>
          ) : (
            <Navigate to="/login" />
          )}
        />

        <Route
          path="/monitor"
          element={isAuthenticated ? (
            <AppShell
              username={username}
              onLogout={handleLogout}
              mobileNavOpen={mobileNavOpen}
              setMobileNavOpen={setMobileNavOpen}
            >
              <Monitor />
            </AppShell>
          ) : (
            <Navigate to="/login" />
          )}
        />

        <Route
          path="/location"
          element={isAuthenticated ? (
            <AppShell
              username={username}
              onLogout={handleLogout}
              mobileNavOpen={mobileNavOpen}
              setMobileNavOpen={setMobileNavOpen}
            >
              <MapsComponent />
            </AppShell>
          ) : (
            <Navigate to="/login" />
          )}
        />

        {/* Route for Gradio app */}
        <Route
          path="/gradio"
          element={isAuthenticated ? (
            <AppShell
              username={username}
              onLogout={handleLogout}
              mobileNavOpen={mobileNavOpen}
              setMobileNavOpen={setMobileNavOpen}
            >
              <GradioApp />
            </AppShell>
          ) : (
            <Navigate to="/login" />
          )}
        />

        <Route
          path="/cctvpage"
          element={isAuthenticated ? (
            <AppShell
              username={username}
              onLogout={handleLogout}
              mobileNavOpen={mobileNavOpen}
              setMobileNavOpen={setMobileNavOpen}
            >
              <CctvForm />
            </AppShell>
          ) : (
            <Navigate to="/login" />
          )}
        />
        

        {/* Landing page */}
        <Route
          path="/"
          element={!isAuthenticated ? <LandingPage /> : <Navigate to="/homepage" />}
        />
      </Routes>
    </Router>
  );
}

export default App;
