import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { API_BASE_URL } from '../config';
import AuthLayout, { EyeIcon, LockIcon, MailIcon, PhoneIcon, UserIcon } from './AuthLayout';

const SignupForm = () => {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    confirmPassword: '',
    phonenumber: '',
  });

  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const validateForm = () => {
    const formErrors = {};
    if (!formData.username.trim()) {
      formErrors.username = 'Username is required';
    }
    if (!formData.email.trim()) {
      formErrors.email = 'Email is required';
    } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
      formErrors.email = 'Enter a valid email address';
    }
    if (!formData.password) {
      formErrors.password = 'Password is required';
    } else if (formData.password.length < 6) {
      formErrors.password = 'Password must be at least 6 characters';
    }
    if (formData.password !== formData.confirmPassword) {
      formErrors.confirmPassword = 'Passwords do not match';
    }
    if (!formData.phonenumber.trim()) {
      formErrors.phonenumber = 'Phone number is required';
    }

    setErrors(formErrors);
    return Object.keys(formErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMessage('');
    setIsSuccess(false);

    if (!validateForm()) return;

    setIsSubmitting(true);
    try {
      const formDataToSend = new URLSearchParams();
      for (const [key, value] of Object.entries(formData)) {
        formDataToSend.append(key, value);
      }

      const response = await fetch(`${API_BASE_URL}/signup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: formDataToSend.toString(),
      });

      const result = await response.json();

      if (response.ok) {
        setIsSuccess(true);
        setMessage(result.message || 'Account created! Redirecting to login...');
        setTimeout(() => {
          navigate('/login');
        }, 1500);
      } else {
        setIsSuccess(false);
        setMessage(result.message || 'Signup failed. Please review your details.');
        setErrors(result.errors || {});
      }
    } catch (error) {
      setIsSuccess(false);
      setMessage('Network error. Please try again later.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout>
      <div className="auth-card-header">
        <h2>Create your account</h2>
      </div>

      <nav className="auth-tabs" aria-label="Authentication mode">
        <Link to="/login" className="auth-tab">
          Sign In
        </Link>
        <Link to="/signup" className="auth-tab active" aria-current="page">
          Create Account
        </Link>
      </nav>

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        {message && (
          <div className={`auth-alert ${isSuccess ? 'success' : 'error'}`} role="alert">
            {message}
          </div>
        )}

        <div className="auth-field">
          <label className="auth-label" htmlFor="signup-username">
            Username
          </label>
          <div className="auth-input-wrap">
            <span className="auth-input-icon">
              <UserIcon />
            </span>
            <input
              id="signup-username"
              type="text"
              name="username"
              autoComplete="username"
              placeholder="johndoe"
              className="auth-input with-icon"
              value={formData.username}
              onChange={handleChange}
              aria-invalid={Boolean(errors.username)}
              required
            />
          </div>
          {errors.username && <p className="auth-field-error">{errors.username}</p>}
        </div>

        <div className="auth-field">
          <label className="auth-label" htmlFor="signup-email">
            Email
          </label>
          <div className="auth-input-wrap">
            <span className="auth-input-icon">
              <MailIcon />
            </span>
            <input
              id="signup-email"
              type="email"
              name="email"
              autoComplete="email"
              placeholder="operator@raysonic.ai"
              className="auth-input with-icon"
              value={formData.email}
              onChange={handleChange}
              aria-invalid={Boolean(errors.email)}
              required
            />
          </div>
          {errors.email && <p className="auth-field-error">{errors.email}</p>}
        </div>

        <div className="auth-field">
          <label className="auth-label" htmlFor="signup-phone">
            Phone
          </label>
          <div className="auth-input-wrap">
            <span className="auth-input-icon">
              <PhoneIcon />
            </span>
            <input
              id="signup-phone"
              type="tel"
              name="phonenumber"
              autoComplete="tel"
              placeholder="+91 9876543210"
              className="auth-input with-icon"
              value={formData.phonenumber}
              onChange={handleChange}
              aria-invalid={Boolean(errors.phonenumber)}
              required
            />
          </div>
          {errors.phonenumber && <p className="auth-field-error">{errors.phonenumber}</p>}
        </div>

        <div className="auth-field">
          <label className="auth-label" htmlFor="signup-password">
            Password
          </label>
          <div className="auth-input-wrap">
            <span className="auth-input-icon">
              <LockIcon />
            </span>
            <input
              id="signup-password"
              type={showPassword ? 'text' : 'password'}
              name="password"
              autoComplete="new-password"
              placeholder="Minimum 6 characters"
              className="auth-input with-icon has-toggle"
              value={formData.password}
              onChange={handleChange}
              aria-invalid={Boolean(errors.password)}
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
          {errors.password && <p className="auth-field-error">{errors.password}</p>}
        </div>

        <div className="auth-field">
          <label className="auth-label" htmlFor="signup-confirm-password">
            Confirm Password
          </label>
          <div className="auth-input-wrap">
            <span className="auth-input-icon">
              <LockIcon />
            </span>
            <input
              id="signup-confirm-password"
              type={showConfirmPassword ? 'text' : 'password'}
              name="confirmPassword"
              autoComplete="new-password"
              placeholder="Re-enter your password"
              className="auth-input with-icon has-toggle"
              value={formData.confirmPassword}
              onChange={handleChange}
              aria-invalid={Boolean(errors.confirmPassword)}
              required
            />
            <button
              type="button"
              className="auth-toggle-btn"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
            >
              <EyeIcon open={showConfirmPassword} />
            </button>
          </div>
          {errors.confirmPassword && <p className="auth-field-error">{errors.confirmPassword}</p>}
        </div>

        <button type="submit" className="auth-submit-btn" disabled={isSubmitting}>
          {isSubmitting ? 'Creating account...' : 'Create Account'}
        </button>
      </form>
    </AuthLayout>
  );
};

export default SignupForm;
