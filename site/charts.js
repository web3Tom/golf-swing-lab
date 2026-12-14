/* The two canvas charts of the swing lab: club path against face angle, and carry and peak height against shaft lean.
   Each chart is given plain data by app.js; nothing here calls the swing model. One y-scale per panel. */
const SwingCharts = (() => {
  const FONT = '11.5px "IBM Plex Sans", system-ui, sans-serif';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const signed = (v, unit = '°') => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v) + unit;
  function axis(d0, d1, p0, p1) { // maps a data range onto a pixel range, and back
    const f = v => p0 + (v - d0) / (d1 - d0) * (p1 - p0);
    f.inv = px => d0 + (px - p0) / (p1 - p0) * (d1 - d0);
    f.d0 = d0; f.d1 = d1;
    return f;
  }
  function fit(canvas) { // size the backing store to the element and return a context in CSS pixels
    const r = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2), W = Math.round(r.width * dpr), H = Math.round(r.height * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, r.width, r.height); c.font = FONT;
    return { c, w: r.width, h: r.height };
  }
  const line = (c, pts, style, width, dash = []) => {
    c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]));
    c.strokeStyle = style; c.lineWidth = width; c.setLineDash(dash); c.stroke(); c.setLineDash([]);
  };
  const dot = (c, x, y, fill, ring) => {
    c.beginPath(); c.arc(x, y, 7, 0, 7); c.fillStyle = ring; c.fill();
    c.beginPath(); c.arc(x, y, 5, 0, 7); c.fillStyle = fill; c.fill();
  };
  function hover(canvas, tip, locate, html, pick) { // shared pointer handling: tooltip on move, pick on click
    const at = e => { const r = canvas.getBoundingClientRect(); return locate(e.clientX - r.left, e.clientY - r.top); };
    canvas.addEventListener('pointermove', e => {
      const p = at(e);
      if (!p) { tip.hidden = true; return; }
      tip.innerHTML = html(p); tip.style.left = clamp(p.px, 0, canvas.clientWidth - 240) + 'px'; tip.style.top = p.py + 'px'; tip.hidden = false;
    });
    canvas.addEventListener('pointerleave', () => { tip.hidden = true; });
    canvas.addEventListener('click', e => { const p = at(e); if (p) pick(p); });
  }

  /* Club path against face angle. data: { cols: [{ path, fZero, fLeft, fRight }], level: path or null, cur: { path, face } } */
  function pathFace(canvas, tip, COL, probe, pick) {
    const MX = [-8, 10], MY = [-6, 8];
    let g = null, data = null;
    function draw(d) {
      if (d) data = d;
      if (!data) return;
      const { c, w, h } = fit(canvas), l = 46, t = 14, pw = w - l - 12, ph = h - t - 40;
      const x = axis(MX[0], MX[1], l, l + pw), y = axis(MY[0], MY[1], t + ph, t);
      g = { x, y, l, t, pw, ph };
      c.save(); c.beginPath(); c.rect(l, t, pw, ph); c.clip();
      c.fillStyle = '#10191c'; c.fillRect(l, t, pw, ph);
      for (let v = MX[0]; v <= MX[1]; v += 2) line(c, [[x(v), t], [x(v), t + ph]], v === 0 ? '#3a4d54' : '#1d2a2f', 1);
      for (let v = MY[0]; v <= MY[1]; v += 2) line(c, [[l, y(v)], [l + pw, y(v)]], v === 0 ? '#3a4d54' : '#1d2a2f', 1);
      const cols = data.cols;
      c.beginPath(); // the on-target band: faces that finish within the corridor
      cols.forEach((k, i) => i ? c.lineTo(x(k.path), y(k.fRight)) : c.moveTo(x(k.path), y(k.fRight)));
      for (let i = cols.length - 1; i >= 0; i--) c.lineTo(x(cols[i].path), y(cols[i].fLeft));
      c.closePath(); c.fillStyle = 'rgba(34, 181, 135, 0.3)'; c.fill();
      line(c, cols.map(k => [x(k.path), y(k.fRight)]), COL.good, 1.5); line(c, cols.map(k => [x(k.path), y(k.fLeft)]), COL.good, 1.5);
      line(c, cols.map(k => [x(k.path), y(k.fZero)]), COL.good, 1.2, [2, 3]);
      if (data.level !== null) { // more in-to-out than this and the clubhead is already rising at the ball
        const lx = clamp(x(data.level), l, l + pw);
        if (lx < l + pw) {
          c.fillStyle = 'rgba(217, 164, 65, 0.13)'; c.fillRect(lx, t, l + pw - lx, ph);
          line(c, [[lx, t], [lx, t + ph]], COL.warn, 1.5, [6, 4]);
          if (lx < l + pw - 150) { c.fillStyle = COL.text; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText('Club rising at impact →', lx + 8, y(7.2)); }
        }
      }
      line(c, [[x(MX[0]), y(MX[0])], [x(MY[1]), y(MY[1])]], '#5d7177', 1);
      c.fillStyle = COL.muted; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('Finishes right', x(-4.5), y(5.6)); c.fillText('Finishes left', x(6.5), y(-4.6));
      c.fillText('Fades: face open to path', x(-4.6), y(1.2)); c.fillText('Draws: face closed to path', x(4.2), y(-2.6));
      c.save(); c.translate(x(6.3), y(6.3)); c.rotate(-Math.atan2(ph / (MY[1] - MY[0]), pw / (MX[1] - MX[0]))); c.fillText('face = path', 0, -9); c.restore();
      const dx = x(data.cur.path), dy = y(data.cur.face);
      line(c, [[dx, t], [dx, t + ph]], 'rgba(241,232,200,0.25)', 1); line(c, [[l, dy], [l + pw, dy]], 'rgba(241,232,200,0.25)', 1);
      dot(c, dx, dy, COL.chalk, '#10191c');
      c.restore();
      c.fillStyle = COL.muted; c.textAlign = 'center'; c.textBaseline = 'top';
      for (let v = MX[0]; v <= MX[1]; v += 2) c.fillText(signed(v), x(v), t + ph + 6);
      c.fillStyle = COL.text; c.fillText('Club path: out-to-in ←  → in-to-out', l + pw / 2, t + ph + 22);
      c.fillStyle = COL.muted; c.textAlign = 'right'; c.textBaseline = 'middle';
      for (let v = MY[0]; v <= MY[1]; v += 2) c.fillText(signed(v), l - 6, y(v));
      c.save(); c.translate(11, t + ph / 2); c.rotate(-Math.PI / 2); c.textAlign = 'center'; c.fillStyle = COL.text; c.fillText('Face angle: closed ←  → open', 0, 0); c.restore();
    }
    const locate = (px, py) => g && px >= g.l && px <= g.l + g.pw && py >= g.t && py <= g.t + g.ph ? { px, py, path: g.x.inv(px), face: g.y.inv(py) } : null;
    hover(canvas, tip, locate, p => probe(p.path, p.face), p => pick(p.path, p.face));
    new ResizeObserver(() => draw()).observe(canvas);
    return { draw };
  }

  /* Carry and peak height against shaft lean, as two panels sharing the x-axis.
     data: { rows: [{ lean, carry, apex, low }], cur: lean, goal: { lo, hi } or null, margin: inches or null } */
  function leanSweep(canvas, tip, COL, html, pick) {
    let g = null, data = null, hot = null;
    const bounds = (vals, step, pad) => [Math.floor((Math.min(...vals) - pad) / step) * step, Math.ceil((Math.max(...vals) + pad) / step) * step];
    const at = (rows, lean) => { // linear read of the swept rows at any lean
      const f = clamp((lean - rows[0].lean) / (rows[1].lean - rows[0].lean), 0, rows.length - 1), i = Math.min(rows.length - 2, Math.floor(f)), u = f - i, a = rows[i], b = rows[i + 1];
      return { lean, carry: a.carry + (b.carry - a.carry) * u, apex: a.apex + (b.apex - a.apex) * u, low: a.low + (b.low - a.low) * u };
    };
    function panel(c, x, top, height, key, title, range, step, extra) {
      const rows = data.rows, l = g.l, pw = g.pw, y = axis(range[0], range[1], top + height, top);
      c.save(); c.beginPath(); c.rect(l, top, pw, height); c.clip();
      c.fillStyle = '#10191c'; c.fillRect(l, top, pw, height);
      for (let v = range[0]; v <= range[1]; v += step) line(c, [[l, y(v)], [l + pw, y(v)]], '#1d2a2f', 1);
      if (data.margin !== null) { // leans at which the low point is not far enough ahead of the ball
        c.fillStyle = 'rgba(217, 164, 65, 0.13)';
        for (let i = 0; i < rows.length - 1; i++) if (rows[i].low < data.margin && rows[i + 1].low < data.margin) c.fillRect(x(rows[i].lean), top, x(rows[i + 1].lean) - x(rows[i].lean) + 0.5, height);
      }
      if (extra) extra(y);
      line(c, rows.map(r => [x(r.lean), y(r[key])]), COL.chalk, 2);
      const cur = at(rows, data.cur);
      line(c, [[x(cur.lean), top], [x(cur.lean), top + height]], 'rgba(241,232,200,0.25)', 1);
      if (hot) { const p = at(rows, hot.lean); line(c, [[x(p.lean), top], [x(p.lean), top + height]], COL.muted, 1); dot(c, x(p.lean), y(p[key]), COL.muted, '#10191c'); }
      dot(c, x(cur.lean), y(cur[key]), COL.chalk, '#10191c');
      c.restore();
      c.fillStyle = COL.text; c.textAlign = 'left'; c.textBaseline = 'bottom'; c.fillText(title, l, top - 5);
      c.fillStyle = COL.muted; c.textAlign = 'right'; c.textBaseline = 'middle';
      for (let v = range[0]; v <= range[1]; v += step) c.fillText(String(v), l - 6, y(v));
    }
    function draw(d) {
      if (d) data = d;
      if (!data) return;
      const { c, w, h } = fit(canvas), l = 40, pw = w - l - 12, top = 22, gap = 34, ph = (h - top - gap - 40) / 2, rows = data.rows;
      const x = axis(rows[0].lean, rows[rows.length - 1].lean, l, l + pw);
      g = { x, l, pw, top, bottom: top + 2 * ph + gap };
      const carryStep = Math.max(...rows.map(r => r.carry)) - Math.min(...rows.map(r => r.carry)) > 45 ? 20 : 10;
      const apexVals = rows.map(r => r.apex).concat(data.goal ? [data.goal.lo, data.goal.hi] : []);
      panel(c, x, top, ph, 'carry', 'Carry, yd', bounds(rows.map(r => r.carry), carryStep, 2), carryStep);
      panel(c, x, top + ph + gap, ph, 'apex', 'Peak height, ft', bounds(apexVals, 20, 3), 20, y => {
        if (!data.goal) return;
        c.fillStyle = 'rgba(34, 181, 135, 0.28)'; c.fillRect(l, y(data.goal.hi), pw, y(data.goal.lo) - y(data.goal.hi));
        c.fillStyle = COL.text; c.textAlign = 'right'; c.textBaseline = 'bottom'; c.fillText('Height goal', l + pw - 6, y(data.goal.hi) - 3);
      });
      c.fillStyle = COL.muted; c.textAlign = 'center'; c.textBaseline = 'top';
      for (let v = Math.ceil(x.d0 / 2) * 2; v <= x.d1; v += 2) c.fillText(v + '°', x(v), g.bottom + 6);
      c.fillStyle = COL.text; c.fillText('Shaft lean at impact: less ←  → more', l + pw / 2, g.bottom + 22);
    }
    const locate = (px, py) => g && px >= g.l && px <= g.l + g.pw && py >= g.top && py <= g.bottom ? { px, py, lean: g.x.inv(px) } : null;
    hover(canvas, tip, locate, p => { hot = p; draw(); return html(at(data.rows, p.lean)); }, p => pick(p.lean));
    canvas.addEventListener('pointerleave', () => { hot = null; draw(); });
    new ResizeObserver(() => draw()).observe(canvas);
    return { draw };
  }

  return { pathFace, leanSweep };
})();
