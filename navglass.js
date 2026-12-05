/* ACC-Tracker: แถบเมนูล่างแบบ Liquid Glass (แบบเดียวกับ Cashfull)
   เลนส์กระจกเลื่อนไปหาแท็บที่เลือก ยืดตัวตอนเคลื่อน, ลากนิ้วไปตามแถบได้ ปล่อยนิ้วแล้วเปิดแท็บนั้น */
(function () {
  'use strict';
  const bar = document.querySelector('.mobile-nav'); if (!bar) return;
  const RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const lens = document.createElement('div'); lens.className = 'nav-lens'; lens.setAttribute('aria-hidden', 'true');
  bar.insertBefore(lens, bar.firstChild);
  const tabs = () => Array.from(bar.querySelectorAll('.mobile-nav-item'));
  const slot = (t) => ({ x: t.offsetLeft + 3, w: t.offsetWidth - 6 });
  const current = () => tabs().find((t) => t.classList.contains('active'));
  let x = null, v = 0, tx = 0, w = 0, raf = 0, drag = null, press = 1, pressT = 1, scrub = false;
  const paint = () => {
    const st = Math.min(0.45, Math.abs(v) / 38); // เร็ว = ยาวและบางลง เหมือนหยดของเหลว
    lens.style.width = w + 'px';
    lens.style.transform = `translateX(${x}px) scale(${(1 + st) * press}, ${(1 - st * 0.4) * press})`;
    const mid = x + w / 2;
    tabs().forEach((t) => { const c = t.offsetLeft + t.offsetWidth / 2; t.classList.toggle('lit', Math.abs(c - mid) < t.offsetWidth * 0.45); });
  };
  const step = () => {
    raf = 0;
    if (RM) { x = tx; v = 0; press = pressT; paint(); return; }
    const k = drag ? 0.35 : 0.14, c = drag ? 0.55 : 0.32;
    v += (tx - x) * k; v *= (1 - c); x += v; press += (pressT - press) * 0.25;
    paint();
    if (Math.abs(tx - x) > 0.3 || Math.abs(v) > 0.3 || Math.abs(pressT - press) > 0.005) raf = requestAnimationFrame(step);
    else { x = tx; v = 0; press = pressT; paint(); }
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(step); };
  function sync() {
    const t = current();
    lens.classList.toggle('off', !t);
    if (!t || drag || !bar.offsetWidth) return;
    const sl = slot(t); w = sl.w; tx = sl.x;
    if (x == null) { x = tx; paint(); } else kick();
  }
  // แอปเปลี่ยนคลาส active เมื่อไหร่ เลนส์เลื่อนตาม
  new MutationObserver(sync).observe(bar, { subtree: true, attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', () => { x = null; sync(); });
  // ลากนิ้วไปตามแถบ
  bar.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.mobile-nav-item')) return;
    drag = { x0: e.clientX, on: false, left: bar.getBoundingClientRect().left }; scrub = false;
  });
  bar.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.on) {
      if (Math.abs(e.clientX - drag.x0) < 10) return;
      drag.on = true; scrub = true; lens.classList.remove('off'); pressT = 1.12;
      if (x == null) { const t = tabs()[0]; w = slot(t).w; x = slot(t).x; }
    }
    const ts = tabs(), minX = slot(ts[0]).x, maxX = slot(ts[ts.length - 1]).x;
    tx = Math.max(minX - 6, Math.min(maxX + 6, e.clientX - drag.left - w / 2)); kick();
  });
  const end = (cancel) => {
    if (!drag) return; const was = drag.on; drag = null; pressT = 1;
    if (!was) { scrub = false; return; }
    const mid = x + w / 2;
    const t = tabs().sort((a, b) => Math.abs(a.offsetLeft + a.offsetWidth / 2 - mid) - Math.abs(b.offsetLeft + b.offsetWidth / 2 - mid))[0];
    setTimeout(() => {
      scrub = false;
      if (!cancel && t && !t.classList.contains('active')) { if (navigator.vibrate) navigator.vibrate(10); t.click(); }
      sync();
    }, 0);
    kick();
  };
  bar.addEventListener('pointerup', () => end(false));
  bar.addEventListener('pointercancel', () => end(true));
  bar.addEventListener('click', (e) => { if (scrub) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', sync); else sync();
  setTimeout(sync, 300);
})();
