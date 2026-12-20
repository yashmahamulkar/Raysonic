import React, { useEffect, useRef } from 'react';

/**
 * Abstract 3D AI surveillance perception canvas inspired by autonomous perception engines.
 * Renders a perspective dotted grid, flowing particle waves, curved light ribbons,
 * luminous human perception silhouettes, and restrained blue/red 3D detection boundaries.
 */
function HeroPerceptionCanvas() {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let rafId = null;

    const isCompact = () => width < 640;

    // Perception actors in normalized perspective space (x: -1.1..1.1, z: 0.15..1.0)
    const actors = [
      { x: -0.04, z: 0.42, speed: 0.032, phase: 0.2, state: 'tracked' }, // central electric-blue box
      { x: 0.42, z: 0.78, speed: 0.022, phase: 2.1, state: 'alert' },   // distant restrained red box
      { x: -0.52, z: 0.62, speed: 0.026, phase: 1.4, state: 'ambient' },
      { x: 0.24, z: 0.32, speed: 0.035, phase: 3.7, state: 'ambient' },
      { x: -0.30, z: 0.86, speed: 0.019, phase: 4.9, state: 'ambient' },
    ];

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(300, Math.floor(rect.width));
      height = Math.max(260, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const project = (nx, nz, ny = 0) => {
      const horizonY = height * 0.24;
      const groundH = height * 0.74;
      const depthScale = 1 / (0.45 + nz * 1.65);
      const sx = width * 0.5 + nx * width * 0.46 * depthScale;
      const sy = horizonY + groundH * (1 - nz * 0.78) - ny * height * 0.38 * depthScale;
      return { x: sx, y: sy, scale: depthScale };
    };

    const drawBackgroundGlow = () => {
      const grad = ctx.createRadialGradient(
        width * 0.52,
        height * 0.46,
        10,
        width * 0.52,
        height * 0.46,
        width * 0.6
      );
      grad.addColorStop(0, 'rgba(22, 119, 255, 0.20)');
      grad.addColorStop(0.45, 'rgba(54, 165, 255, 0.07)');
      grad.addColorStop(1, 'rgba(5, 13, 26, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    };

    const drawDottedGrid = (t) => {
      const cols = isCompact() ? 14 : 22;
      const rows = isCompact() ? 10 : 15;
      const scanZ = (t * 0.18) % 1;

      for (let r = 0; r <= rows; r += 1) {
        const nz = 0.08 + (r / rows) * 0.9;
        const distToScan = Math.abs(nz - scanZ);
        const scanBoost = distToScan < 0.08 ? (1 - distToScan / 0.08) * 0.55 : 0;

        for (let c = -cols / 2; c <= cols / 2; c += 1) {
          const nx = (c / (cols / 2)) * 1.15;
          const p = project(nx, nz, 0);
          const alpha = (0.14 + (1 - nz) * 0.28 + scanBoost) * 0.85;
          const radius = Math.max(0.8, 1.8 * p.scale + scanBoost * 1.1);

          ctx.beginPath();
          ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
          ctx.fillStyle =
            scanBoost > 0.15
              ? `rgba(81, 216, 255, ${Math.min(0.85, alpha)})`
              : `rgba(54, 165, 255, ${alpha})`;
          ctx.fill();
        }
      }
    };

    const drawLightRibbons = (t) => {
      const ribbonCount = 3;
      for (let i = 0; i < ribbonCount; i += 1) {
        ctx.beginPath();
        const baseY = height * (0.34 + i * 0.14);
        const amp = 18 + i * 9;
        const speed = 0.55 + i * 0.18;
        for (let x = 0; x <= width; x += 14) {
          const normX = x / width;
          const y =
            baseY +
            Math.sin(normX * 4.2 + t * speed + i) * amp +
            Math.cos(normX * 2.1 - t * 0.4) * 10;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        const grad = ctx.createLinearGradient(0, baseY, width, baseY);
        grad.addColorStop(0, 'rgba(22, 119, 255, 0)');
        grad.addColorStop(0.35, 'rgba(54, 165, 255, 0.22)');
        grad.addColorStop(0.65, 'rgba(81, 216, 255, 0.28)');
        grad.addColorStop(1, 'rgba(22, 119, 255, 0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    };

    const drawParticleWaves = (t) => {
      const count = isCompact() ? 28 : 56;
      for (let i = 0; i < count; i += 1) {
        const u = i / count;
        const x = ((u * 1.15 + t * 0.025) % 1.1) * width - width * 0.05;
        const waveY =
          height * 0.48 +
          Math.sin(u * 10 + t * 0.9) * (height * 0.09) +
          Math.cos(u * 17 - t * 0.6) * 12;
        const alpha = 0.18 + 0.35 * Math.sin(u * Math.PI);
        ctx.beginPath();
        ctx.arc(x, waveY, 1.3 + (i % 3) * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = i % 4 === 0 ? `rgba(81, 216, 255, ${alpha})` : `rgba(54, 165, 255, ${alpha})`;
        ctx.fill();
      }
    };

    const drawSilhouetteAndBox = (actor, t) => {
      const nz = ((actor.z + t * actor.speed) % 0.78) + 0.16;
      const p = project(actor.x, nz, 0);
      const h = 115 * p.scale;
      const w = 36 * p.scale;
      const stride = Math.sin(t * 3.1 + actor.phase) * (5.5 * p.scale);

      // Subtle movement trail on ground
      const trailGrad = ctx.createLinearGradient(p.x, p.y, p.x, p.y + 34 * p.scale);
      const trailColor =
        actor.state === 'alert'
          ? 'rgba(239, 68, 68, 0.32)'
          : actor.state === 'tracked'
          ? 'rgba(81, 216, 255, 0.38)'
          : 'rgba(54, 165, 255, 0.18)';
      trailGrad.addColorStop(0, trailColor);
      trailGrad.addColorStop(1, 'rgba(5, 13, 26, 0)');
      ctx.strokeStyle = trailGrad;
      ctx.lineWidth = Math.max(1, 2 * p.scale);
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x, p.y + 34 * p.scale);
      ctx.stroke();

      // Ground ring
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, w * 0.58, w * 0.2, 0, 0, Math.PI * 2);
      ctx.strokeStyle =
        actor.state === 'alert'
          ? 'rgba(239, 68, 68, 0.55)'
          : actor.state === 'tracked'
          ? 'rgba(81, 216, 255, 0.65)'
          : 'rgba(54, 165, 255, 0.25)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Luminous human perception silhouette
      ctx.save();
      const bodyGrad = ctx.createLinearGradient(p.x, p.y - h, p.x, p.y);
      if (actor.state === 'alert') {
        bodyGrad.addColorStop(0, 'rgba(248, 250, 252, 0.92)');
        bodyGrad.addColorStop(0.55, 'rgba(239, 68, 68, 0.72)');
        bodyGrad.addColorStop(1, 'rgba(239, 68, 68, 0.18)');
      } else if (actor.state === 'tracked') {
        bodyGrad.addColorStop(0, 'rgba(248, 250, 252, 0.96)');
        bodyGrad.addColorStop(0.5, 'rgba(81, 216, 255, 0.82)');
        bodyGrad.addColorStop(1, 'rgba(22, 119, 255, 0.22)');
      } else {
        bodyGrad.addColorStop(0, 'rgba(226, 240, 255, 0.72)');
        bodyGrad.addColorStop(1, 'rgba(54, 165, 255, 0.14)');
      }

      ctx.fillStyle = bodyGrad;

      // Head
      const headR = Math.max(2.6, 6.2 * p.scale);
      ctx.beginPath();
      ctx.arc(p.x, p.y - h + headR, headR, 0, Math.PI * 2);
      ctx.fill();

      // Torso
      const torsoTop = p.y - h + headR * 2.25;
      const torsoBot = p.y - h * 0.44;
      const shoulderW = w * 0.36;
      const hipW = w * 0.22;
      ctx.beginPath();
      ctx.moveTo(p.x - shoulderW, torsoTop);
      ctx.lineTo(p.x + shoulderW, torsoTop);
      ctx.lineTo(p.x + hipW, torsoBot);
      ctx.lineTo(p.x - hipW, torsoBot);
      ctx.closePath();
      ctx.fill();

      // Legs
      ctx.lineCap = 'round';
      ctx.strokeStyle = bodyGrad;
      ctx.lineWidth = Math.max(1.8, 4.2 * p.scale);
      ctx.beginPath();
      ctx.moveTo(p.x - hipW * 0.55, torsoBot);
      ctx.lineTo(p.x - hipW * 0.65 - stride * 0.5, p.y - 2);
      ctx.moveTo(p.x + hipW * 0.55, torsoBot);
      ctx.lineTo(p.x + hipW * 0.65 + stride * 0.5, p.y - 2);
      ctx.stroke();
      ctx.restore();

      // 3D detection boundary for primary tracked & distant alert actors
      if (actor.state === 'tracked' || actor.state === 'alert') {
        const bx = p.x - w * 0.62;
        const by = p.y - h - 6 * p.scale;
        const bw = w * 1.24;
        const bh = h + 10 * p.scale;
        const pulse = 0.72 + Math.sin(t * 2.4 + actor.phase) * 0.18;
        const strokeClr =
          actor.state === 'alert'
            ? `rgba(239, 68, 68, ${pulse})`
            : `rgba(81, 216, 255, ${pulse})`;

        ctx.save();
        ctx.strokeStyle = strokeClr;
        ctx.lineWidth = actor.state === 'tracked' ? 1.6 : 1.3;
        ctx.shadowColor = actor.state === 'alert' ? '#EF4444' : '#36A5FF';
        ctx.shadowBlur = actor.state === 'tracked' ? 12 : 8;
        ctx.strokeRect(bx, by, bw, bh);

        // Subtle depth back-plane offset for 3D FSD box feel
        const dx = 6 * p.scale;
        const dy = -5 * p.scale;
        ctx.globalAlpha = 0.32;
        ctx.strokeRect(bx + dx, by + dy, bw, bh);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + dx, by + dy);
        ctx.moveTo(bx + bw, by);
        ctx.lineTo(bx + bw + dx, by + dy);
        ctx.moveTo(bx + bw, by + bh);
        ctx.lineTo(bx + bw + dx, by + bh + dy);
        ctx.stroke();
        ctx.restore();
      }
    };

    const renderFrame = (timeMs) => {
      const t = prefersReducedMotion ? 1.2 : timeMs * 0.001;
      ctx.clearRect(0, 0, width, height);

      drawBackgroundGlow();
      drawDottedGrid(t);
      drawLightRibbons(t);
      drawParticleWaves(t);

      // Draw far-to-near so perspective overlap is natural
      const sorted = [...actors].sort((a, b) => {
        const za = ((a.z + t * a.speed) % 0.78) + 0.16;
        const zb = ((b.z + t * b.speed) % 0.78) + 0.16;
        return zb - za;
      });
      sorted.forEach((actor) => drawSilhouetteAndBox(actor, t));

      // Soft edge vignette so canvas melts seamlessly into #050D1A
      const vig = ctx.createRadialGradient(
        width * 0.52,
        height * 0.5,
        width * 0.18,
        width * 0.52,
        height * 0.5,
        width * 0.62
      );
      vig.addColorStop(0, 'rgba(5, 13, 26, 0)');
      vig.addColorStop(1, 'rgba(5, 13, 26, 0.92)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);

      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    resize();
    window.addEventListener('resize', resize);
    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.removeEventListener('resize', resize);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return (
    <div className="sw-hero-canvas-wrap" aria-hidden="true">
      <canvas ref={canvasRef} className="sw-hero-canvas" />
    </div>
  );
}

export default HeroPerceptionCanvas;
