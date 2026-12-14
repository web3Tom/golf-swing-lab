/* Controls, readouts, the optimiser panel, the what-moves table and the chart data for the swing lab page.
   The swing model is swing-model.js (SwingModel), ball flight ball-flight.js (BallFlight), the search optimizer.js (Optimizer),
   the 3D view stage.js (SwingStage) and the charts charts.js (SwingCharts). */
(() => {
  'use strict';
  const M = SwingModel, B = BallFlight, O = Optimizer;
  const $ = id => document.getElementById(id);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const css = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const COL = {};
  for (const k of ['path', 'face', 'plane', 'good', 'chalk', 'text', 'muted', 'rule', 'panel', 'warn', 'back', 'butt', 'fig', 'arm']) COL[k] = css('--' + k);
  const clamp = M.clamp;
  const sgn = (v, d = 1) => (v > 0.5 * 10 ** -d ? '+' : v < -0.5 * 10 ** -d ? '−' : '') + Math.abs(v).toFixed(d) + '°';
  const lr = (v, d = 1, unit = '°', zero = 'square') => Math.abs(v) < 0.05 ? '0' + unit + ' ' + zero : Math.abs(v).toFixed(d) + unit + (v > 0 ? ' right' : ' left');
  const yd = v => Math.abs(v) < 0.5 ? '0 yd' : Math.abs(v).toFixed(0) + ' yd ' + (v > 0 ? 'R' : 'L');
  const inches = (v, pos, neg, zero) => Math.abs(v) < 0.05 ? zero : Math.abs(v).toFixed(Math.abs(v) < 10 ? 1 : 0) + ' in ' + (v > 0 ? pos : neg);
  const num = (v, d = 1) => (v <= -0.5 * 10 ** -d ? '−' : '') + Math.abs(v).toFixed(d); // a plain number with a true minus sign
  const hl = t => '<span class="hl">' + t + '</span>';
  const delta = (v, d, unit) => Math.abs(v) < 0.5 * 10 ** -d ? '' : (v > 0 ? '+' : '−') + Math.abs(v).toFixed(d) + unit;

  const state = B.defaults('i7');
  const ui = { auto: true, goal: { ...O.GOAL }, free: { lean: true, ballPos: true, reroute: false }, base: null, baseLabel: '', undo: null };
  let cur = null, stage3d = null, mapChart = null, sweepChart = null, sweepRows = null, heavyQueued = false;

  /* ---------- controls ---------- */
  const SLIDERS = [
    { k: 'speed', box: 'gClub', label: 'Club speed', min: 55, max: 130, step: 1, out: v => v.toFixed(0) + ' mph', note: () => 'tour average for this club: ' + state.club.tour.speed + ' mph' },
    { k: 'backPlane', box: 'gBack', label: 'Backswing plane', min: 45, max: 75, step: 0.5, out: v => v.toFixed(1) + '°', ends: ['45° flat', '75° upright'] },
    { k: 'backDir', box: 'gBack', label: 'Takeaway direction', min: -8, max: 8, step: 0.5, ends: ['outside', 'inside'],
      out: v => Math.abs(v) < 0.05 ? '0° straight back' : Math.abs(v).toFixed(1) + '° ' + (v > 0 ? 'inside' : 'outside') },
    { k: 'shallow', box: 'gDown', label: 'Shallow in transition', min: -6, max: 15, step: 0.5, ends: ['steeper', 'flatter'],
      out: v => Math.abs(v) < 0.05 ? '0° same plane' : Math.abs(v).toFixed(1) + '° ' + (v > 0 ? 'flatter' : 'steeper'),
      note: () => 'shaft level coming down: clubhead ' + inches(cur.det.headBehindIn, 'behind the hands', 'outside the hands', 'over the hands') },
    { k: 'reroute', box: 'gDown', label: 'Change of direction', min: -10, max: 10, step: 0.1, ends: ['more out-to-in', 'more in-to-out'],
      out: v => Math.abs(v) < 0.05 ? '0° same direction' : Math.abs(v).toFixed(1) + '° ' + (v > 0 ? 'in-to-out' : 'out-to-in') },
    { k: 'lean', box: 'gImpact', label: 'Shaft lean', min: -2, max: 16, step: 0.1, out: v => v.toFixed(1) + '° · dynamic loft ' + B.dynLoft(state).toFixed(1) + '°',
      note: () => 'lag ' + num(cur.shot.lagDeg) + '°, hands ' + inches(cur.shot.handsAheadIn, 'ahead of the ball', 'behind the ball', 'level with the ball') },
    { k: 'ballPos', box: 'gImpact', label: 'Ball position', min: -4, max: 10, step: 0.1, ends: ['back', 'forward'], out: v => inches(v, 'forward of chest', 'back of chest', 'under the chest') },
    { k: 'face', box: 'gImpact', label: 'Face angle to target', min: -10, max: 10, step: 0.1, ends: ['closed', 'open'],
      out: v => (Math.abs(v) < 0.05 ? '0° square' : Math.abs(v).toFixed(1) + '°' + (v > 0 ? ' open' : ' closed')) + (ui.auto ? ' (solved)' : '') },
    { k: 'shift', box: 'gBody', label: 'Chest toward target by impact', min: 0, max: 5, step: 0.1, out: v => v.toFixed(1) + ' in' },
    { k: 'lift', box: 'gBody', label: 'Chest rise through impact', min: 0, max: 2.5, step: 0.1, out: v => v.toFixed(1) + ' in',
      note: () => 'hands ' + (cur.shot.handRise >= 0 ? 'rising ' : 'falling ') + Math.abs(cur.shot.handRise).toFixed(1) + '° at impact' }
  ];
  const inputs = {};
  function buildSliders() {
    for (const c of SLIDERS) {
      const div = document.createElement('div'); div.className = 'ctl';
      div.innerHTML = '<label for="' + c.k + '">' + c.label + ' <output id="' + c.k + 'Out" for="' + c.k + '"></output></label>'
        + '<input type="range" id="' + c.k + '" min="' + c.min + '" max="' + c.max + '" step="' + c.step + '">'
        + (c.ends ? '<div class="ends"><span>' + c.ends[0] + '</span><span>' + c.ends[1] + '</span></div>' : '') + (c.note ? '<div class="note" id="' + c.k + 'Note"></div>' : '');
      $(c.box).appendChild(div);
      inputs[c.k] = div.querySelector('input');
      inputs[c.k].addEventListener('input', () => {
        state[c.k] = parseFloat(inputs[c.k].value);
        if (c.k === 'face') setAuto(false);
        recompute();
      });
    }
  }
  function syncInputs() {
    for (const c of SLIDERS) inputs[c.k].value = state[c.k];
    $('goalFt').value = ui.goal.apexFt; $('margin').value = ui.goal.marginIn; $('lagMax').value = ui.goal.lagMax; $('useApex').checked = ui.goal.useApex; $('auto').checked = ui.auto;
    for (const k of O.VARS) $('free_' + k).checked = ui.free[k];
    for (const b of $('clubs').children) b.setAttribute('aria-pressed', b.dataset.club === state.club.id);
    for (const b of $('shapes').children) b.setAttribute('aria-pressed', b.dataset.shape === ui.goal.shape);
  }
  function setAuto(on) { ui.auto = on; $('auto').checked = on; }
  function setClub(id) { // a new club brings its own plane, lean, ball position and speed; the swing's shape and the body motion carry over
    const d = B.defaults(id);
    Object.assign(state, { club: d.club, backPlane: d.backPlane, lean: d.lean, ballPos: d.ballPos, speed: d.speed });
    ui.base = null; ui.undo = null; $('optOut').hidden = true;
    syncInputs(); recompute();
  }
  function buildButtons() {
    for (const c of B.CLUBS) {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.club = c.id; b.textContent = c.name.replace('Pitching wedge', 'PW');
      b.addEventListener('click', () => setClub(c.id)); $('clubs').appendChild(b);
    }
    for (const b of $('shapes').children) b.addEventListener('click', () => { ui.goal.shape = b.dataset.shape; syncInputs(); });
    $('auto').addEventListener('change', () => { ui.auto = $('auto').checked; recompute(); });
    $('useApex').addEventListener('change', () => { ui.goal.useApex = $('useApex').checked; recompute(); });
    $('goalFt').addEventListener('input', () => { ui.goal.apexFt = parseFloat($('goalFt').value); recompute(); });
    $('margin').addEventListener('input', () => { ui.goal.marginIn = parseFloat($('margin').value); recompute(); });
    $('lagMax').addEventListener('input', () => { ui.goal.lagMax = parseFloat($('lagMax').value); recompute(); });
    for (const k of O.VARS) $('free_' + k).addEventListener('change', () => { ui.free[k] = $('free_' + k).checked; });
    $('optBtn').addEventListener('click', runOptimiser);
    $('undoBtn').addEventListener('click', () => { if (!ui.undo) return; Object.assign(state, ui.undo.state); setAuto(ui.undo.auto); ui.undo = null; ui.base = null; $('optOut').hidden = true; syncInputs(); recompute(); });
    $('pinBtn').addEventListener('click', () => { ui.base = outputs(cur.shot, cur.det); ui.baseLabel = 'the swing you pinned'; renderTiles(); });
    $('resetBtn').addEventListener('click', () => {
      Object.assign(state, B.defaults(state.club.id)); Object.assign(ui, { auto: true, goal: { ...O.GOAL }, base: null, undo: null });
      $('optOut').hidden = true; syncInputs(); recompute();
    });
  }

  /* ---------- model ---------- */
  const outputs = (r, det) => ({ path: r.path, face: r.faceAngle, ftp: r.faceAngle - r.path, aoa: r.aoa, low: det.lowIn, lag: r.lagDeg, ahead: r.handsAheadIn, dl: r.dynLoft,
    launch: r.launchV, spin: r.spinRpm, ball: r.ballMph, carry: r.carryYd, apex: r.apexFt, land: r.landDeg, curve: r.curveYd, head: det.headBehindIn });
  const onTarget = s => ({ ...s, face: O.solveFace(s, 0.02).face }); // the same swing with the face that finishes on the target line
  function recompute() {
    if (ui.auto) state.face = O.solveFace(state, 0.01).face;
    const shot = B.shot(state, 0.01, true), det = M.details(state);
    cur = { shot, det, trace: M.trace(state), level: M.levelPath(state), desc: B.describe(shot), goalFt: ui.goal.useApex ? ui.goal.apexFt : 0 };
    if (!ui.base) { ui.base = outputs(shot, det); ui.baseLabel = 'this swing as first set up'; }
    inputs.face.value = state.face; inputs.face.disabled = ui.auto;
    $('margin').disabled = state.club.teed;
    renderReadouts(); renderTiles(); renderWhy();
    if (stage3d) stage3d.update(cur);
    if (!heavyQueued) { heavyQueued = true; requestAnimationFrame(() => { heavyQueued = false; renderMap(); renderSweep(); renderMoves(); }); }
  }

  /* ---------- readouts ---------- */
  function renderReadouts() {
    const s = cur.shot, d = cur.desc, low = cur.det.lowIn, fat = !state.club.teed && low < 0;
    for (const c of SLIDERS) { $(c.k + 'Out').textContent = c.out(state[c.k]); if (c.note) $(c.k + 'Note').textContent = c.note(); }
    $('goalFtOut').textContent = ui.goal.useApex ? (ui.goal.apexFt - ui.goal.apexTol) + ' to ' + (ui.goal.apexFt + ui.goal.apexTol) + ' ft' : 'off';
    $('marginOut').textContent = state.club.teed ? 'teed: not applied' : 'low point ' + ui.goal.marginIn.toFixed(1) + ' in ahead or more';
    $('lagMaxOut').textContent = ui.goal.lagMax.toFixed(0) + '° or less';
    const v = $('verdict');
    v.className = 'verdict ' + (d.onTarget && !fat ? 'good' : 'miss');
    v.innerHTML = '<b>' + d.name + '</b>, ' + d.where + '<small>carry ' + s.carryYd.toFixed(0) + ' yd · peak ' + s.apexFt.toFixed(0) + ' ft · '
      + (fat ? 'club rising, low point ' + inches(low, 'ahead', 'behind the ball', 'at the ball') : 'attack ' + sgn(s.aoa)) + '</small>';
  }
  const TILES = [
    ['path', 'Club path', v => sgn(v), 1, '°', 'path'], ['face', 'Face to target', v => sgn(v), 1, '°', 'face'], ['ftp', 'Face to path', v => sgn(v), 1, '°'],
    ['aoa', 'Attack angle', v => sgn(v), 1, '°'], ['low', 'Low point', v => inches(v, 'ahead', 'behind', 'at ball'), 1, ' in', 'plane'], ['dl', 'Dynamic loft', v => v.toFixed(1) + '°', 1, '°'],
    ['lag', 'Lag at impact', v => num(v) + '°', 1, '°', 'arm'], ['ahead', 'Hands ahead of ball', v => v.toFixed(1) + ' in', 1, ' in'], ['head', 'Head at shaft-level', v => inches(v, 'behind', 'outside', 'over hands'), 1, ' in'],
    ['ball', 'Ball speed', v => v.toFixed(0) + ' mph', 0, ' mph'], ['launch', 'Launch angle', v => v.toFixed(1) + '°', 1, '°'], ['spin', 'Spin', v => v.toFixed(0) + ' rpm', 0, ' rpm'],
    ['carry', 'Carry', v => v.toFixed(1) + ' yd', 1, ' yd', 'chalk'], ['apex', 'Peak height', v => v.toFixed(0) + ' ft', 0, ' ft'], ['land', 'Landing angle', v => v.toFixed(0) + '°', 0, '°'],
    ['curve', 'Curve', v => yd(v), 0, ' yd']
  ];
  function buildTiles() {
    $('tiles').innerHTML = TILES.map(t => '<div class="tile"><dt>' + (t[5] ? '<span class="dot" style="background:var(--' + t[5] + ')"></span>' : '') + t[1]
      + '</dt><dd><span id="t_' + t[0] + '"></span> <small id="d_' + t[0] + '"></small></dd></div>').join('');
  }
  function renderTiles() {
    const now = outputs(cur.shot, cur.det);
    for (const t of TILES) { $('t_' + t[0]).textContent = t[2](now[t[0]]); $('d_' + t[0]).textContent = delta(now[t[0]] - ui.base[t[0]], t[3], t[4]); }
    $('t_low').classList.toggle('warn', !state.club.teed && now.low < 0);
    $('baseNote').textContent = 'Small figures are the change from ' + ui.baseLabel + '.';
  }

  /* ---------- optimiser ---------- */
  const NAMES = { lean: 'shaft lean', ballPos: 'ball position', reroute: 'change of direction' };
  const UNITS = { lean: '°', ballPos: ' in', reroute: '°' };
  function runOptimiser() {
    const free = O.VARS.filter(k => ui.free[k]);
    if (!free.length) { $('optText').innerHTML = '<p>Nothing is free to change: tick at least one box.</p>'; $('optOut').hidden = false; return; }
    const o = O.optimize(state, ui.goal, free), a = o.after, b = o.before, wasManual = !ui.auto;
    ui.undo = { state: { ...state }, auto: ui.auto };
    ui.base = outputs(b.shot, M.details(b.s)); ui.baseLabel = 'the swing before optimising';
    const changed = free.filter(k => Math.abs(a.s[k] - b.s[k]) >= 0.05);
    Object.assign(state, { lean: a.s.lean, ballPos: a.s.ballPos, reroute: a.s.reroute }); setAuto(true);
    const lines = ['<b>Carry ' + b.shot.carryYd.toFixed(1) + ' → ' + a.shot.carryYd.toFixed(1) + ' yd</b>, peak ' + b.shot.apexFt.toFixed(0) + ' → ' + a.shot.apexFt.toFixed(0) + ' ft, low point '
      + inches(b.lowIn, 'ahead', 'behind', 'at the ball') + ' → ' + inches(a.lowIn, 'ahead', 'behind', 'at the ball') + '.'];
    lines.push(!changed.length ? 'No change: this is already the best the search can find.'
      : 'Changed: ' + changed.map(k => NAMES[k] + ' ' + num(b.s[k]) + ' → ' + num(a.s[k]) + UNITS[k]).join(', ') + ', face re-solved to ' + sgn(a.s.face) + '.');
    if (a.shot.carryYd < b.shot.carryYd - 0.05 && changed.length) lines.push('Carry went down because the start missed a goal, and meeting the goal costs distance.');
    if (wasManual) lines.push('The face solver was switched back on: the search always solves the face for the target, so the starting figures here use the solved face, not the one you had set.');
    for (const n of o.notes) lines.push(noteText(n, a));
    $('optText').innerHTML = lines.map(t => '<p>' + t + '</p>').join(''); $('optOut').hidden = false;
    syncInputs(); recompute();
  }
  function noteText(n, a) {
    if (n.kind === 'bound') return 'Limit reached: ' + NAMES[n.what] + ' stopped at ' + num(a.s[n.what]) + UNITS[n.what] + '. The search would go further; the limit is a setting of this page, not physics.';
    if (n.kind === 'height') return 'Height goal not met: the best this search can do is ' + n.ft.toFixed(0) + ' ft. More club speed, more loft, or a smaller ball-first margin would be needed.';
    if (n.kind === 'lag') return 'The lag cap is a limit that binds: the shaft trails the lead arm by ' + n.deg.toFixed(1) + '°.';
    if (n.kind === 'contact') return 'The ball-first margin is the limit that binds: the low point sits ' + n.lowIn.toFixed(1) + ' in ahead of the ball.';
    return 'The shape you asked for could not be met inside the limits.';
  }

  /* ---------- why, and what moves ---------- */
  function renderWhy() {
    const s = cur.shot, lv = cur.level, tilt = s.planeTilt, twist = s.path - s.swingDir;
    $('whyPlane').innerHTML = 'The delivery plane is tilted ' + hl(tilt.toFixed(1) + '°') + ' and aimed ' + hl(lr(s.swingDir)) + '. The clubhead is still going ' + (s.aoa < 0 ? 'down ' : 'up ') + hl(Math.abs(s.aoa).toFixed(1) + '°')
      + ' at the ball, which on a tilted plane moves the path ' + hl(Math.abs(twist).toFixed(1) + '°') + (twist >= 0 ? ' to the right' : ' to the left') + '. Club path: ' + hl(sgn(s.path)) + '. The flatter the plane, the bigger that shift.';
    $('whyShaft').innerHTML = 'The clubhead can only travel at right angles to the shaft, plus what the hands add. With the shaft at ' + state.club.shaftElev + '° each degree of in-to-out path takes ' + hl(lv.slope.toFixed(2) + '°')
      + ' off the downward strike, and each degree of shaft lean puts one back. The hands are ' + (s.handRise >= 0 ? 'rising ' : 'falling ') + hl(Math.abs(s.handRise).toFixed(1) + '°')
      + ' at impact: they are past the bottom of their arc' + (state.lift > 0 ? ' and the chest is rising' : '') + '. Plane tilt is not in this sum, so shallowing changes the attack angle only through the path.';
    $('whyFace').innerHTML = 'To finish on the target line from a path of ' + hl(sgn(s.path)) + ' the face has to be ' + hl(sgn(onTarget(state).face))
      + '. The ball starts ' + hl(lr(s.launchH, 1, '°', 'on line')) + ' and curves ' + hl(yd(s.curveYd)) + '. Move the path and the face has to follow, by a bit more than half as much.';
    $('whyLag').innerHTML = (s.lagDeg >= 0 ? 'The shaft trails the line of the lead arm by ' : 'The shaft has passed the line of the lead arm by ') + hl(Math.abs(s.lagDeg).toFixed(1) + '°') + ' at impact, with the hands ' + hl(inches(s.handsAheadIn, 'ahead of the ball', 'behind the ball', 'level with the ball'))
      + '. That lean takes the ' + state.club.loft + '° of loft down to ' + hl(s.dynLoft.toFixed(1) + '°') + ' at impact, and it is what puts the low point ' + hl(inches(cur.det.lowIn, 'ahead of the ball', 'behind the ball', 'at the ball')) + '.';
  }
  const MOVES = [
    ['Shallow 5° more in transition', s => ({ ...s, shallow: s.shallow + 5 })], ['Swing 2° more in-to-out', s => ({ ...s, reroute: s.reroute + 2 })],
    ['2° more shaft lean', s => ({ ...s, lean: s.lean + 2 })], ['Ball 1 in further forward', s => ({ ...s, ballPos: s.ballPos + 1 })],
    ['Chest 1 in further toward the target', s => ({ ...s, shift: s.shift + 1 })],
    ['Chest rises 0.5 in more', s => ({ ...s, lift: s.lift + 0.5 })], ['5 mph more club speed', s => ({ ...s, speed: s.speed + 5 })]
  ];
  function renderMoves() {
    const base = onTarget(state), b = outputs(B.shot(base, 0.02), M.details(base));
    const cell = (v, d, unit) => '<td>' + (delta(v, d, unit) || '0') + '</td>';
    $('movesBody').innerHTML = MOVES.map(([name, f]) => {
      const s = onTarget(f(state)), n = outputs(B.shot(s, 0.02), M.details(s));
      return '<tr><td>' + name + '</td>' + cell(n.path - b.path, 1, '°') + cell(n.aoa - b.aoa, 1, '°') + cell(n.low - b.low, 1, ' in') + cell(n.face - b.face, 1, '°')
        + cell(n.lag - b.lag, 1, '°') + cell(n.curve - b.curve, 0, ' yd') + cell(n.carry - b.carry, 1, ' yd') + cell(n.apex - b.apex, 0, ' ft') + '</tr>';
    }).join('');
  }

  /* ---------- chart data ---------- */
  function renderMap() {
    const cols = [];
    for (let p = -8; p <= 10; p++) {
      const s = { ...state, reroute: M.rerouteFor(state, p) };
      cols.push({ path: p, fZero: O.solveFace(s, 0.03).face, fLeft: O.solveFace(s, 0.03, -B.T.window).face, fRight: O.solveFace(s, 0.03, B.T.window).face });
    }
    mapChart.draw({ cols, level: state.club.teed ? null : cur.level.path, cur: { path: cur.shot.path, face: state.face } });
  }
  function renderSweep() {
    sweepRows = [];
    for (let lean = 0; lean <= 14.01; lean += 0.5) {
      const s = ui.auto ? onTarget({ ...state, lean }) : { ...state, lean }, r = B.shot(s, 0.02);
      sweepRows.push({ lean, carry: r.carryYd, apex: r.apexFt, low: M.details(s).lowIn });
    }
    const g = ui.goal;
    sweepChart.draw({ rows: sweepRows, cur: clamp(state.lean, 0, 14), goal: g.useApex ? { lo: g.apexFt - g.apexTol, hi: g.apexFt + g.apexTol } : null, margin: state.club.teed ? null : g.marginIn });
  }
  function probeMap(path, face) {
    const s = { ...state, reroute: M.rerouteFor(state, path), face }, r = B.shot(s, 0.02), d = B.describe(r);
    return '<span class="num">Path ' + sgn(path) + ' · face ' + sgn(face) + ' · attack ' + sgn(r.aoa) + '</span><br>' + d.name + ', ' + d.where + ' · carry ' + r.carryYd.toFixed(0) + ' yd';
  }
  const probeSweep = p => '<span class="num">Lean ' + p.lean.toFixed(1) + '°</span><br>Carry ' + p.carry.toFixed(0) + ' yd · peak ' + p.apex.toFixed(0) + ' ft<br>Low point ' + inches(p.low, 'ahead', 'behind', 'at the ball');

  /* ---------- start ---------- */
  buildSliders(); buildButtons(); buildTiles();
  mapChart = SwingCharts.pathFace($('map'), $('mapTip'), COL, probeMap, (path, face) => {
    state.reroute = clamp(Math.round(M.rerouteFor(state, path) * 10) / 10, -10, 10); state.face = clamp(Math.round(face * 10) / 10, -10, 10);
    setAuto(false); syncInputs(); recompute();
  });
  sweepChart = SwingCharts.leanSweep($('sweep'), $('sweepTip'), COL, probeSweep, lean => { state.lean = Math.round(lean * 10) / 10; syncInputs(); recompute(); });
  try {
    if (!window.THREE) throw new Error('three.js did not load');
    stage3d = SwingStage.init({
      M, B, COL, state, reduceMotion, fmt: { sgn, lr, inches },
      els: { canvas: $('gl'), stageEl: $('stage'), labelsEl: $('labels'), farNote: $('farNote'), phaseEl: $('phase'), views: $('views'), playBtn: $('playBtn'), zoomIn: $('zoomIn'), zoomOut: $('zoomOut') }
    });
  } catch (err) {
    console.error(err);
    const msg = document.createElement('p'); msg.className = 'nogl';
    msg.textContent = 'The 3D view needs WebGL, which is not available here. The charts, numbers and optimiser below still work.';
    $('stage').appendChild(msg); $('gl').style.display = 'none';
  }
  syncInputs(); recompute();
  window.swingLab = { state, ui, seek: t => stage3d && stage3d.seek(t), view: v => stage3d && stage3d.view(v), play: v => stage3d && stage3d.setPlaying(v) }; // for checking a frame by hand or in a test
})();
