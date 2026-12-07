/* ACC-Tracker background: starfield with nebulae (same as Cashfull), parallax on page scroll, warp when a company finishes. */
(function () {
  'use strict';
  // ธีมอื่น (ขาวเงิน / ทอง) ไม่มีพื้นหลังอวกาศ: ไม่วาด ไม่กินแบต
  if (document.documentElement.getAttribute('data-theme')) return;
  const cv = document.getElementById('space'); if (!cv) return;
  const ctx = cv.getContext('2d');
  const RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scrollY = () => window.scrollY || document.documentElement.scrollTop || 0;
  let W = 0, H = 0, DPR = 1, stars = [], neb = null, shoot = null, nextShoot = 0;
  let warp = null;
  window.ACCSpace = { warp: (ms) => { if (RM) return; warp = { t0: performance.now(), d: ms || 1000 }; requestAnimationFrame(draw); } };
  const LAYERS = [ // count per 100k px², radius, parallax, drift
    { n: 48, r: [0.4, 0.8], p: 0.04, d: 0.006, a: 0.55 },
    { n: 22, r: [0.7, 1.2], p: 0.12, d: 0.012, a: 0.75 },
    { n: 7, r: [1.1, 1.9], p: 0.28, d: 0.022, a: 0.95 }
  ];
  const TINTS = ['#FFFFFF', '#FFFFFF', '#FFFFFF', '#CFE0FF', '#BFF5DE', '#FFE6C7'];
  let seed = 20261129; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  function nebulae() {
    const c = document.createElement('canvas'); c.width = W * DPR; c.height = H * 1.6 * DPR;
    const g = c.getContext('2d'); g.scale(DPR, DPR);
    const blob = (x, y, r, col, a) => {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, hexA(col, a)); gr.addColorStop(0.5, hexA(col, a * 0.35)); gr.addColorStop(1, hexA(col, 0));
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    };
    blob(W * 0.15, H * 0.18, W * 0.75, '#0E9F6E', 0.24);
    blob(W * 0.95, H * 0.45, W * 0.8, '#5B82FF', 0.2);
    blob(W * 0.35, H * 0.95, W * 0.9, '#7F5BD6', 0.2);
    blob(W * 0.8, H * 1.35, W * 0.7, '#0E9F6E', 0.16);
    // faint galaxy band
    g.save(); g.translate(W * 0.5, H * 0.6); g.rotate(-0.5);
    const band = g.createLinearGradient(0, -H * 0.18, 0, H * 0.18);
    band.addColorStop(0, 'rgba(255,255,255,0)'); band.addColorStop(0.5, 'rgba(200,215,255,0.08)'); band.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = band; g.fillRect(-W * 1.5, -H * 0.18, W * 3, H * 0.36);
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(220,230,255,${(rnd() * 0.35).toFixed(2)})`; g.fillRect((rnd() - 0.5) * W * 2.6, (rnd() - 0.5) * H * 0.22 * (0.4 + rnd()), 0.8, 0.8); }
    g.restore();
    return c;
  }
  function hexA(h, a) { const n = parseInt(h.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }

  function resize() {
    DPR = Math.min(1.5, window.devicePixelRatio || 1); // background stars don't need retina sharpness
    W = cv.clientWidth; H = cv.clientHeight;
    cv.width = W * DPR; cv.height = H * DPR;
    stars = []; seed = 20261129;
    const area = W * H * 1.8 / 100000;
    LAYERS.forEach((L, li) => {
      for (let i = 0; i < Math.round(L.n * area); i++) {
        stars.push({ l: li, x: rnd() * W, y: rnd() * H * 1.8, r: L.r[0] + rnd() * (L.r[1] - L.r[0]), tw: rnd() * 6.28, ts: 0.6 + rnd() * 1.8, c: TINTS[Math.floor(rnd() * TINTS.length)] });
      }
    });
    neb = nebulae();
    draw(performance.now());
  }

  let last = 0, drift = 0, painted = 0, lastSc = -1;
  function draw(now) {
    const sc = scrollY();
    // ~30 fps when idle; full rate while scrolling, swiping or warping so parallax stays smooth
    const busy = warp || sc !== lastSc;
    if (!busy && !RM && now - painted < 32) { if (!document.hidden) requestAnimationFrame(draw); return; }
    painted = now; lastSc = sc;
    const dt = Math.min(50, now - (last || now)); last = now;
    if (!RM) drift += dt;
        ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.fillStyle = '#07080D'; ctx.fillRect(0, 0, W, H);
    // nebulae: slowest layer
    ctx.globalAlpha = 1;
    const ny = -((sc * 0.03) % (H * 0.6));
    if (warp) {
      const k = (now - warp.t0) / warp.d;
      if (k >= 1) warp = null;
      else { drawWarp(k, now, ny); requestAnimationFrame(draw); return; }
    }
    ctx.drawImage(neb, 0, ny, W, H * 1.6);
    stars.forEach((s) => {
      const L = LAYERS[s.l];
      let x = (s.x - drift * L.d) % W; if (x < 0) x += W;
      let y = (s.y - sc * L.p) % (H * 1.8); if (y < 0) y += H * 1.8;
      if (y > H + 4) return;
      const tw = RM ? 1 : 0.55 + 0.45 * Math.sin(s.tw + now / 1000 * s.ts);
      ctx.globalAlpha = L.a * tw; ctx.fillStyle = s.c;
      ctx.beginPath(); ctx.arc(x, y, s.r, 0, 6.283); ctx.fill();
      if (s.r > 1.4) { ctx.globalAlpha = 0.12 * tw; ctx.beginPath(); ctx.arc(x, y, s.r * 3.2, 0, 6.283); ctx.fill(); }
    });
    // shooting star
    if (!RM) {
      if (!shoot && now > nextShoot) { shoot = { x: W * (0.3 + Math.random() * 0.7), y: H * Math.random() * 0.4, t: now }; nextShoot = now + 7000 + Math.random() * 7000; }
      if (shoot) {
        const k = (now - shoot.t) / 900;
        if (k >= 1) shoot = null;
        else {
          const x = shoot.x - k * 220, y = shoot.y + k * 110, a = Math.sin(Math.PI * k);
          const gr = ctx.createLinearGradient(x, y, x + 70, y - 35);
          gr.addColorStop(0, `rgba(255,255,255,${0.9 * a})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.globalAlpha = 1; ctx.strokeStyle = gr; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 70, y - 35); ctx.stroke();
        }
      }
    }
    ctx.globalAlpha = 1;
    if (!RM && !document.hidden) requestAnimationFrame(draw);
  }
  // hyperspace: stars stretch into streaks rushing out from the centre
  function drawWarp(k, now, ny) {
    const cx = W / 2, cy = H * 0.42;
    const accel = k < 0.7 ? Math.pow(k / 0.7, 2.2) : 1 - Math.pow((k - 0.7) / 0.3, 1.5) * 0.85;
    const zoom = 1 + 0.35 * Math.sin(Math.PI * Math.min(1, k * 1.1));
    ctx.save(); ctx.translate(cx, cy); ctx.scale(zoom, zoom); ctx.translate(-cx, -cy);
    ctx.globalAlpha = 1 - 0.4 * Math.sin(Math.PI * k);
    ctx.drawImage(neb, 0, ny, W, H * 1.6); ctx.restore();
    ctx.lineCap = 'round';
    stars.forEach((s) => {
      const L = LAYERS[s.l];
      let x = s.x % W, y = s.y % (H * 1.8); if (y > H + 4) return;
      const vx = x - cx, vy = y - cy;
      const g = accel * (2.2 + L.p * 9), g0 = g * 0.55;
      const x1 = cx + vx * (1 + g0), y1 = cy + vy * (1 + g0), x2 = cx + vx * (1 + g), y2 = cy + vy * (1 + g);
      ctx.globalAlpha = Math.min(1, L.a * (0.6 + accel)) * (k > 0.85 ? (1 - k) / 0.15 : 1);
      ctx.strokeStyle = s.c; ctx.lineWidth = s.r * (1 + accel * 0.8);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    });
    // flash at the core
    const fl = Math.max(0, Math.sin(Math.PI * Math.min(1, (k - 0.35) / 0.5)));
    if (fl > 0) {
      const gr = ctx.createRadialGradient(cx, cy, 0, cx, cy, W * 0.9);
      gr.addColorStop(0, `rgba(210,255,235,${0.55 * fl})`); gr.addColorStop(0.25, `rgba(61,213,152,${0.18 * fl})`); gr.addColorStop(1, 'rgba(91,130,255,0)');
      ctx.globalAlpha = 1; ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
    }
    ctx.globalAlpha = 1;
  }
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !RM) { last = 0; requestAnimationFrame(draw); } });
  // still background (reduced motion): repaint only when the page scrolls, for parallax
  window.addEventListener('scroll', () => { if (RM) requestAnimationFrame(draw); }, { passive: true });
  if (nextShoot === 0) nextShoot = performance.now() + 3500;
  resize();
  if (!RM) requestAnimationFrame(draw);
})();
