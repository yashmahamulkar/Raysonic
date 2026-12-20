import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import '../static/landing.css';

const FEED = '/landing/photo-f75772454';
const SKETCH = '/landing/sketch-face.jpg';
const PROMPT = 'Man, about 30. Long dark hair, light stubble, narrow dark eyes, grey hooded sweatshirt.';

// People in the street photo, as % of the full 1280x962 image
const PEOPLE = [
  { sex: 'male', conf: 94, x: 39.8, y: 71.0, w: 3.6, h: 13.3, label: true },
  { sex: 'female', conf: 81, x: 44.2, y: 71.8, w: 3.5, h: 12.4, label: true, wideOnly: true },
  { sex: 'female', conf: 91, x: 51.4, y: 73.1, w: 2.4, h: 8.2, label: true },
  { sex: 'male', conf: 88, x: 49.5, y: 70.1, w: 1.7, h: 5.7 },
  { sex: 'male', conf: 86, x: 57.7, y: 72.2, w: 1.7, h: 6.6 },
];

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now.toLocaleTimeString('en-GB', { hour12: false });
}

// Feature 1: live male / female detection drawn over the camera frame
function DetectionFeed() {
  const clock = useClock();
  return (
    <div className="rs-feed" role="img" aria-label="Night street camera view with each person boxed and labelled male or female">
      <div className="rs-feed-layer">
        <img
          src={`${FEED}.webp`}
          srcSet={`${FEED}-960.webp 960w, ${FEED}.webp 1280w`}
          sizes="(max-width: 900px) 170vw, 95vw"
          width="1280"
          height="962"
          alt=""
          fetchpriority="high"
        />
        {PEOPLE.map((p, i) => (
          <div
            key={i}
            className={`rs-box rs-box--${p.sex}${p.wideOnly ? ' rs-box--wide-label' : ''}`}
            style={{ left: `${p.x}%`, top: `${p.y}%`, width: `${p.w}%`, height: `${p.h}%`, animationDelay: `${0.9 + i * 0.18}s` }}
            aria-hidden="true"
          >
            {p.label && <b>{p.sex === 'male' ? 'Male' : 'Female'} {p.conf}%</b>}
          </div>
        ))}
      </div>
      <div className="rs-scan" aria-hidden="true" />
      <div className="rs-hud" aria-hidden="true">
        <span><i className="rs-rec" /> CAM-15 · Seawoods</span>
        <span>{clock}</span>
      </div>
      <div className="rs-count" aria-hidden="true">
        <span><i className="rs-swatch rs-swatch--male" /> Male 3</span>
        <span><i className="rs-swatch rs-swatch--female" /> Female 2</span>
      </div>
    </div>
  );
}

// Feature 2: prompt typed, pixels generated, portrait resolved; loops while on screen
function SketchStudio() {
  const canvasRef = useRef(null);
  const rootRef = useRef(null);
  const [typed, setTyped] = useState('');
  const [stage, setStage] = useState('Waiting for description');
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const size = canvas.width;
    const img = new Image();
    img.src = SKETCH;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timers = [];
    let raf = 0;
    let visible = false;
    let running = false;

    const at = (ms, fn) => timers.push(setTimeout(fn, ms));
    const clearAll = () => { timers.forEach(clearTimeout); timers.length = 0; cancelAnimationFrame(raf); };

    const blank = () => { ctx.fillStyle = '#0c1424'; ctx.fillRect(0, 0, size, size); };
    const pixelate = (cells) => {
      // Draw the portrait at a low resolution, then scale it up without smoothing
      const off = document.createElement('canvas');
      off.width = cells; off.height = cells;
      off.getContext('2d').drawImage(img, 0, 0, cells, cells);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, 0, 0, size, size);
    };
    const noise = () => {
      const cells = 24;
      const c = size / cells;
      for (let y = 0; y < cells; y += 1) {
        for (let x = 0; x < cells; x += 1) {
          const v = 30 + Math.floor(Math.random() * 120);
          ctx.fillStyle = `rgb(${v * 0.55},${v * 0.75},${v})`;
          ctx.fillRect(x * c, y * c, c - 1, c - 1);
        }
      }
    };

    const showFinal = () => {
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(img, 0, 0, size, size);
      setTyped(PROMPT);
      setStage('Portrait ready');
      setProgress(100);
    };

    const cycle = () => {
      if (!visible) { running = false; return; }
      running = true;
      blank();
      setTyped('');
      setProgress(0);
      setStage('Reading description');
      // 1. Type the prompt
      for (let i = 1; i <= PROMPT.length; i += 1) at(i * 28, () => setTyped(PROMPT.slice(0, i)));
      const t0 = PROMPT.length * 28 + 300;
      // 2. Noise pixels while generating
      at(t0, () => {
        setStage('Generating pixels');
        const start = performance.now();
        const loop = (now) => {
          if (now - start > 1100) return;
          noise();
          setProgress(Math.min(45, ((now - start) / 1100) * 45));
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      });
      // 3. Resolve the portrait from coarse to fine
      [8, 14, 24, 40, 72, 128].forEach((cells, i) => {
        at(t0 + 1200 + i * 260, () => {
          setStage('Refining portrait');
          pixelate(cells);
          setProgress(45 + ((i + 1) / 6) * 50);
        });
      });
      // 4. Full image, hold, then restart
      at(t0 + 1200 + 6 * 260, showFinal);
      at(t0 + 1200 + 6 * 260 + 3200, cycle);
    };

    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible && !running) { clearAll(); cycle(); }
    }, { threshold: 0.35 });

    img.onload = () => {
      if (reduce) { showFinal(); return; }
      blank();
      io.observe(rootRef.current);
    };

    return () => { clearAll(); io.disconnect(); };
  }, []);

  const done = progress >= 100;

  return (
    <div className="rs-studio" ref={rootRef} role="img" aria-label="A witness description being turned into a pencil sketch portrait">
      <div className="rs-studio-bar" aria-hidden="true">
        <span className="rs-dots"><i /><i /><i /></span>
        <span>Sketch studio</span>
      </div>
      <div className="rs-studio-body" aria-hidden="true">
        <div className="rs-prompt">
          <span className="rs-prompt-k">Witness description</span>
          <p>{typed}<i className="rs-caret" /></p>
          <div className="rs-prompt-foot">
            <span className="rs-tag">Forensic pencil</span>
            <span className={`rs-go ${done ? 'is-done' : ''}`}>{done ? 'Done' : 'Generate'}</span>
          </div>
        </div>
        <div className="rs-canvas">
          <canvas ref={canvasRef} width="640" height="640" />
          <div className="rs-canvas-foot">
            <span>{stage}</span>
            <div className="rs-progress"><i style={{ width: `${progress}%` }} /></div>
          </div>
        </div>
      </div>
    </div>
  );
}

