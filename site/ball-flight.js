/* Clubs, D-plane impact and ball flight for the swing lab. Depends on swing-model.js for the delivery.
   Each club's launch behaviour is fitted so that tour-average inputs give tour-average outputs. The tour figures are the widely
   quoted TrackMan PGA Tour averages, entered from memory: treat them as approximate. */
const BallFlight = (() => {
  const M = typeof SwingModel !== 'undefined' ? SwingModel : require('./swing-model.js');
  const { DEG, dot, cross, add, scale, norm } = M;
  const YD = 0.9144, MPH = 0.44704, FT = 0.3048;
  const AIR = { ballR: 0.02135, cd0: 0.21, cd1: 0.30, cl1: 0.50, cl2: 0.20, spinTau: 25, K: 1.225 * Math.PI * 0.02135 * 0.02135 / (2 * 0.04593) };
  const T = { window: 5, minCurve: 2, hook: 15 };
  const DEFAULT_BODY = { shift: 2, lift: 1 };

  /* length: grip pivot to clubhead, m. shaftElev: shaft angle to the ground at impact, seen down the line. plane: default swing plane.
     ballPos: inches forward of chest centre at address. faceShare: how much of the launch direction the face decides.
     tour: club speed (also the default speed, mph), attack angle, launch angle, spin, smash factor, carry, peak height (yd). */
  const CLUBS = [
    { id: 'driver', name: 'Driver', loft: 10.5, length: 1.04, shaftElev: 50, plane: 49, ballPos: 5, faceShare: 0.85, teed: true,
      tour: { speed: 113, aoa: -1.3, launch: 10.9, spin: 2686, smash: 1.48, carry: 275, apex: 32 } },
    { id: 'w3', name: '3-wood', loft: 15, length: 0.99, shaftElev: 53, plane: 52, ballPos: 3.5, faceShare: 0.82, teed: false,
      tour: { speed: 107, aoa: -2.9, launch: 9.2, spin: 3655, smash: 1.48, carry: 243, apex: 30 } },
    { id: 'i5', name: '5-iron', loft: 27, length: 0.865, shaftElev: 59, plane: 58, ballPos: 2.5, faceShare: 0.77, teed: false,
      tour: { speed: 94, aoa: -3.7, launch: 12.1, spin: 5361, smash: 1.41, carry: 194, apex: 31 } },
    { id: 'i7', name: '7-iron', loft: 33, length: 0.84, shaftElev: 62, plane: 61, ballPos: 2, faceShare: 0.75, teed: false,
      tour: { speed: 90, aoa: -4.3, launch: 16.3, spin: 7097, smash: 1.33, carry: 172, apex: 32 } },
    { id: 'i9', name: '9-iron', loft: 41, length: 0.815, shaftElev: 63.5, plane: 63, ballPos: 1, faceShare: 0.71, teed: false,
      tour: { speed: 85, aoa: -4.7, launch: 20.4, spin: 8647, smash: 1.28, carry: 148, apex: 30 } },
    { id: 'pw', name: 'Pitching wedge', loft: 46, length: 0.805, shaftElev: 64, plane: 64, ballPos: 0.5, faceShare: 0.68, teed: false,
      tour: { speed: 83, aoa: -5.0, launch: 24.2, spin: 9304, smash: 1.23, carry: 136, apex: 29 } }
  ];
  const neutral = (club, lean) => ({ club, backPlane: club.plane, backDir: 0, shallow: 0, reroute: 0, lean, ballPos: club.ballPos, ...DEFAULT_BODY });
  const squarePath = s => M.delivery({ ...s, reroute: M.rerouteFor(s, 0) });

  /* Fit each club. The launch angle and attack angle give the tour dynamic loft; with it, smash and spin give two launch constants.
     For clubs hit off the turf the swing model then says how much shaft lean produces the tour attack angle at this ball position.
     A teed club can be swept or hit up at will, so its lean is set to TEED_LEAN instead and its attack angle is left to the model.
     Whatever loft change the lean does not explain is `kick`: shaft bend, face curvature and where on the face the ball is struck. */
  const TEED_LEAN = 3;
  const launchOf = (loft, aoa, share) => Math.atan2((1 - share) * Math.sin(aoa * DEG) + share * Math.sin(loft * DEG), (1 - share) * Math.cos(aoa * DEG) + share * Math.cos(loft * DEG)) / DEG;
  for (const c of CLUBS) {
    const t = c.tour;
    c.tourDynLoft = M.bisect(loft => t.launch - launchOf(loft, t.aoa, c.faceShare), t.launch, 70);
    const spinLoft = (c.tourDynLoft - t.aoa) * DEG;
    c.smashK = t.smash / Math.cos(spinLoft);
    c.spinK = t.spin / (t.speed * Math.sin(spinLoft));
    c.tourLean = c.teed ? TEED_LEAN : M.bisect(lean => t.aoa - squarePath(neutral(c, lean)).aoa, -6, 22);
    c.kick = c.tourDynLoft - c.loft + c.tourLean;
    c.lean = Math.round(c.tourLean * 2) / 2;
  }
  const club = id => CLUBS.find(c => c.id === id);
  // A full input set for a club: its neutral swing at its default speed, face square.
  const defaults = id => { const c = club(id); return { ...neutral(c, c.lean), speed: c.tour.speed, face: 0 }; };
  const dynLoft = s => s.club.loft + s.club.kick - s.lean;

  function impact(vel, s) {
    const c = s.club, L = dynLoft(s) * DEG, F = s.face * DEG;
    const n = [Math.cos(L) * Math.cos(F), -Math.cos(L) * Math.sin(F), Math.sin(L)];
    const spinLoft = Math.acos(Math.min(1, dot(vel, n)));
    const ld = norm(add(scale(vel, 1 - c.faceShare), n, c.faceShare));
    const axis = norm(cross(vel, n));
    return {
      n, ld, axis,
      spinLoft: spinLoft / DEG,
      faceAngle: s.face,
      dynLoft: dynLoft(s),
      ballSpeed: c.smashK * Math.cos(spinLoft) * s.speed * MPH,
      ballMph: c.smashK * Math.cos(spinLoft) * s.speed,
      spinRpm: c.spinK * s.speed * Math.sin(spinLoft),
      launchH: Math.atan2(-ld[1], ld[0]) / DEG,
      launchV: Math.asin(ld[2]) / DEG,
      spinAxis: -Math.atan2(axis[2], Math.hypot(axis[0], axis[1])) / DEG
    };
  }

  function fly(im, dt, keep) {
    let x = 0, y = 0, z = 0, t = 0, apex = 0;
    let vx = im.ballSpeed * im.ld[0], vy = im.ballSpeed * im.ld[1], vz = im.ballSpeed * im.ld[2];
    let w = im.spinRpm * 2 * Math.PI / 60;
    const ax = im.axis[0], ay = im.axis[1], az = im.axis[2], K = AIR.K, g = 9.81;
    const pts = keep ? [[0, 0, 0, 0]] : null;
    const decay = Math.exp(-dt / AIR.spinTau);
    let a0 = 0, a1 = 0, a2 = 0, land = 0;
    const acc = (ux, uy, uz) => {
      const v = Math.hypot(ux, uy, uz), S = AIR.ballR * w / v;
      const Cd = AIR.cd0 + AIR.cd1 * S, Cl = AIR.cl1 * S / (AIR.cl2 + S);
      const lx = ay * uz - az * uy, ly = az * ux - ax * uz, lz = ax * uy - ay * ux;
      const ll = Math.hypot(lx, ly, lz) || 1;
      const kd = K * Cd * v, kl = K * Cl * v * v / ll;
      a0 = -kd * ux + kl * lx; a1 = -kd * uy + kl * ly; a2 = -g - kd * uz + kl * lz;
    };
    while (t < 20) {
      acc(vx, vy, vz);
      const mx = vx + a0 * dt / 2, my = vy + a1 * dt / 2, mz = vz + a2 * dt / 2;
      acc(mx, my, mz);
      const px = x, py = y, pz = z;
      x += mx * dt; y += my * dt; z += mz * dt;
      vx += a0 * dt; vy += a1 * dt; vz += a2 * dt;
      w *= decay; t += dt;
      if (z > apex) apex = z;
      if (z < 0) {
        const f = pz / (pz - z);
        land = Math.atan2(-mz, Math.hypot(mx, my)) / DEG;
        x = px + (x - px) * f; y = py + (y - py) * f; z = 0; t -= dt * (1 - f);
        if (pts) pts.push([x, y, z, t]);
        break;
      }
      if (pts) pts.push([x, y, z, t]);
    }
    return { carryYd: x / YD, sideYd: -y / YD, apexYd: apex / YD, apexFt: apex / FT, landDeg: land, time: t, pts };
  }

  function finish(d, s, dt, keep) {
    const im = impact(d.vel, s), fl = fly(im, dt, keep);
    const curveYd = fl.sideYd - fl.carryYd * Math.tan(im.launchH * DEG);
    return { ...d, ...im, ...fl, curveYd, onTarget: Math.abs(fl.sideYd) <= T.window };
  }
  // The whole chain for one input set: swing, delivery, impact, flight.
  const shot = (s, dt = 0.01, keep = false) => finish(M.delivery(s), s, dt, keep);

  function describe(r) {
    const c = r.curveYd, a = Math.abs(c);
    const shape = a < T.minCurve ? 'straight' : c < 0 ? (a >= T.hook ? 'hook' : 'draw') : (a >= T.hook ? 'slice' : 'fade');
    const start = r.launchH > 0.3 ? 'Push' : r.launchH < -0.3 ? 'Pull' : '';
    let name;
    if (shape === 'straight') name = start ? 'Straight ' + start.toLowerCase() : 'Straight';
    else name = start ? start + '-' + shape : shape[0].toUpperCase() + shape.slice(1);
    const s = Math.abs(r.sideYd);
    const where = s <= T.window ? 'on target' : s.toFixed(0) + ' yd ' + (r.sideYd > 0 ? 'right' : 'left');
    return { name, where, onTarget: s <= T.window, shape };
  }

  return { CLUBS, T, AIR, YD, FT, MPH, DEFAULT_BODY, club, defaults, dynLoft, impact, fly, finish, shot, describe };
})();
if (typeof module !== 'undefined') module.exports = BallFlight;
