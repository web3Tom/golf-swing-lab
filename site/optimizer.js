/* Face solving and carry optimisation for the swing lab. Depends on swing-model.js and ball-flight.js.
   Everything here is deterministic: the same inputs always give the same answer. */
const Optimizer = (() => {
  const M = typeof SwingModel !== 'undefined' ? SwingModel : require('./swing-model.js');
  const B = typeof BallFlight !== 'undefined' ? BallFlight : require('./ball-flight.js');
  const LIMITS = { lean: [0, 14], reroute: [-8, 8], ballSpan: 3, face: 10, curve: 12 };
  // marginIn: low point at least this far ahead of the ball, off the turf. lagMax: the shaft may trail the lead arm by no more than this at impact.
  const GOAL = { useApex: true, apexFt: 100, apexTol: 5, marginIn: 2, lagMax: 10, shape: 'any' };
  const VARS = ['lean', 'ballPos', 'reroute'];
  const range = (s, k) => k === 'ballPos' ? [s.club.ballPos - LIMITS.ballSpan, s.club.ballPos + LIMITS.ballSpan] : LIMITS[k];

  // Face angle that finishes on the target line for this swing. `ok` is false when no such face exists within reach.
  function solveFace(s, dt = 0.03, target = 0) {
    const d = M.delivery(s), side = f => B.finish(d, { ...s, face: f }, dt, false).sideYd - target;
    let x0 = d.path * 0.4, x1 = x0 + 1, f0 = side(x0), f1 = side(x1);
    for (let i = 0; i < 14 && Math.abs(f1) > 0.02 && f1 !== f0; i++) {
      const x2 = M.clamp(x1 - f1 * (x1 - x0) / (f1 - f0), -LIMITS.face, LIMITS.face);
      x0 = x1; f0 = f1; x1 = x2; f1 = side(x1);
    }
    return { face: x1, ok: Math.abs(f1) <= 0.5 };
  }

  /* Score one swing, in yards: carry with the face solved for the target, less a penalty for each goal it misses.
     goal: { useApex, apexFt, apexTol, marginIn, lagMax, shape: 'any' | 'straight' | 'draw' | 'fade' }. 'any' still rules out a hook or a slice.
     Penalties are smooth so the search can slide along them. */
  function evaluate(s, goal, dt = 0.03) {
    const fs = solveFace(s, dt), solved = { ...s, face: fs.face }, r = B.finish(M.delivery(solved), solved, dt, false);
    const low = M.details(solved).lowIn, soft = e => e > 0 ? e + 0.03 * e * e : 0;
    const miss = {
      height: goal.useApex ? Math.max(0, Math.abs(r.apexFt - goal.apexFt) - goal.apexTol) : 0,                // ft outside the band
      contact: s.club.teed ? 0 : Math.max(0, goal.marginIn - low),                                           // in short of the margin
      lag: Math.max(0, r.lagDeg - goal.lagMax),                                                              // degrees of lag over the cap
      shape: goal.shape === 'straight' ? Math.max(0, Math.abs(r.curveYd) - 2)
        : goal.shape === 'draw' ? Math.max(0, r.curveYd + 3) + Math.max(0, -LIMITS.curve - r.curveYd)
        : goal.shape === 'fade' ? Math.max(0, 3 - r.curveYd) + Math.max(0, r.curveYd - LIMITS.curve)
        : Math.max(0, Math.abs(r.curveYd) - LIMITS.curve)                                                     // yd outside the wanted curve
    };
    const penalty = soft(miss.height) + 8 * soft(miss.contact) + 4 * soft(miss.lag) + 2 * soft(miss.shape) + (fs.ok ? 0 : 1000);
    return { s: solved, shot: r, lowIn: low, faceOk: fs.ok, miss, penalty, score: r.carryYd - penalty };
  }

  // Nelder-Mead on the unit cube, maximising f. Points outside the cube are clamped back in.
  function climb(f, x0, step, iters) {
    const n = x0.length, clip = x => x.map(v => M.clamp(v, 0, 1)), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    let pts = [x0, ...x0.map((_, i) => clip(x0.map((v, j) => j === i ? v + (v + step > 1 ? -step : step) : v)))].map(x => ({ x, v: f(x) }));
    for (let it = 0; it < iters; it++) {
      pts.sort((a, b) => b.v - a.v);
      const worst = pts[n], centre = pts.slice(0, n).reduce((c, p) => c.map((v, i) => v + p.x[i] / n), new Array(n).fill(0));
      const tryAt = t => { const x = clip(mix(centre, worst.x, t)); return { x, v: f(x) }; };
      const refl = tryAt(-1);
      if (refl.v > pts[0].v) { const exp = tryAt(-2); pts[n] = exp.v > refl.v ? exp : refl; }
      else if (refl.v > pts[n - 1].v) pts[n] = refl;
      else {
        const con = tryAt(0.5);
        if (con.v > worst.v) pts[n] = con;
        else pts = pts.map((p, i) => { if (i === 0) return p; const x = mix(pts[0].x, p.x, 0.5); return { x, v: f(x) }; });
      }
    }
    pts.sort((a, b) => b.v - a.v);
    return pts[0];
  }

  /* Find the swing with the best score, changing only the inputs named in `free` (any of lean, ballPos, reroute).
     A coarse grid finds the right region, then two local climbs refine it. The start point is always a candidate, so the result is never worse. */
  function optimize(start, goal, free = VARS) {
    const vars = VARS.filter(k => free.includes(k)), spans = vars.map(k => range(start, k));
    const toState = x => { const s = { ...start }; vars.forEach((k, i) => { s[k] = spans[i][0] + x[i] * (spans[i][1] - spans[i][0]); }); return s; };
    const toUnit = s => vars.map((k, i) => M.clamp((s[k] - spans[i][0]) / (spans[i][1] - spans[i][0]), 0, 1));
    let evals = 0;
    const f = x => { evals++; return evaluate(toState(x), goal).score; };
    const before = evaluate(start, goal);
    if (!vars.length) return { before, after: before, evals, vars, notes: [] };
    const steps = { lean: 12, ballPos: 4, reroute: 8 }, seeds = [{ x: toUnit(start), v: f(toUnit(start)) }];
    const walk = (i, x) => {
      if (i === vars.length) { seeds.push({ x: x.slice(), v: f(x) }); return; }
      for (let j = 0; j <= steps[vars[i]]; j++) { x[i] = j / steps[vars[i]]; walk(i + 1, x); }
    };
    walk(0, new Array(vars.length).fill(0));
    seeds.sort((a, b) => b.v - a.v);
    const tops = [seeds[0], seeds.find(p => p.x.some((v, i) => Math.abs(v - seeds[0].x[i]) > 0.15)) || seeds[0]];
    const best = tops.map(p => climb(f, p.x, 0.06, 70)).concat(seeds[0]).sort((a, b) => b.v - a.v)[0];
    const s = toState(best.x);
    vars.forEach(k => { s[k] = Math.round(s[k] * 10) / 10; });
    let after = evaluate(s, goal);
    if (after.score < before.score) after = before;
    const notes = [];
    vars.forEach((k, i) => { if (Math.abs(after.s[k] - spans[i][0]) < 0.06 || Math.abs(after.s[k] - spans[i][1]) < 0.06) notes.push({ kind: 'bound', what: k }); });
    if (after.miss.height > 0.5) notes.push({ kind: 'height', ft: after.shot.apexFt });
    if (!start.club.teed && after.lowIn < goal.marginIn + 0.15) notes.push({ kind: 'contact', lowIn: after.lowIn });
    if (after.shot.lagDeg > goal.lagMax - 0.2) notes.push({ kind: 'lag', deg: after.shot.lagDeg });
    if (after.miss.shape > 0.5) notes.push({ kind: 'shape' });
    return { before, after, evals, vars, notes };
  }

  return { LIMITS, VARS, GOAL, range, solveFace, evaluate, optimize };
})();
if (typeof module !== 'undefined') module.exports = Optimizer;
