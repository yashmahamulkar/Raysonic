import React, { useEffect, useState } from 'react';
import axios from 'axios';
import '../static/sketch.css';

const PRESETS = [
  {
    label: 'Male, ~30s • Dark Jacket',
    text: 'Male, ~30 years old, oval face, short black hair, light stubble, thin scar near left eyebrow, wearing dark jacket',
  },
  {
    label: 'Male, ~40s • Glasses',
    text: 'Male, ~40 years old, square jaw, receding hairline, thick mustache, rectangular glasses, collared shirt',
  },
  {
    label: 'Female, ~20s • Wavy Hair',
    text: 'Female, ~26 years old, round face, shoulder-length wavy dark hair, high cheekbones, small nose stud',
  },
];

const STYLE_OPTIONS = [
  { id: 'forensic_pencil', name: 'Pencil Sketch', desc: 'Graphite linework' },
  { id: 'charcoal', name: 'Charcoal', desc: 'High-contrast shading' },
  { id: 'photorealistic', name: 'ID Portrait', desc: 'Studio reference' },
];

const GENERATION_STAGES = [
  'Analyzing witness description...',
  'Composing facial structure...',
  'Rendering composite portrait...',
];

const PortraitIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
  </svg>
);

function GradioApp() {
  const [description, setDescription] = useState('');
  const [style, setStyle] = useState('forensic_pencil');
  const [imageSrc, setImageSrc] = useState('');
  const [error, setError] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [stageIndex, setStageIndex] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [cooldownSec, setCooldownSec] = useState(0);

  useEffect(() => {
    if (!isGenerating) {
      setStageIndex(0);
      setElapsedSec(0);
      return;
    }

    const elapsedTimer = setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);

    const t1 = setTimeout(() => setStageIndex(1), 900);
    const t2 = setTimeout(() => setStageIndex(2), 2600);

    return () => {
      clearInterval(elapsedTimer);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [isGenerating]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = setInterval(() => {
      setCooldownSec((s) => (s > 1 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSec]);

  const handleGenerate = async (e) => {
    if (e) e.preventDefault();
    setError('');
    if (!description.trim()) {
      setError('Please enter a witness description.');
      return;
    }
    if (cooldownSec > 0) return;

    setIsGenerating(true);
    try {
      const res = await axios.post('/api/composite-sketch', {
        description: description.trim(),
        style,
      });
      setImageSrc(res.data.image);
    } catch (err) {
      const status = err.response?.status;
      const detail = err.response?.data?.detail;
      if (status === 429) {
        setCooldownSec(45);
        setError('');
      } else {
        setError(typeof detail === 'string' ? detail : 'Failed to generate composite sketch.');
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const progressPercent = stageIndex === 0 ? 25 : stageIndex === 1 ? 60 : 88;

  return (
    <div className="sketch-page">
      <section className="sketch-card">
        <div className="sketch-card-top">
          <div className="sketch-header">
            <h2>Composite Sketch Studio</h2>
            <p>Create suspect identification portraits from witness descriptions.</p>
          </div>
        </div>

        <form className="sketch-form" onSubmit={handleGenerate}>
          <div className="sketch-field">
            <div className="sketch-label-row">
              <label className="sketch-label" htmlFor="sketch-description">
                Witness Description
              </label>
              <span className="sketch-char-count">{description.length} / 500</span>
            </div>
            <textarea
              id="sketch-description"
              className="sketch-textarea"
              maxLength={500}
              placeholder="Describe age, face shape, hair, eyes, facial hair, scars, glasses, clothing..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={isGenerating}
              required
            />
          </div>

          <div className="sketch-presets" aria-label="Sample witness descriptions">
            {PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className="sketch-preset-btn"
                disabled={isGenerating}
                onClick={() => setDescription(preset.text)}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="sketch-field">
            <span className="sketch-label" id="sketch-style-label">
              Rendering Style
            </span>
            <div className="sketch-style-grid" role="radiogroup" aria-labelledby="sketch-style-label">
              {STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={style === opt.id}
                  className={`sketch-style-option${style === opt.id ? ' active' : ''}`}
                  disabled={isGenerating}
                  onClick={() => setStyle(opt.id)}
                >
                  <span className="sketch-style-name">{opt.name}</span>
                  <span className="sketch-style-desc">{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {cooldownSec > 0 && (
            <div className="sketch-cooldown" role="status">
              <span>Cooldown active. Ready to generate again in <strong>{cooldownSec}s</strong>.</span>
            </div>
          )}

          {error && <div className="sketch-error" role="alert">{error}</div>}

          <button
            type="submit"
            className="sketch-submit-btn"
            disabled={isGenerating || cooldownSec > 0}
          >
            {isGenerating ? (
              <>
                <span className="sketch-spinner" aria-hidden="true" />
                <span>Generating Sketch ({elapsedSec}s)...</span>
              </>
            ) : cooldownSec > 0 ? (
              `Wait ${cooldownSec}s to Retry`
            ) : (
              'Generate Composite Sketch'
            )}
          </button>
        </form>
      </section>

      <section className="sketch-card">
        <div className="sketch-card-top">
          <div className="sketch-header">
            <h2>Portrait Preview</h2>
            <p>Review and export the generated identification sketch.</p>
          </div>
          {!isGenerating && imageSrc && (
            <div className="sketch-preview-actions-top">
              <button
                type="button"
                className="sketch-ghost-btn"
                onClick={() => setImageSrc('')}
              >
                Clear
              </button>
              <a href={imageSrc} download="composite-sketch.png" className="sketch-download-btn">
                Download PNG
              </a>
            </div>
          )}
        </div>

        <div className="sketch-preview-box" aria-busy={isGenerating}>
          {isGenerating ? (
            <div className="sketch-loading-stage" role="status" aria-live="polite">
              <div className="sketch-skeleton-frame">
                <span>Step {stageIndex + 1} of {GENERATION_STAGES.length}</span>
                <span>{GENERATION_STAGES[stageIndex]}</span>
              </div>
              <div className="sketch-progress-bar-track">
                <div
                  className="sketch-progress-bar-fill"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <div className="sketch-steps-list">
                {GENERATION_STAGES.map((label, idx) => {
                  const statusClass =
                    idx < stageIndex ? 'done' : idx === stageIndex ? 'active' : '';
                  return (
                    <div key={label} className={`sketch-step-item ${statusClass}`}>
                      <span className="sketch-step-dot" aria-hidden="true" />
                      <span>{label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : imageSrc ? (
            <img src={imageSrc} alt="Generated Forensic Composite Sketch" />
          ) : (
            <div className="sketch-placeholder">
              <div className="sketch-placeholder-icon">
                <PortraitIcon />
              </div>
              Enter a witness description and select a rendering style to generate a composite portrait.
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

export default GradioApp;