function LandingPage() {
  const go = (e, id) => {
    e.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="rs">
      <a className="rs-skip" href="#main">Skip to content</a>
      <header className="rs-nav">
        <div className="rs-wrap rs-nav-row">
          <Link to="/" className="rs-brand" aria-label="Raysonic home">
            <img className="rs-logo" src="/landing/raysonic-logo-light.png" width="718" height="164" alt="Raysonics" />
          </Link>
          <nav className="rs-nav-links" aria-label="Main">
            <a href="#detection" onClick={(e) => go(e, 'detection')}>Detection</a>
            <a href="#sketch" onClick={(e) => go(e, 'sketch')}>AI sketch</a>
          </nav>
          <div className="rs-nav-cta">
            <Link to="/login" className="rs-link">Log in</Link>
            <Link to="/signup" className="rs-btn rs-btn--solid">Try now</Link>
          </div>
        </div>
      </header>

      <main id="main">
        {/* 1. Hero + detection */}
        <section id="detection" className="rs-hero" aria-labelledby="rs-h1">
          <div className="rs-wrap">
            <div className="rs-hero-copy rs-enter">
              <h1 id="rs-h1">AI CCTV for women's safety</h1>
              <p className="rs-lead">Every person in frame, boxed and labelled male or female in real time.</p>
              <div className="rs-cta">
                <Link to="/signup" className="rs-btn rs-btn--solid rs-btn--lg">Try now</Link>
              </div>
            </div>
            <div className="rs-enter rs-enter--late">
              <DetectionFeed />
            </div>
          </div>
        </section>

        {/* 2. AI sketch */}
        <section id="sketch" className="rs-sec" aria-labelledby="rs-sketch-h">
          <div className="rs-wrap rs-split">
            <div className="rs-split-copy">
              <h2 id="rs-sketch-h">Suspect sketches from a witness's words</h2>
              <p>Type what the witness saw. Raysonic draws the portrait in seconds.</p>
            </div>
            <SketchStudio />
          </div>
        </section>

        {/* 3. Close */}
        <section className="rs-close" aria-labelledby="rs-close-h">
          <div className="rs-wrap">
            <h2 id="rs-close-h">Every camera, one screen</h2>
            <div className="rs-cta rs-cta--center">
              <Link to="/signup" className="rs-btn rs-btn--solid rs-btn--lg">Try now</Link>
            </div>
          </div>
          <footer className="rs-wrap rs-foot">
            <Link to="/" className="rs-brand" aria-label="Raysonic home"><img className="rs-logo" src="/landing/raysonic-logo-light.png" width="718" height="164" alt="Raysonics" /></Link>
            <span>© {new Date().getFullYear()} Raysonic</span>
          </footer>
        </section>
      </main>
    </div>
  );
}

export default LandingPage;
