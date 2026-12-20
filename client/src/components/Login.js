import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Link, useNavigate } from 'react-router-dom';
import AuthLayout, { EyeIcon, LockIcon, MailIcon } from './AuthLayout';

const LoginForm = ({ onLogin }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const username = localStorage.getItem('username') || sessionStorage.getItem('username');
    const token = localStorage.getItem('token') || sessionStorage.getItem('token');
    if (username && token) {
      axios
        .get('/api/verify-token', { headers: { Authorization: `Bearer ${token}` } })
        .then((response) => {
          if (response.data.status === 'valid') {
            axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
            onLogin(response.data.username || username);
            navigate('/homepage');
          }
        })
        .catch(() => {
          localStorage.removeItem('username');
          localStorage.removeItem('token');
          sessionStorage.removeItem('username');
          sessionStorage.removeItem('token');
          delete axios.defaults.headers.common['Authorization'];
        });
    }
  }, [navigate, onLogin]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    setIsSubmitting(true);
    try {
      const response = await axios.post('/api/login', { email, password });
      if (response.data.status === 'success') {
        const { username, token } = response.data;
        if (rememberMe) {
          localStorage.setItem('username', username);
          localStorage.setItem('token', token);
        } else {
          sessionStorage.setItem('username', username);
          sessionStorage.setItem('token', token);
        }
        axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
        onLogin(username);
        navigate('/homepage');
      } else {
        setErrorMessage(response.data.message || 'Invalid email or password.');
      }
    } catch (error) {
      const detail = error.response?.data?.detail;
      let msg = 'Login failed. Please check your credentials.';
      if (typeof detail === 'string') {
        msg = detail;
      } else if (Array.isArray(detail) && detail.length > 0) {
        msg = detail.map((d) => d?.msg || String(d)).join(', ');
      } else if (error.response?.data?.message) {
        msg = error.response.data.message;
      }
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      <div className="auth-card-header">
        <h2>Sign in</h2>
      </div>

      <nav className="auth-tabs" aria-label="Authentication mode">
        <Link to="/login" className="auth-tab active" aria-current="page">
          Sign In
        </Link>
        <Link to="/signup" className="auth-tab">
          Create Account
        </Link>
      </nav>

      <form className="auth-form" onSubmit={handleLogin} noValidate>
        {errorMessage && (
          <div className="auth-alert error" role="alert">
            {errorMessage}
          </div>
        )}

        <div className="auth-field">
          <label className="auth-label" htmlFor="login-email">
            Email
          </label>
          <div className="auth-input-wrap">
            <span className="auth-input-icon">
              <MailIcon />
            </span>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              placeholder="operator@raysonic.ai"
              className="auth-input with-icon"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="auth-field">
          <label className="auth-label" htmlFor="login-password">
            Password
          </label>
          <div className="auth-input-wrap">
            <span className="auth-input-icon">
              <LockIcon />
            </span>
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              className="auth-input with-icon has-toggle"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button
              type="button"
              className="auth-toggle-btn"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              <EyeIcon open={showPassword} />
            </button>
          </div>
        </div>

        <div className="auth-meta-row">
          <label className="auth-checkbox-label">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
            />
            Keep me signed in
          </label>
        </div>

        <button type="submit" className="auth-submit-btn" disabled={isSubmitting}>
          {isSubmitting ? 'Signing in...' : 'Sign In'}
        </button>
      </form>
    </AuthLayout>
  );
};

export default LoginForm;
