/* ========================================================================
   scene.js — the animated background.

   A single canvas behind the interface showing the ground you are cutting
   through. Rock layers scroll upward at a speed taken from your real
   digging rate, so the world visibly moves faster as the drills improve,
   and the whole palette crossfades as you reach each new section.

   It reads from ENGINE but never writes, and it is purely decorative:
   if anything here fails the game is unaffected.
   ===================================================================== */

const SCENE = (() => {
  'use strict';

  const FPS = 30;
  const FRAME = 1000 / FPS;
  const VH = 2000;              // virtual height of one band cycle, px

  /* Each section gets its own ground. `glow` drives the pulsing veins. */
  const PALETTES = {
    bunker: { a: '#15160f', b: '#1f2118', vein: '#2e3225', mote: '#b0a98e', glow: 0.00 },
    rock:   { a: '#231a11', b: '#30241a', vein: '#4d3722', mote: '#c08a52', glow: 0.00 },
    ruin:   { a: '#1a1526', b: '#251d35', vein: '#6b45a8', mote: '#bf92ff', glow: 0.55 },
    mantle: { a: '#2a1410', b: '#3b1b12', vein: '#b33c1c', mote: '#ff8a52', glow: 0.75 },
    space:  { a: '#05070d', b: '#080b14', vein: '#2a3a56', mote: '#a8dcff', glow: 0.30 }
  };

  let cv = null, ctx = null, w = 0, h = 0, dpr = 1;
  let raf = null, lastFrame = 0, lastTime = 0;
  let scroll = 0, clock = 0;
  let bands = [], motes = [], stars = [];
  let reduced = false;

  /* deterministic pseudo-random so the ground looks the same each visit */
  function rnd(seed) {
    let x = Math.sin(seed * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  }

  /* Colours are kept as [r,g,b] numbers, never as strings: the live
     palette is blended every frame, and re-parsing our own output was
     the bug that made the whole canvas go blank. */
  function hex(h) {
    return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  }
  function mix(c1, c2, t) {
    return [c1[0] + (c2[0] - c1[0]) * t,
            c1[1] + (c2[1] - c1[1]) * t,
            c1[2] + (c2[2] - c1[2]) * t];
  }
  function css(c, alpha) {
    const s = 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0);
    return alpha == null ? s + ')' : s.replace('rgb(', 'rgba(') + ',' + alpha + ')';
  }
  function toPal(p) {
    return { a: hex(p.a), b: hex(p.b), vein: hex(p.vein), mote: hex(p.mote), glow: p.glow };
  }

  let pal = toPal(PALETTES.bunker);

  /* ---------------------------------------------------------------- */

  function build() {
    bands = [];
    let y = 0;
    let i = 0;
    while (y < VH) {
      const thickness = 14 + rnd(i + 1) * 70;
      bands.push({
        y: y,
        h: thickness,
        tone: rnd(i + 90),
        tilt: (rnd(i + 180) - 0.5) * 26,
        seam: rnd(i + 270) > 0.72
      });
      y += thickness;
      i++;
    }

    const area = Math.max(1, w * h);
    const moteCount = Math.min(90, Math.round(area / 26000));
    motes = [];
    for (let k = 0; k < moteCount; k++) {
      motes.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 0.5 + Math.random() * 1.7,
        v: 0.25 + Math.random() * 0.9,
        a: 0.15 + Math.random() * 0.5
      });
    }

    const starCount = Math.min(220, Math.round(area / 9000));
    stars = [];
    for (let k = 0; k < starCount; k++) {
      stars.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: Math.random() < 0.9 ? Math.random() * 0.9 + 0.2 : Math.random() * 1.7 + 0.9,
        a: 0.25 + Math.random() * 0.7,
        tw: Math.random() * 6.3
      });
    }
  }

  function resize() {
    if (!cv) return;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = window.innerWidth;
    h = window.innerHeight;
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    build();
  }

  /* ---------------------------------------------------------------- */

  /** Which ground are we in, and how fast is it going past? */
  function look() {
    let key = 'bunker';
    let speed = 0;
    try {
      const s = ENGINE.state();
      if (s.flags.cosmic || s.flags.ended) key = 'space';
      else if (s.flags.coreBreached || s.stage >= 4) key = 'mantle';
      else if (s.stage >= 3) key = 'ruin';
      else if (s.stage >= 2) key = 'rock';
      /* compress a rate that spans many orders of magnitude into a speed
         the eye can actually read */
      const rate = ENGINE.depthRate();
      if (rate > 0) speed = Math.min(70, Math.log10(1 + rate) * 17);
      if (key === 'bunker') speed = 0;
    } catch (e) { /* engine not ready yet */ }
    return { key: key, speed: speed };
  }

  function drawBands(off) {
    const first = Math.floor((scroll - h) / VH);
    const last = Math.ceil((scroll + h) / VH);
    for (let k = first; k <= last; k++) {
      const base = k * VH - scroll;
      for (const b of bands) {
        const y = base + b.y;
        if (y > h + 90 || y + b.h < -90) continue;
        ctx.fillStyle = css(mix(pal.a, pal.b, b.tone));
        ctx.beginPath();
        ctx.moveTo(-20, y + b.tilt);
        ctx.lineTo(w + 20, y - b.tilt);
        ctx.lineTo(w + 20, y - b.tilt + b.h);
        ctx.lineTo(-20, y + b.tilt + b.h);
        ctx.closePath();
        ctx.fill();
        if (b.seam) {
          ctx.strokeStyle = css(pal.vein);
          ctx.globalAlpha = 0.5;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(-20, y + b.tilt);
          ctx.lineTo(w + 20, y - b.tilt);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
    }
  }

  /** Veins that breathe at 0.31 Hz — the same figure the story keeps
      returning to. */
  function drawVeins() {
    if (pal.glow <= 0.01) return;
    const pulse = 0.45 + 0.55 * Math.sin(clock * 2 * Math.PI * 0.31);
    ctx.save();
    ctx.globalAlpha = pal.glow * pulse * 0.5;
    ctx.strokeStyle = css(pal.vein);
    ctx.lineWidth = 2;
    ctx.shadowBlur = 16;
    ctx.shadowColor = css(pal.mote);
    for (let i = 0; i < 4; i++) {
      const x = w * (0.12 + i * 0.25) + Math.sin(clock * 0.25 + i) * 30;
      ctx.beginPath();
      ctx.moveTo(x, -20);
      for (let y = -20; y < h + 20; y += 46) {
        ctx.lineTo(x + Math.sin((y + scroll) * 0.013 + i * 2) * 26, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMotes(dt, speed) {
    ctx.fillStyle = css(pal.mote);
    for (const m of motes) {
      /* grit rises past you because you are going down */
      m.y -= (m.v + speed * 0.35) * dt * 30;
      if (m.y < -6) { m.y = h + 6; m.x = Math.random() * w; }
      ctx.globalAlpha = m.a * 0.55;
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawStars() {
    for (const s of stars) {
      ctx.globalAlpha = s.a * (0.6 + 0.4 * Math.sin(clock * 1.2 + s.tw));
      ctx.fillStyle = s.r > 1 ? '#a8dcff' : '#cfe6f5';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawVignette() {
    /* a flat dim first: the scene is scenery, not the subject */
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.fillRect(0, 0, w, h);
    const g = ctx.createRadialGradient(w / 2, h * 0.42, Math.min(w, h) * 0.2,
      w / 2, h * 0.5, Math.max(w, h) * 0.8);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(0,0,0,0.8)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (now - lastFrame < FRAME) return;
    const dt = Math.min(0.12, (now - lastTime) / 1000) || 0;
    lastFrame = now;
    lastTime = now;
    if (document.visibilityState === 'hidden') return;
    render(dt);
  }

  function render(dt) {
    const l = look();
    const want = PALETTES[l.key] || PALETTES.bunker;

    /* ease the palette over so a new section arrives as a wash of colour
       rather than a hard cut */
    const target = toPal(want);
    const k = Math.min(1, dt * 0.7);
    pal.a = mix(pal.a, target.a, k);
    pal.b = mix(pal.b, target.b, k);
    pal.vein = mix(pal.vein, target.vein, k);
    pal.mote = mix(pal.mote, target.mote, k);
    pal.glow += (target.glow - pal.glow) * k;

    clock += dt;
    scroll += l.speed * dt * 30;
    if (scroll > 1e7) scroll = scroll % VH;

    ctx.fillStyle = css(pal.a);
    ctx.fillRect(0, 0, w, h);

    if (l.key === 'space') {
      drawStars();
      drawVeins();
    } else {
      drawBands();
      drawVeins();
      drawMotes(dt, l.speed);
    }
    drawVignette();
  }

  /* ---------------------------------------------------------------- */

  function start(canvas) {
    cv = canvas;
    if (!cv || !cv.getContext) return;
    ctx = cv.getContext('2d');
    if (!ctx) return;

    reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    resize();
    window.addEventListener('resize', resize);

    if (reduced) { render(0); return; }   // one still frame, no loop
    lastTime = performance.now();
    raf = requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', () => {
      lastTime = performance.now();       // do not jump after a hidden spell
    });
  }

  return {
    start: start,
    redraw: () => { if (ctx) render(0); },
    /* advance by a given number of seconds — used by the frame loop's
       sibling in tests, where requestAnimationFrame does not run */
    step: dt => { if (ctx) render(dt); },
    debug: () => ({ scroll: scroll, glow: pal.glow, a: pal.a.slice(), mote: pal.mote.slice() })
  };
})();
