/* Swing kinematics for the swing lab: a moving body, hands on an arc about the chest, and a rigid club whose head rides a plane through the ball.
   Axes: x to target, y left of target (toward a right-handed golfer), z up. The ball is at the origin. Lengths in metres, angles in degrees.
   Signs follow launch-monitor convention for a right-hander: path and plane direction positive to the right, attack angle negative when descending.
   The model is kinematic: it describes where things are for each hand position, so only directions and ratios of speed are physical.
   Run the checks from the repository root with: node --test */
const SwingModel = (() => {
  const DEG = Math.PI / 180, IN = 0.0254;
  const BODY = {
    handRadius: 0.62,   // radius of the hand arc about the chest hub, m
    handPlaneOver: 6,   // the hand arc's plane is this much steeper than the shaft at impact
    butt: 0.10,         // butt end beyond the grip pivot, m
    handShare: 0.18,    // hand speed as a share of clubhead speed at impact
    top: 135,           // hand arc angle at the top of the backswing
    blendEnd: 40,       // hand arc angle by which the clubhead has settled onto the delivery plane; it leaves it the same angle past the bottom
    reach: 0.98,        // the hands can be this share of a club length from the plane before the clubhead has to leave it
    finish: -140,       // hand arc angle at the finish
    sway: 1.0,          // chest moves this far from the target going back, in
    liftSpan: 30,       // the chest is at its lowest this many degrees of hand travel before impact
    liftTau: 25,        // how quickly the rise fades after impact, degrees of hand travel
    shoulder: 0.19,     // chest centre to each shoulder, m
    spineTilt: 35,      // forward bend of the spine from vertical
    headUp: 0.27, pelvisDown: 0.52,
    turnTop: -85, turnImpact: 30, turnFinish: 105 // shoulder turn about the spine, negative away from the target
  };
  // Club angle within its plane (degrees back from straight down the plane) at checkpoint hand angles; `rel` knots move with the impact hand angle.
  const BACK = [[34, 90, 'rel'], [85, 180], [BODY.top, 270]];          // shaft level, lead arm level, top
  const DOWN_BEFORE = [[28, 90, 'rel'], [85, 195], [BODY.top, 270]];   // the same checkpoints coming down, with more lag
  const DOWN_AFTER = [[BODY.finish, -290], [-85, -180], [-29, -90, 'rel']];

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
  const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const len = a => Math.hypot(a[0], a[1], a[2]);
  const norm = a => scale(a, 1 / len(a));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = x => { const u = clamp(x, 0, 1); return u * u * (3 - 2 * u); };

  // Monotone cubic through (xs, ys); `slopes` overrides the tangent at chosen knots.
  function spline(xs, ys, slopes = {}) {
    const n = xs.length, d = [], m = [];
    for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]);
    for (const k in slopes) m[k] = slopes[k];
    return x => {
      let i = 0;
      while (i < n - 2 && x > xs[i + 1]) i++;
      const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
    };
  }

  // A plane through the ball: h runs along the ground in its aim direction, u runs up the plane toward the golfer.
  function planeBasis(tiltDeg, dirDeg) {
    const p = tiltDeg * DEG, H = dirDeg * DEG;
    const h = [Math.cos(H), -Math.sin(H), 0], l = [Math.sin(H), Math.cos(H), 0];
    const u = [l[0] * Math.cos(p), l[1] * Math.cos(p), Math.sin(p)];
    return { h, u, n: cross(h, u), tilt: tiltDeg, dir: dirDeg };
  }
  const SPINE = [0, -Math.sin(BODY.spineTilt * DEG), Math.cos(BODY.spineTilt * DEG)]; // pelvis to neck
  const ACROSS = [0, Math.cos(BODY.spineTilt * DEG), Math.sin(BODY.spineTilt * DEG)]; // where the lead shoulder goes as the chest opens

  /* One swing. Inputs: club {id, length, shaftElev}, backPlane, backDir, shallow, reroute, lean, ballPos, shift, lift.
     The delivery plane is the backswing plane made `shallow` degrees flatter and aimed `reroute` degrees further right. */
  const rigs = new Map();
  function rig(s) {
    const key = [s.club.id, s.backPlane, s.backDir, s.shallow, s.reroute, s.lean, s.ballPos, s.shift, s.lift].join('|');
    let g = rigs.get(key);
    if (g) return g;
    if (rigs.size > 800) rigs.clear();
    s = { ...s }; // the rig outlives this call, so it keeps its own copy of the inputs
    const L = s.club.length, rh = BODY.handRadius;
    const H0 = scale(norm([Math.tan(s.lean * DEG), 1 / Math.tan(s.club.shaftElev * DEG), 1]), L); // hands at impact, fixed by the club and its lean
    const hp = planeBasis(s.club.shaftElev + BODY.handPlaneOver, 0);
    // The chest hub at impact sits `shift` forward of where it was at address, and the ball was `ballPos` forward of it then.
    const sinEta = clamp((H0[0] + (s.ballPos - s.shift) * IN) / rh, -0.9, 0.9), cosEta = Math.sqrt(1 - sinEta * sinEta);
    const psi0 = -Math.asin(sinEta) / DEG; // hand angle at impact, negative once past the bottom of the hand arc
    const hubImpact = add(add(H0, hp.h, -rh * sinEta), hp.u, rh * cosEta);
    const span = BODY.top - psi0, lift = s.lift * IN, shift = s.shift * IN, sway = BODY.sway * IN;
    const addressRise = Math.sqrt(Math.max(0, L * L - (H0[0] - shift) ** 2 - H0[1] ** 2)) - H0[2]; // keeps the head on the ball at address
    // Where the hub is, relative to its impact position: sway back, shift forward by impact, drop in transition, rise through the ball.
    const hubOffset = (psi, phase) => {
      const a = psi - psi0;
      if (phase === 'back') { const u = smooth(a / span); return [-shift - sway * u, 0, addressRise * (1 - u)]; }
      if (a < 0) return [0, 0, lift * (2 * BODY.liftTau / BODY.liftSpan) * (1 - Math.exp(a / BODY.liftTau))];
      const t = a / BODY.liftSpan;
      const z = t <= 1 ? -lift * t * (2 - t) : -lift * (1 - smooth((a - BODY.liftSpan) / (span - BODY.liftSpan)));
      return [-(shift + sway) * smooth(a / span), 0, z];
    };
    const hubAt = (psi, phase) => add(hubImpact, hubOffset(psi, phase));
    const handAt = (psi, phase) => {
      const a = psi * DEG;
      return add(add(hubAt(psi, phase), hp.h, -rh * Math.sin(a)), hp.u, -rh * Math.cos(a));
    };
    const bp = planeBasis(s.backPlane, s.backDir), dp = planeBasis(s.backPlane - s.shallow, s.backDir + s.reroute);
    const onto = (H, pl) => {
      const raw = dot(H, pl.n), off = clamp(raw, -BODY.reach * L, BODY.reach * L); // the club stays rigid even where the plane is out of reach
      return { foot: add(H, pl.n, -off), off: raw, rho: Math.sqrt(L * L - off * off) };
    };
    const inPlaneAngle = (H, pl) => { const q = onto(H, pl); return { deg: Math.atan2(dot(q.foot, pl.h), dot(q.foot, pl.u)) / DEG, rho: q.rho, off: q.off }; };
    const atImpact = inPlaneAngle(H0, dp), atAddress = inPlaneAngle(handAt(psi0, 'back'), bp);
    const knots = (list, i) => list.map(p => i === 0 && p[2] ? psi0 + p[0] : p[i]);
    const back = spline([psi0, ...knots(BACK, 0)], [atAddress.deg, ...knots(BACK, 1)]);
    const downWith = release => spline([...knots(DOWN_AFTER, 0), psi0, ...knots(DOWN_BEFORE, 0)],
      [...knots(DOWN_AFTER, 1), atImpact.deg, ...knots(DOWN_BEFORE, 1)], { [DOWN_AFTER.length]: release });
    let release = (1 / BODY.handShare - 1) * rh / atImpact.rho, down = downWith(release); // club angle per hand angle at impact
    const planeAt = (psi, phase) => {
      if (phase === 'back') return bp;
      if (psi < -BODY.blendEnd) { // into the finish the clubhead swings up onto the plane of the hands
        const w = smooth((-BODY.blendEnd - psi) / (-BODY.blendEnd - BODY.finish));
        return planeBasis(dp.tilt + (hp.tilt - dp.tilt) * w, dp.dir);
      }
      const w = smooth((BODY.top - psi) / (BODY.top - BODY.blendEnd));
      return w >= 1 ? dp : planeBasis(s.backPlane - s.shallow * w, s.backDir + s.reroute * w);
    };
    const turnAt = (psi, phase) => {
      const a = psi - psi0;
      if (a >= 0) return phase === 'back' ? BODY.turnTop * a / span : BODY.turnImpact + (BODY.turnTop - BODY.turnImpact) * a / span;
      return BODY.turnImpact + (BODY.turnFinish - BODY.turnImpact) * a / (BODY.finish - psi0);
    };
    // Everything at hand angle psi: hands H, clubhead C, shaft direction d, butt end, and the body points.
    const pose = (psi, phase = 'down') => {
      const hub = hubAt(psi, phase), a = psi * DEG, pl = planeAt(psi, phase);
      const H = add(add(hub, hp.h, -rh * Math.sin(a)), hp.u, -rh * Math.cos(a));
      const q = onto(H, pl), phi = (phase === 'back' ? back : down)(psi) * DEG;
      const C = add(q.foot, add(scale(pl.u, -Math.cos(phi)), pl.h, -Math.sin(phi)), q.rho), d = norm(add(C, H, -1));
      const turn = turnAt(psi, phase) * DEG, off = hubOffset(psi, phase);
      const across = add(scale([1, 0, 0], Math.cos(turn) * BODY.shoulder), ACROSS, Math.sin(turn) * BODY.shoulder);
      return {
        psi, phase, pl, H, C, d, hub, butt: add(H, d, -BODY.butt),
        head: add(hub, SPINE, BODY.headUp), leadShoulder: add(hub, across), trailShoulder: add(hub, across, -1),
        pelvis: add(add(hubImpact, SPINE, -BODY.pelvisDown), [off[0] * 1.5, 0, off[2] * 0.5])
      };
    };
    const speeds = () => {
      const e = 1e-3, a = pose(psi0 + e), b = pose(psi0 - e), dC = add(b.C, a.C, -1), dH = add(b.H, a.H, -1);
      return { dC, dH, share: len(dH) / len(dC) };
    };
    for (let i = 0; i < 5; i++) { // settle the release rate so the hands move at exactly the stated share of clubhead speed
      release *= (1 / BODY.handShare - 1) / (1 / speeds().share - 1);
      down = downWith(release);
    }
    g = { s, H0, hubImpact, psi0, dp, bp, pose, speeds, handsOffPlane: atImpact.off };
    rigs.set(key, g);
    return g;
  }

  // Impact delivery: the clubhead's direction of travel at the ball, taken from the motion itself.
  function delivery(s) {
    const g = rig(s);
    if (g.delivery) return g.delivery;
    const { dC, dH, share } = g.speeds(), vel = norm(dC), hv = norm(dH), q = g.pose(g.psi0);
    const arm = add(q.leadShoulder, q.H, -1); // hands up to the lead shoulder
    g.delivery = {
      g, vel, h: g.dp.h, u: g.dp.u, pn: g.dp.n,
      aoa: Math.asin(vel[2]) / DEG,
      path: Math.atan2(-vel[1], vel[0]) / DEG,
      swingDir: g.dp.dir, planeTilt: g.dp.tilt,
      handShare: share,
      handRise: Math.asin(hv[2]) / DEG,
      handsAheadIn: q.H[0] / IN,
      lagDeg: s.lean - Math.atan2(arm[0], arm[2]) / DEG // seen face-on: how far the shaft trails the line of the lead arm
    };
    return g.delivery;
  }

  // Re-route (delivery plane direction change) that produces a given club path. Path is close to linear in it.
  function rerouteFor(s, pathDeg) {
    const f = r => delivery({ ...s, reroute: r }).path - pathDeg;
    let x0 = pathDeg - s.backDir, x1 = x0 + 1, f0 = f(x0), f1 = f(x1);
    for (let i = 0; i < 12 && Math.abs(f1) > 1e-7 && f1 !== f0; i++) {
      const x2 = x1 - f1 * (x1 - x0) / (f1 - f0);
      x0 = x1; f0 = f1; x1 = x2; f1 = f(x1);
    }
    return x1;
  }

  // The club path at which the clubhead is level at impact. More in-to-out than this and the low point is behind the ball.
  function levelPath(s) {
    const a = delivery({ ...s, reroute: s.reroute - 2 }), b = delivery({ ...s, reroute: s.reroute + 2 });
    const slope = (b.aoa - a.aoa) / (b.path - a.path); // attack angle gained per degree of in-to-out path
    let p = a.path - a.aoa / slope;
    p -= delivery({ ...s, reroute: rerouteFor(s, p) }).aoa / slope;
    return { path: p, slope };
  }

  // The club as a rigid body: shaft, direction of travel within its plane, and the third axis.
  const frame = q => { const t = norm(cross(q.pl.n, q.d)); return [q.d, t, cross(q.d, t)]; };
  const carry = (v, F0, F1) => add(add(scale(F1[0], dot(v, F0[0])), F1[1], dot(v, F0[1])), F1[2], dot(v, F0[2]));

  function bisect(f, lo, hi, n = 50) {
    let flo = f(lo);
    for (let i = 0; i < n; i++) {
      const mid = (lo + hi) / 2, fm = f(mid);
      if ((fm < 0) === (flo < 0)) { lo = mid; flo = fm; } else hi = mid;
    }
    return (lo + hi) / 2;
  }

  // Checkpoints a coach would look at, and the clubhead's own low point.
  function details(s) {
    const g = rig(s);
    if (g.details) return g.details;
    const dz = psi => g.pose(psi + 1e-3).C[2] - g.pose(psi - 1e-3).C[2];
    const low = g.pose(bisect(dz, g.psi0 - 30, g.psi0 + 30));           // head height stops falling
    const p6 = g.pose(bisect(psi => g.pose(psi).d[2], g.psi0 + 2, g.psi0 + 75)); // shaft level with the ground, downswing
    const p5 = g.pose(85);                                              // lead arm about level, downswing
    const reach = p5.d[2] > 0.05 ? p5.butt[2] / p5.d[2] : NaN, ground = add(p5.butt, p5.d, -reach);
    g.details = {
      low, lowIn: low.C[0] / IN,
      p6, headBehindIn: (p6.C[1] - p6.H[1]) / IN,   // clubhead further from the ball line than the hands: "behind the hands"
      p5, ground, buttOutsideIn: -ground[1] / IN,   // where the butt end points on the ground, beyond the ball line when positive
      handsOffPlaneIn: g.handsOffPlane / IN
    };
    return g.details;
  }

  // Sampled poses for drawing: backswing, downswing to impact, follow-through.
  function trace(s, n = 56) {
    const g = rig(s), run = (from, to, phase) => Array.from({ length: n + 1 }, (_, i) => g.pose(from + (to - from) * i / n, phase));
    return { back: run(g.psi0, BODY.top, 'back'), down: run(BODY.top, g.psi0, 'down'), through: run(g.psi0, BODY.finish, 'down') };
  }

  return { BODY, DEG, IN, rig, delivery, rerouteFor, levelPath, details, trace, frame, carry, bisect, planeBasis, add, scale, cross, dot, norm, len, clamp };
})();
if (typeof module !== 'undefined') module.exports = SwingModel;
