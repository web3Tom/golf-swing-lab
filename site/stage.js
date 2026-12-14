/* three.js stage for the swing lab: a stick-figure golfer with a moving chest, the two-point club and its traces,
   the backswing and delivery planes, the impact vectors and the ball flight.
   Model axes (x to target, y toward the golfer, z up) are mapped to three.js axes by P() and PV(). */
const SwingStage = (() => {
  function init(ctx) {
    const { M, B, COL, state, reduceMotion, fmt, els } = ctx, { DEG, IN, BODY } = M, { T, YD, FT } = B;
    const { sgn, lr, inches } = fmt;
    const { canvas, stageEl, labelsEl, farNote, phaseEl, views, playBtn, zoomIn, zoomOut } = els;
    const clamp = M.clamp;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c1315);
    scene.fog = new THREE.Fog(0x0c1315, 300, 720);
    const camera = new THREE.PerspectiveCamera(32, 1.6, 0.05, 1500);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x20302c, 0.95));
    const sun = new THREE.DirectionalLight(0xffffff, 0.7); sun.position.set(-3, 6, 4); scene.add(sun);
    const P = (x, y, z) => new THREE.Vector3(x, z, -y);
    const PV = a => new THREE.Vector3(a[0], a[2], -a[1]);
    const UP = new THREE.Vector3(0, 1, 0);
    const basic = (color, o = {}) => new THREE.MeshBasicMaterial({ color, ...o });
    const BR = B.AIR.ballR, LAT = 3; // LAT: sideways exaggeration of the ball-flight geometry only
    const bc = P(0, 0, BR), PB = a => PV(a).add(bc); // club and body positions are measured from the ball's centre

    // ground, grid, corridor, target line
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 900), basic(0x122420));
    ground.rotation.x = -Math.PI / 2; ground.position.set(500, -0.002, 0); scene.add(ground);
    const gridPts = [];
    for (let i = -8; i <= 16; i++) gridPts.push(P(i * 0.25, -2, 0), P(i * 0.25, 2, 0));
    for (let j = -8; j <= 8; j++) gridPts.push(P(-2, j * 0.25, 0), P(4, j * 0.25, 0));
    scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(gridPts), new THREE.LineBasicMaterial({ color: 0x1f3a34 })));
    const farPts = [];
    for (let d = 25; d <= 325; d += 25) farPts.push(P(d * YD, -40, 0), P(d * YD, 40, 0));
    scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(farPts), new THREE.LineBasicMaterial({ color: 0x1f3a34 })));
    const corridor = new THREE.Mesh(new THREE.PlaneGeometry(310, 2 * T.window * YD * LAT), basic(COL.good, { transparent: true, opacity: 0.13, depthWrite: false }));
    corridor.rotation.x = -Math.PI / 2; corridor.position.set(155, 0.004, 0); scene.add(corridor);
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([P(-2.5, 0, 0.003), P(320, 0, 0.003)]), new THREE.LineBasicMaterial({ color: 0xd7dedb })));

    // thick segments and arrows
    function tube(color, radius, o = {}) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12, 1), basic(color, o)); m.userData.r = radius; scene.add(m); return m;
    }
    const tmp = new THREE.Vector3();
    function setTube(m, a, b) {
      tmp.copy(b).sub(a); const len = Math.max(tmp.length(), 1e-6);
      m.position.copy(a).addScaledVector(tmp, 0.5); m.scale.set(m.userData.r, len, m.userData.r);
      m.quaternion.setFromUnitVectors(UP, tmp.normalize());
    }
    function arrow(color, radius) {
      const o = { depthTest: false, transparent: true };
      const shaft = tube(color, radius, o), head = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 14), basic(color, o));
      shaft.renderOrder = head.renderOrder = 5; scene.add(head);
      return { set(a, b) {
        const d = b.clone().sub(a), len = d.length(); if (len < 1e-4) { shaft.visible = head.visible = false; return; }
        shaft.visible = head.visible = true; d.normalize();
        const hl = Math.min(radius * 9, len * 0.5), neck = b.clone().addScaledVector(d, -hl);
        setTube(shaft, a, neck); head.scale.set(radius * 3.2, hl, radius * 3.2);
        head.position.copy(neck).addScaledVector(d, hl / 2); head.quaternion.setFromUnitVectors(UP, d);
      }, show(v) { shaft.visible = head.visible = v; } };
    }

    // delivery plane (sheet) and backswing plane (outline), swing-direction line, low point
    const PW = 2.9, PH = 2.35;
    const rim = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(c => new THREE.Vector3(c[0] * PW / 2, c[1] * PH / 2, 0));
    const rimLine = (color, opacity) => new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(rim), new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
    const planeGroup = new THREE.Group(), backGroup = new THREE.Group();
    planeGroup.add(new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), basic(COL.plane, { transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false })), rimLine(COL.plane, 0.55));
    backGroup.add(rimLine(COL.back, 0.6));
    scene.add(planeGroup, backGroup);
    const m4 = new THREE.Matrix4();
    function placePlane(group, pl, k) {
      m4.makeBasis(PV(pl.h), PV(pl.u), PV(pl.n)); group.quaternion.setFromRotationMatrix(m4);
      group.scale.setScalar(k); group.position.copy(bc).addScaledVector(PV(pl.u), PH * k / 2);
    }
    const dirLine = tube(COL.plane, 0.005);
    const lowDot = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.004, 24), basic(COL.plane)); scene.add(lowDot);

    // traces of the clubhead and the butt end, one tube per phase so each can be revealed as the swing plays; the chest's own path as a line
    const SEG = 96, RAD = 6;
    const makeTrace = (color, radius, opacity) => ({ mesh: null, cum: [0], color, radius, opacity });
    const traces = {
      headBack: makeTrace(COL.back, 0.006, 0.9), headDown: makeTrace(COL.path, 0.008, 1), headThrough: makeTrace(COL.path, 0.006, 0.45),
      buttBack: makeTrace(COL.butt, 0.004, 0.5), buttDown: makeTrace(COL.butt, 0.006, 1), buttThrough: makeTrace(COL.butt, 0.004, 0.5)
    };
    function setTrace(tr, pts) {
      if (tr.mesh) { tr.mesh.geometry.dispose(); scene.remove(tr.mesh); }
      tr.cum = [0];
      for (let i = 1; i < pts.length; i++) tr.cum.push(tr.cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
      tr.mesh = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), SEG, tr.radius, RAD), basic(tr.color, { transparent: tr.opacity < 1, opacity: tr.opacity }));
      scene.add(tr.mesh);
    }
    function reveal(tr, frac) { // frac: share of the phase's hand angle already travelled
      const n = tr.cum.length - 1, f = clamp(frac, 0, 1) * n, i = Math.min(n - 1, Math.floor(f));
      const len = tr.cum[i] + (tr.cum[i + 1] - tr.cum[i]) * (f - i);
      tr.mesh.visible = frac > 0.002;
      tr.mesh.geometry.setDrawRange(0, Math.ceil(len / tr.cum[n] * SEG) * RAD * 6);
    }
    const chestLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: COL.fig })); scene.add(chestLine);

    // ground projections of path and face, start line
    const pathRay = tube(COL.path, 0.005), faceRay = tube(COL.face, 0.005);
    const startLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([P(0, 0, 0), P(1, 0, 0)]), new THREE.LineBasicMaterial({ color: COL.chalk, transparent: true, opacity: 0.55 }));
    scene.add(startLine);

    // D-plane vectors and wedge
    const pathArrow = arrow(COL.path, 0.009), faceArrow = arrow(COL.face, 0.009), launchArrow = arrow(COL.chalk, 0.007);
    const wedgeGeo = new THREE.BufferGeometry(); wedgeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    const wedge = new THREE.Mesh(wedgeGeo, basic(COL.chalk, { transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthTest: false, depthWrite: false }));
    wedge.renderOrder = 4; scene.add(wedge);

    // ball and club (head, shaft, grip, butt marker)
    const ball = new THREE.Mesh(new THREE.SphereGeometry(BR, 24, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })); scene.add(ball);
    const headGroup = new THREE.Group();
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.046, 0.014), new THREE.MeshStandardMaterial({ color: 0xc4ced2, metalness: 0.6, roughness: 0.35 }));
    const faceSkin = new THREE.Mesh(new THREE.PlaneGeometry(0.072, 0.04), basic(COL.face)); faceSkin.position.z = 0.0075;
    headGroup.add(blade, faceSkin); scene.add(headGroup);
    const shaftMesh = tube(0xaab4b8, 0.0045), gripMesh = tube(0x2b3438, 0.009);
    const buttDot = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), basic(COL.butt)); scene.add(buttDot);

    // the golfer: head, shoulders, spine, legs, both arms. The lead arm is the first lever, so it is drawn brightest.
    const fig = o => ({ transparent: true, opacity: o });
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.095, 20, 14), basic(COL.fig, fig(0.85))); scene.add(skull);
    const neck = tube(COL.fig, 0.012, fig(0.85)), shoulders = tube(COL.fig, 0.014, fig(0.85)), spine = tube(COL.fig, 0.014, fig(0.85));
    const legs = [tube(COL.fig, 0.011, fig(0.55)), tube(COL.fig, 0.011, fig(0.55))];
    const leadArm = tube(COL.arm, 0.011), trailArm = tube(COL.fig, 0.007, fig(0.5));
    const hubDot = new THREE.Mesh(new THREE.SphereGeometry(0.024, 16, 12), basic(COL.fig)); scene.add(hubDot);
    const lagLine = tube(COL.arm, 0.0028, fig(0.55)); // the lead arm's line carried on past the hands at impact: the shaft trails it by the lag angle

    // flight: thin line near, thick tube far, landing ring, flag, goal height bar
    const flightLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: COL.chalk })); scene.add(flightLine);
    let tracer = null;
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.15, 40), basic(COL.chalk, { side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
    ring.rotation.x = -Math.PI / 2; scene.add(ring);
    const flag = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 4.2, 8), basic(0xe9eeec)); pole.position.y = 2.1;
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.9), basic(COL.good, { side: THREE.DoubleSide })); cloth.position.set(0, 3.7, -0.78); cloth.rotation.y = Math.PI / 2;
    flag.add(pole, cloth); scene.add(flag);
    const goalBar = tube(COL.good, 0.16, fig(0.8));

    // labels
    const labels = [];
    function addLabel(cls, zone, text) {
      const el = document.createElement('div'); el.className = 'lbl ' + cls; el.textContent = text; labelsEl.appendChild(el);
      const lab = { el, zone, pos: new THREE.Vector3(), on: true, dx: 8, dy: -10 }; labels.push(lab); return lab;
    }
    const L = {
      path: addLabel('path', 'near', 'Club path'), face: addLabel('face', 'near', 'Face normal'), launch: addLabel('ball', 'near', 'Launch'),
      low: addLabel('plane', 'near', 'Low point'), plane: addLabel('plane', 'near', 'Delivery plane'), back: addLabel('back', 'near', 'Backswing plane'),
      butt: addLabel('butt', 'near', 'Butt end'), lag: addLabel('arm', 'near', 'Lag'), chest: addLabel('', 'near', 'Chest'),
      target: addLabel('good', 'far', 'Target'), finish: addLabel('ball', 'far', ''), apex: addLabel('ball', 'far', ''), goal: addLabel('good', 'far', '')
    };
    L.low.dy = 10; L.face.dy = -28; L.finish.dy = 14; L.butt.dx = 10; L.butt.dy = -22; L.lag.dy = 8; L.chest.dx = 12; L.goal.dy = -24; L.apex.dy = 10;

    // geometry that depends on the current swing and shot
    let G = null;
    function update(c) {
      const s = c.shot, g = s.g, det = c.det, k = state.club.length / 0.84, same = state.shallow === 0 && state.reroute === 0;
      placePlane(planeGroup, g.dp, k); placePlane(backGroup, g.bp, k); backGroup.visible = !same;
      setTube(dirLine, P(-s.h[0] * 1.7, -s.h[1] * 1.7, 0.004), P(s.h[0] * 2.6, s.h[1] * 2.6, 0.004));
      lowDot.position.copy(P(det.low.C[0], det.low.C[1], 0.003));
      const tr = c.trace, heads = n => tr[n].map(q => PB(q.C)), butts = n => tr[n].map(q => PB(q.butt));
      setTrace(traces.headBack, heads('back')); setTrace(traces.headDown, heads('down')); setTrace(traces.headThrough, heads('through'));
      setTrace(traces.buttBack, butts('back')); setTrace(traces.buttDown, butts('down')); setTrace(traces.buttThrough, butts('through'));
      chestLine.geometry.dispose();
      chestLine.geometry = new THREE.BufferGeometry().setFromPoints([...tr.back, ...tr.down, ...tr.through].map(q => PB(q.hub)));
      const q0 = g.pose(g.psi0), sh = PB(q0.leadShoulder), hands = PB(q0.H);
      const beyond = hands.clone().add(hands.clone().sub(sh).normalize().multiplyScalar(state.club.length));
      setTube(lagLine, hands, beyond); L.lag.pos.copy(hands).lerp(beyond, 0.55);
      L.lag.el.textContent = 'Lag ' + (s.lagDeg < -0.05 ? '−' : '') + Math.abs(s.lagDeg).toFixed(1) + '°, hands ' + inches(s.handsAheadIn, 'ahead', 'behind', 'level');
      const feetX = -state.ballPos * IN, feetY = q0.pelvis[1] - 0.13;
      const wood = state.club.loft < 20;
      blade.scale.set(wood ? 1.3 : 1, wood ? 1.15 : 1, wood ? 4.5 : 1); blade.position.z = wood ? -0.025 : 0; faceSkin.scale.set(wood ? 1.3 : 1, wood ? 1.15 : 1, 1);
      const ph = s.path * DEG, fh = s.faceAngle * DEG, lh = s.launchH * DEG;
      setTube(pathRay, P(0, 0, 0.006), P(3.2 * Math.cos(ph), -3.2 * Math.sin(ph), 0.006));
      setTube(faceRay, P(0, 0, 0.008), P(3.2 * Math.cos(fh), -3.2 * Math.sin(fh), 0.008));
      const carry = s.carryYd * YD;
      startLine.geometry.setFromPoints([P(0, 0, 0.01), P(carry * 1.05, -Math.tan(lh) * carry * 1.05 * LAT, 0.01)]);
      const pts = s.pts.map(p => P(p[0], p[1], p[2] + BR));
      flightLine.geometry.dispose(); flightLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);
      if (tracer) { tracer.geometry.dispose(); scene.remove(tracer); }
      const step = Math.max(1, Math.floor(pts.length / 70));
      const cp = s.pts.filter((_, i) => i % step === 0 || i === s.pts.length - 1).map(p => P(p[0], p[1] * LAT, p[2] + BR));
      tracer = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cp), 90, 0.2, 6), basic(COL.chalk)); scene.add(tracer);
      const land = s.pts[s.pts.length - 1], top = s.pts.reduce((a, p) => p[2] > a[2] ? p : a, s.pts[0]);
      ring.position.copy(P(land[0], land[1] * LAT, 0.02));
      flag.position.copy(P(carry, 0, 0));
      const goalZ = c.goalFt ? c.goalFt * FT : 0;
      // a crossbar at the goal height, over the ball's highest point
      if (goalZ) { setTube(goalBar, P(top[0], -16, goalZ), P(top[0], 16, goalZ)); L.goal.pos.copy(P(top[0], -16, goalZ)); L.goal.el.textContent = 'Goal ' + c.goalFt.toFixed(0) + ' ft'; }
      L.apex.pos.copy(P(top[0], top[1] * LAT, top[2])); L.apex.el.textContent = 'Peak ' + s.apexFt.toFixed(0) + ' ft';
      L.low.pos.copy(P(det.low.C[0], det.low.C[1], 0));
      L.plane.pos.copy(bc).addScaledVector(PV(g.dp.u), PH * k * 0.96).addScaledVector(PV(g.dp.h), -PW * k * 0.46);
      L.back.pos.copy(bc).addScaledVector(PV(g.bp.u), PH * k * 0.86).addScaledVector(PV(g.bp.h), PW * k * 0.46);
      L.low.el.textContent = 'Low point ' + inches(det.lowIn, 'ahead', 'behind', 'at the ball');
      L.plane.el.textContent = (same ? 'Backswing and delivery plane ' : 'Delivery plane ') + g.dp.tilt.toFixed(1) + '°' + (Math.abs(g.dp.dir) >= 0.05 ? ', aimed ' + lr(g.dp.dir) : '');
      L.back.el.textContent = 'Backswing plane ' + g.bp.tilt.toFixed(1) + '°';
      L.path.el.textContent = 'Club path ' + sgn(s.path); L.face.el.textContent = 'Face ' + sgn(s.faceAngle);
      L.target.pos.copy(P(carry, 0, 4.6)); L.finish.pos.copy(P(land[0], land[1] * LAT, 0.4));
      L.finish.el.textContent = c.desc.name + ', ' + s.carryYd.toFixed(0) + ' yd, ' + (Math.abs(s.sideYd) < 0.5 ? 'on the line' : Math.abs(s.sideYd).toFixed(0) + ' yd ' + (s.sideYd > 0 ? 'right' : 'left'));
      // rigid club frame at impact: the face and its two in-face axes, to be carried round the swing with the club
      const toe = M.norm(M.cross(s.n, [0, 0, 1])), heel = M.scale(toe, -1), upF = M.cross(heel, s.n);
      G = { s, g, heel, upF, at: M.frame(q0), carry, apex: s.apexYd * YD, npts: pts.length, goalZ, same, feet: [P(feetX + 0.23, feetY, 0), P(feetX - 0.23, feetY, 0)] };
    }

    // camera
    const cam = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), mode: 'auto', zoom: 1, init: false };
    const preset = name => {
      const c = G ? G.carry : 150, a = G ? Math.max(G.apex, G.goalZ) : 30;
      switch (name) {
        case 'impact': return [P(-2.7, -2.5, 1.55), P(0.3, 0.15, 0.6)];
        case 'top': return [P(-0.3, 0, 6.4), P(0.95, 0.05, 0)];
        case 'dtl': return [P(-6.6, 0.42, 1.25), P(0, 0.5, 1.08)];
        case 'faceon': return [P(0, -7.2, 1.2), P(0, 0.4, 1.05)];
        case 'flight': return [P(-30 - c * 0.05, 26, 14 + a * 0.3), P(c * 0.5, 0, a * 0.35)];
        default: return [P(-5.0, -3.2, 2.1), P(0, 0.5, 1.0)];
      }
    };
    const orbit = { on: false, x: 0, y: 0 };
    function setViewButtons() { for (const b of views.children) b.setAttribute('aria-pressed', b.dataset.view === cam.mode); }
    function toFree() { if (cam.mode !== 'free') { cam.mode = 'free'; setViewButtons(); } }
    canvas.addEventListener('pointerdown', e => { orbit.on = true; orbit.x = e.clientX; orbit.y = e.clientY; canvas.classList.add('dragging'); canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      if (!orbit.on) return;
      const dx = e.clientX - orbit.x, dy = e.clientY - orbit.y; orbit.x = e.clientX; orbit.y = e.clientY;
      if (Math.abs(dx) + Math.abs(dy) === 0) return;
      toFree();
      const off = cam.pos.clone().sub(cam.tgt), sph = new THREE.Spherical().setFromVector3(off);
      sph.theta -= dx * 0.006; sph.phi = clamp(sph.phi - dy * 0.006, 0.06, 1.54);
      cam.pos.copy(cam.tgt).add(off.setFromSpherical(sph));
    });
    const endDrag = () => { orbit.on = false; canvas.classList.remove('dragging'); };
    canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag);
    function zoomBy(f) {
      if (cam.mode === 'free') { const off = cam.pos.clone().sub(cam.tgt); cam.pos.copy(cam.tgt).addScaledVector(off, f); }
      else cam.zoom = clamp(cam.zoom * f, 0.4, 2.5);
    }
    zoomIn.addEventListener('click', () => zoomBy(0.82));
    zoomOut.addEventListener('click', () => zoomBy(1.22));
    for (const b of views.children) b.addEventListener('click', () => { cam.mode = b.dataset.view; cam.zoom = 1; setViewButtons(); });

    // timeline: backswing, downswing, impact and follow-through, ball flight, hold. Swing timing is for viewing, not measured.
    const T_TOP = 1.7, T_IMP = 2.9, T_THRU = 1.4, T_FLY = 4.5, T_LAND = 8.1, T_BACK = 9.9, LOOP = 10.5, DOWN_POW = 2.2;
    let clock = reduceMotion ? T_IMP + 1.0 : 0, playing = !reduceMotion, last = performance.now(), lastFar = false, phaseName = '';
    function setPlaying(v) { playing = v; playBtn.textContent = v ? 'Pause' : 'Play'; }
    playBtn.addEventListener('click', () => setPlaying(!playing));
    setPlaying(playing);
    const easeOut = u => 1 - Math.pow(1 - u, 3), easeIn = u => u * u, easeInOut = u => u * u * (3 - 2 * u);
    const v1 = new THREE.Vector3(), v2 = new THREE.Vector3();

    function swingAt(t, psi0) { // hand angle, phase and how far each phase's trace has got
      if (t < T_TOP) { const u = easeInOut(t / T_TOP); return { phase: 'back', psi: psi0 + (BODY.top - psi0) * u, back: u, down: 0, through: 0 }; }
      if (t < T_IMP) { const u = Math.pow((t - T_TOP) / (T_IMP - T_TOP), DOWN_POW); return { phase: 'down', psi: BODY.top + (psi0 - BODY.top) * u, back: 1, down: u, through: 0 }; }
      const u = easeOut(Math.min(1, (t - T_IMP) / T_THRU));
      return { phase: 'down', psi: psi0 + (BODY.finish - psi0) * u, back: 1, down: 1, through: u };
    }

    function drawGolfer(q, F) {
      const s = G.s, turn = v => PV(M.carry(v, G.at, F));
      const n = turn(s.n), heel = turn(G.heel), upF = turn(G.upF), headPos = PB(q.C), buttPos = PB(q.butt), hands = PB(q.H), hub = PB(q.hub), pelvis = PB(q.pelvis);
      m4.makeBasis(heel, upF, n); headGroup.quaternion.setFromRotationMatrix(m4);
      headGroup.position.copy(headPos).addScaledVector(n, -0.008);
      v1.copy(headPos).addScaledVector(heel, 0.036).addScaledVector(upF, -0.012);
      setTube(shaftMesh, v1, buttPos);
      v2.copy(buttPos).addScaledVector(PV(q.d), 0.26); setTube(gripMesh, buttPos, v2);
      buttDot.position.copy(buttPos); L.butt.pos.copy(buttPos);
      skull.position.copy(PB(q.head)); hubDot.position.copy(hub); L.chest.pos.copy(hub);
      setTube(neck, hub, skull.position); setTube(spine, hub, pelvis);
      setTube(shoulders, PB(q.trailShoulder), PB(q.leadShoulder));
      setTube(leadArm, PB(q.leadShoulder), hands); setTube(trailArm, PB(q.trailShoulder), hands);
      setTube(legs[0], pelvis, G.feet[0]); setTube(legs[1], pelvis, G.feet[1]);
    }

    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (playing) clock = (clock + dt) % LOOP;
      if (!G) { requestAnimationFrame(frame); return; }
      const s = G.s, t = clock;
      const sw = swingAt(t, G.g.psi0), q = G.g.pose(sw.psi, sw.phase);
      drawGolfer(q, M.frame(q));
      reveal(traces.headBack, sw.back); reveal(traces.buttBack, sw.back);
      reveal(traces.headDown, sw.down); reveal(traces.buttDown, sw.down);
      reveal(traces.headThrough, sw.through); reveal(traces.buttThrough, sw.through);
      const name = t < T_TOP ? 'Backswing' : t < T_IMP ? 'Downswing' : t < T_FLY ? 'Impact' : t < T_LAND ? 'Ball flight' : 'Landed';
      if (name !== phaseName) { phaseName = name; phaseEl.textContent = name; }
      // ball along its flight
      let simT = 0;
      if (t >= T_IMP && t < T_FLY) simT = 0.05 * easeIn((t - T_IMP) / (T_FLY - T_IMP));
      else if (t >= T_FLY && t < T_LAND) simT = 0.05 + (s.time - 0.05) * Math.pow((t - T_FLY) / (T_LAND - T_FLY), 1.35);
      else if (t >= T_LAND) simT = s.time;
      const still = reduceMotion && !playing && lastFar; // no animation: show the finished flight in the far view
      if (still) simT = s.time;
      // D-plane vectors grow after impact
      const grow = t < T_IMP ? 0 : easeOut(Math.min(1, (t - T_IMP) / 0.45));
      const show = grow > 0.01;
      pathArrow.show(show); faceArrow.show(show); launchArrow.show(show); wedge.visible = show;
      if (show) {
        const pe = bc.clone().addScaledVector(PV(s.vel), 0.9 * grow), fe = bc.clone().addScaledVector(PV(s.n), 0.9 * grow), le = bc.clone().addScaledVector(PV(s.ld), 1.45 * grow);
        pathArrow.set(bc, pe); faceArrow.set(bc, fe); launchArrow.set(bc, le);
        const pa = wedgeGeo.attributes.position; pa.setXYZ(0, bc.x, bc.y, bc.z); pa.setXYZ(1, pe.x, pe.y, pe.z); pa.setXYZ(2, fe.x, fe.y, fe.z); pa.needsUpdate = true;
        L.path.pos.copy(pe); L.face.pos.copy(fe); L.launch.pos.copy(le);
      }
      L.path.on = L.face.on = L.launch.on = show;
      // camera
      const autoView = t < T_IMP - 0.05 || t >= T_BACK ? 'swing' : t < T_FLY - 0.15 ? 'impact' : 'flight';
      if (cam.mode !== 'free') {
        const [pp, tt] = preset(cam.mode === 'auto' ? autoView : cam.mode);
        pp.sub(tt).multiplyScalar(cam.zoom).add(tt);
        if (!cam.init || reduceMotion) { cam.pos.copy(pp); cam.tgt.copy(tt); cam.init = true; }
        else { const k = 1 - Math.exp(-dt * 3.6); cam.pos.lerp(pp, k); cam.tgt.lerp(tt, k); }
      }
      camera.position.copy(cam.pos); camera.lookAt(cam.tgt);
      const dist = camera.position.distanceTo(bc), far = dist > 13, lat = far ? LAT : 1, close = dist < 4.6;
      const fi = clamp(simT / s.time, 0, 1) * (s.pts.length - 1), i0 = Math.floor(fi), i1 = Math.min(s.pts.length - 1, i0 + 1), ff = fi - i0;
      const a = s.pts[i0], b = s.pts[i1];
      ball.position.copy(P(a[0] + (b[0] - a[0]) * ff, (a[1] + (b[1] - a[1]) * ff) * lat, a[2] + (b[2] - a[2]) * ff + BR));
      if (farNote.hidden === far) farNote.hidden = !far;
      startLine.visible = far;
      ball.scale.setScalar(clamp(camera.position.distanceTo(ball.position) * 0.0042 / BR, 1, 60));
      const drawn = Math.max(2, Math.round(clamp(simT / s.time, 0, 1) * G.npts));
      flightLine.geometry.setDrawRange(0, drawn); flightLine.visible = !far && simT > 0;
      tracer.visible = far && simT > 0; tracer.geometry.setDrawRange(0, Math.floor(clamp(simT / s.time, 0, 1) * 90) * 36);
      const landed = t >= T_LAND || still;
      ring.visible = L.finish.on = landed; lastFar = far;
      goalBar.visible = L.goal.on = far && G.goalZ > 0; L.apex.on = simT > s.time * 0.5;
      L.butt.on = L.plane.on = L.chest.on = !close; L.back.on = !close && !G.same; L.lag.on = !far; // wide-view labels step aside in the close-up
      // labels
      const w = stageEl.clientWidth, h = stageEl.clientHeight;
      for (const lab of labels) {
        let vis = lab.on && (lab.zone === 'far') === far;
        if (vis) { v1.copy(lab.pos).project(camera); vis = v1.z < 1 && Math.abs(v1.x) < 0.98 && Math.abs(v1.y) < 0.95; }
        lab.el.style.display = vis ? '' : 'none';
        if (vis) lab.el.style.transform = 'translate(' + ((v1.x * 0.5 + 0.5) * w + lab.dx).toFixed(1) + 'px,' + ((-v1.y * 0.5 + 0.5) * h + lab.dy).toFixed(1) + 'px)';
      }
      renderer.render(scene, camera);
      requestAnimationFrame(frame);
    }
    function resize() {
      const w = stageEl.clientWidth, h = stageEl.clientHeight;
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 1.45 ? 40 : 32; camera.updateProjectionMatrix();
    }
    new ResizeObserver(resize).observe(stageEl); resize();
    requestAnimationFrame(frame);
    return { update, setPlaying, seek(t) { clock = ((t % LOOP) + LOOP) % LOOP; cam.init = false; }, view(name) { cam.mode = name; cam.zoom = 1; cam.init = false; setViewButtons(); } };
  }
  return { init };
})();
