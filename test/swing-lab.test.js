/* Checks for the swing lab model. Run from the repository root with: node --test */
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../site/swing-model.js');
const B = require('../site/ball-flight.js');
const O = require('../site/optimizer.js');

const IDS = B.CLUBS.map(c => c.id);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b} ± ${tol}, got ${a}`);
const dist = (a, b) => M.len(M.add(a, b, -1));
const variants = id => {
  const s = B.defaults(id);
  return [s, { ...s, shallow: 10, reroute: 4 }, { ...s, shallow: -5, reroute: -6, backDir: 5 }, { ...s, lean: 0, ballPos: s.ballPos + 3 },
    { ...s, lean: 14, ballPos: s.ballPos - 3, shift: 5, lift: 2.5 }, { ...s, backPlane: 45, shallow: 15, shift: 0, lift: 0 }, { ...s, backPlane: 75, shallow: -6, backDir: -6 }];
};
const all = () => IDS.flatMap(variants);

test('the clubhead is on the ball at impact, with the stated lean and shaft angle', () => {
  for (const s of all()) {
    const g = M.rig(s), q = g.pose(g.psi0);
    near(M.len(q.C), 0, 1e-9, 'head at ball');
    near(Math.atan2(q.H[0], q.H[2]) / M.DEG, s.lean, 1e-6, 'lean');
    near(Math.atan2(q.H[2], q.H[1]) / M.DEG, s.club.shaftElev, 1e-6, 'shaft angle down the line');
  }
});

test('club length, butt length and hand radius hold through the whole swing', () => {
  for (const s of all()) {
    const tr = M.trace(s, 40), g = M.rig(s);
    for (const q of [...tr.back, ...tr.down, ...tr.through]) {
      near(dist(q.H, q.C), s.club.length, 1e-9, 'club length');
      near(dist(q.H, q.butt), M.BODY.butt, 1e-9, 'butt');
      near(dist(q.H, q.hub), M.BODY.handRadius, 1e-9, 'hand radius');
      if (q.phase === 'down' && Math.abs(q.psi) <= M.BODY.blendEnd) { // planar through the ball, on the delivery plane
        near(M.dot(q.C, g.dp.n), 0, 1e-9, 'head on the delivery plane');
        assert.ok(Math.abs(M.dot(q.H, g.dp.n)) < M.BODY.reach * s.club.length, 'plane within reach');
      }
      for (const k of ['head', 'leadShoulder', 'trailShoulder', 'pelvis']) assert.ok(q[k].every(Number.isFinite), k);
    }
  }
});

test('the motion is continuous, including the change of direction at the top', () => {
  for (const s of all()) {
    const tr = M.trace(s, 200);
    for (const k of ['back', 'down', 'through']) for (let i = 1; i < tr[k].length; i++) {
      assert.ok(dist(tr[k][i].C, tr[k][i - 1].C) < 0.07, `${s.club.id} ${k} head jump at ${i}`);
      assert.ok(dist(tr[k][i].hub, tr[k][i - 1].hub) < 0.01, `${s.club.id} ${k} hub jump at ${i}`);
    }
    const top = [tr.back[tr.back.length - 1], tr.down[0]];
    near(dist(top[0].C, top[1].C), 0, 1e-9, 'head at the top');
    near(dist(top[0].hub, top[1].hub), 0, 1e-9, 'hub at the top');
  }
});

test('with no shallowing and no re-route the downswing is delivered on the backswing plane', () => {
  const s = { ...B.defaults('i7'), backPlane: 57, backDir: 3 }, d = M.delivery(s);
  assert.equal(d.planeTilt, 57); assert.equal(d.swingDir, 3);
  const s2 = { ...s, shallow: 6, reroute: -2 }, d2 = M.delivery(s2);
  assert.equal(d2.planeTilt, 51); assert.equal(d2.swingDir, 1);
  for (const [v, tilt, dir] of [[s, 57, 3], [s2, 51, 1]]) { // the clubhead really is on that plane, and travelling in it, from mid-downswing to the ball
    const g = M.rig(v), n = M.planeBasis(tilt, dir).n;
    for (const psi of [M.BODY.blendEnd, 20, g.psi0]) near(M.dot(g.pose(psi).C, n), 0, 1e-9, 'on the plane at ' + psi);
    near(M.dot(M.delivery(v).vel, n), 0, 1e-5, 'travelling in the plane');
  }
  const coming = g => g.pose(90).C, same = M.rig(s), shallowed = M.rig({ ...s, shallow: 6 });
  near(M.dot(coming(same), M.planeBasis(57, 3).n), 0, 1e-9, 'early downswing is still on the backswing plane when nothing changes');
  assert.ok(Math.abs(M.dot(coming(shallowed), M.planeBasis(57, 3).n)) > 0.01, 'and off it once the downswing shallows');
});

test('a swing keeps its own inputs: changing the caller\'s object afterwards does not change it', () => {
  const s = { ...B.defaults('i7'), shallow: 4, reroute: 2 }, before = M.rig(s).pose(80).C.slice(), head = M.details(s).headBehindIn;
  s.reroute = -2; s.shallow = 0;
  const again = { ...s, shallow: 4, reroute: 2 };
  assert.deepEqual(M.rig(again).pose(80).C, before);
  assert.equal(M.details(again).headBehindIn, head);
});

test('shallowing drops the clubhead further behind the hands at shaft-level', () => {
  const s = B.defaults('i7');
  let prev = -Infinity;
  for (const shallow of [-6, 0, 6, 12]) { const h = M.details({ ...s, shallow }).headBehindIn; assert.ok(h > prev + 1); prev = h; }
});

test('impact velocity obeys the rigid club and the hands move at the stated share of clubhead speed', () => {
  for (const s of all()) {
    const g = M.rig(s), { dC, dH, share } = g.speeds(), q = g.pose(g.psi0);
    near(share, M.BODY.handShare, 1e-6, 'hand share');
    near(M.dot(M.add(dC, dH, -1), q.d) / M.len(dC), 0, 1e-5, 'rigid club');
    near(M.dot(M.norm(dC), g.dp.n), 0, 1e-5, 'head travels in the delivery plane');
  }
});

test('for a given club path, attack angle does not depend on the plane tilt', () => {
  const s = B.defaults('i7'), at = shallow => { const v = { ...s, shallow }; return M.delivery({ ...v, reroute: M.rerouteFor(v, 2) }); };
  const a = at(-8), b = at(14);
  near(a.path, 2, 1e-5); near(b.path, 2, 1e-5);
  near(a.aoa, b.aoa, 1e-3, 'attack');
});

test('lag: the hands lead the ball and the shaft trails the lead arm, more so with more lean', () => {
  const s = B.defaults('i7'), d = M.delivery(s);
  assert.ok(d.lagDeg > 2 && d.lagDeg < 12, 'lag ' + d.lagDeg);
  assert.ok(d.handsAheadIn > 2 && d.handsAheadIn < 7, 'hands ahead ' + d.handsAheadIn);
  assert.ok(M.delivery({ ...s, lean: s.lean + 3 }).lagDeg > d.lagDeg + 1);
  assert.ok(M.delivery({ ...s, lean: s.lean + 3 }).handsAheadIn > d.handsAheadIn + 1);
});

test('the chest moves: back from the target, forward by impact, and rising through the ball', () => {
  const s = B.defaults('i7'), g = M.rig(s), tr = M.trace(s, 60);
  const address = tr.back[0].hub, top = tr.down[0].hub, impact = g.pose(g.psi0).hub;
  near((impact[0] - address[0]) / M.IN, s.shift, 1e-6, 'shift');
  near((address[0] - top[0]) / M.IN, M.BODY.sway, 1e-6, 'sway');
  near(dist(tr.back[0].C, [0, 0, 0]), 0, 1e-9, 'head on the ball at address');
  const lowest = Math.min(...tr.down.map(q => q.hub[2]));
  near((impact[2] - lowest) / M.IN, s.lift, 1e-3, 'lift');
  assert.ok(g.pose(g.psi0 - 0.01).hub[2] > g.pose(g.psi0 + 0.01).hub[2], 'still rising at impact');
  const still = { ...s, lift: 0, shift: 0 }, gs = M.rig(still);
  near(gs.pose(60).hub[2], gs.pose(gs.psi0).hub[2], 1e-12, 'no lift, no height change');
  assert.ok(M.delivery({ ...s, lift: 2 }).aoa > M.delivery({ ...s, lift: 0 }).aoa + 0.5, 'lift shallows the attack');
});

test('level-strike path gives a level clubhead and follows the shaft-angle slope', () => {
  for (const id of ['i5', 'i7', 'pw']) {
    const s = B.defaults(id), lv = M.levelPath(s);
    near(M.delivery({ ...s, reroute: M.rerouteFor(s, lv.path) }).aoa, 0, 0.02, 'level');
    near(lv.slope, 1 / Math.tan(s.club.shaftElev * M.DEG), 0.06, 'slope');
  }
});

// Attack, launch, spin and smash are what the fit was built from, so they only guard the fit code. Carry and peak height are the independent checks.
test('each club reproduces its tour numbers at tour speed', () => {
  for (const c of B.CLUBS) {
    const s = { ...B.defaults(c.id), lean: c.tourLean }, r = B.shot({ ...s, reroute: M.rerouteFor(s, 0) });
    near(r.carryYd, c.tour.carry, c.tour.carry * 0.06, c.id + ' carry');
    near(r.apexYd, c.tour.apex, 4, c.id + ' peak height');
    if (c.teed) continue; // a teed club's attack angle is left to the model
    near(r.aoa, c.tour.aoa, 0.01, c.id + ' attack');
    near(r.launchV, c.tour.launch, 0.01, c.id + ' launch');
    near(r.spinRpm, c.tour.spin, 5, c.id + ' spin');
    near(r.ballMph / s.speed, c.tour.smash, 0.002, c.id + ' smash');
  }
});

test('more shaft lean lowers dynamic loft, launch and peak height', () => {
  const s = B.defaults('i7'), a = B.shot(s), b = B.shot({ ...s, lean: s.lean + 4 });
  near(a.dynLoft - b.dynLoft, 4, 1e-9);
  assert.ok(b.launchV < a.launchV - 2 && b.apexFt < a.apexFt - 5);
});

test('the face solver lands the ball on the target line, or on a chosen side', () => {
  for (const s of all()) {
    const f = O.solveFace(s);
    assert.ok(f.ok, s.club.id);
    near(B.shot({ ...s, face: f.face }, 0.03).sideYd, 0, 0.5, s.club.id + ' side');
  }
  const s = B.defaults('i7'), right = O.solveFace(s, 0.03, 5);
  near(B.shot({ ...s, face: right.face }, 0.03).sideYd, 5, 0.5);
  assert.ok(right.face > O.solveFace(s).face);
});

test('the optimiser never does worse than the start, repeats itself and stays inside its limits', () => {
  for (const id of ['driver', 'i7', 'pw']) {
    const s = { ...B.defaults(id), speed: B.club(id).tour.speed - 5 }, o = O.optimize(s, O.GOAL), again = O.optimize(s, O.GOAL);
    assert.ok(o.after.score >= o.before.score - 1e-9, id + ' not worse');
    assert.deepEqual(o.after.s, again.after.s);
    for (const k of O.VARS) { const [lo, hi] = O.range(s, k); assert.ok(o.after.s[k] >= lo - 1e-9 && o.after.s[k] <= hi + 1e-9, id + ' ' + k); }
    near(o.after.shot.sideYd, 0, 0.6, id + ' on target');
    assert.ok(Number.isFinite(o.after.score));
  }
});

test('the optimiser meets the height goal and the ball-first margin when they can be met', () => {
  const s = B.defaults('i7'), goal = { ...O.GOAL, apexFt: 100, marginIn: 2 };
  const o = O.optimize({ ...s, lean: 14 }, goal, ['lean', 'ballPos']);
  assert.ok(o.before.miss.height > 5, 'starts too low');
  near(o.after.shot.apexFt, 100, 5.5, 'peak height');
  assert.ok(o.after.lowIn >= 2 - 0.15, 'low point ' + o.after.lowIn);
  assert.ok(o.after.shot.lagDeg <= goal.lagMax + 0.3, 'lag ' + o.after.shot.lagDeg);
  assert.ok(!o.notes.some(n => n.kind === 'height'));
  assert.equal(o.after.s.reroute, s.reroute, 'a variable that is not free is not touched');
});

test('the optimiser says so when the height goal is out of reach, and a shape goal is honoured', () => {
  const slow = { ...B.defaults('i7'), speed: 70 }, o = O.optimize(slow, O.GOAL);
  assert.ok(o.notes.some(n => n.kind === 'height'));
  const d = O.optimize(B.defaults('i7'), { ...O.GOAL, shape: 'draw' });
  assert.ok(d.after.shot.curveYd <= -2.5 && d.after.shot.curveYd >= -O.LIMITS.curve - 0.5, 'curve ' + d.after.shot.curveYd);
  const none = O.optimize(B.defaults('i7'), O.GOAL, []);
  assert.deepEqual(none.after.s, none.before.s);
  const edge = O.optimize({ ...B.defaults('i7'), lean: -2, ballPos: 10 }, O.GOAL); // a start outside the search limits is pulled inside them
  for (const k of ['lean', 'ballPos']) { const [lo, hi] = O.range(edge.before.s, k); assert.ok(edge.after.s[k] >= lo && edge.after.s[k] <= hi, k + ' ' + edge.after.s[k]); }
});

test('nothing goes non-finite at the edges of the controls', () => {
  for (const id of IDS) for (const lean of [-2, 16]) for (const ballPos of [-4, 10]) for (const shallow of [-6, 15]) for (const reroute of [-10, 10]) {
    const s = { ...B.defaults(id), lean, ballPos, shallow, reroute, backPlane: 45, backDir: -8, shift: 5, lift: 2.5, face: 10, speed: 125 };
    const r = B.shot(s, 0.03), k = M.details(s);
    for (const v of [r.aoa, r.path, r.carryYd, r.sideYd, r.apexFt, r.spinRpm, r.lagDeg, k.lowIn, k.headBehindIn]) assert.ok(Number.isFinite(v), id);
  }
});
