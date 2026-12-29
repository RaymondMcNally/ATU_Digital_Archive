// People on the quays: walkers on footpaths drawn over a site scan, for any site of the proposals page.
//
// A site's "life.people" block (drawn in the proposals admin: Sites → People → Draw paths):
//   count   how many people at once (default 16)
//   speed   [min, max] walking speed in m/s (default [1.05, 1.5])
//   paths   footpaths: { pts: [[x, y, z], …] in borough metres (y = the scan's ground, picked in the editor),
//           width: metres of footpath to spread over (default 2) }. Paths whose ends meet (within 4 m) join up,
//           so a walker reaching the end of one may carry on along the next; otherwise they fade out at the end
//           and someone new sets out elsewhere.
// Walkers keep to the left of the path (as on Irish footpaths), sometimes walk in pairs, and now and then stop
// to look at the view. They are made of Gaussian splats generated here (no files), so they sit in the scan like the
// cars cut from it, but they are invented figures, not people from the scan.
// The page plays a footstep for walkers close to the listener when the sound is on (see index.html).

const SHIRTS = [[.12, .16, .28], [.08, .08, .09], [.35, .36, .38], [.55, .12, .12], [.26, .32, .2], [.66, .58, .45], [.17, .35, .5], [.75, .72, .66], [.42, .2, .32], [.85, .55, .15], [.2, .45, .42]];
const LEGS = [[.15, .2, .32], [.07, .07, .08], [.3, .3, .32], [.38, .32, .26], [.2, .24, .36]];
const SKIN = [[.93, .78, .66], [.86, .67, .52], [.7, .5, .36], [.48, .33, .23], [.34, .23, .16]];
const HAIR = [[.08, .06, .05], [.25, .16, .09], [.5, .36, .2], [.7, .62, .5], [.55, .55, .55], [.86, .76, .52]];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const rnd = (a, b) => a + Math.random() * (b - a);

export function createPeople(pc, app, parent) {
  // ---------------------------------------------------------------- people as Gaussian splats
  // Each person is made of splats (not meshes), so they draw like the scan and the cars cut from it: soft edges,
  // muted colour, light baked in from the sky, and a soft contact shadow on the ground. Body, legs and arms are
  // separate splat sets on hinges, so they can walk.
  const C0 = 0.28209479177387814, logit = (a) => Math.log(a / (1 - a)), resources = [];
  const muted = (c, k = 0.8) => { const g = (c[0] + c[1] + c[2]) / 3; return c.map((v) => g + (v - g) * k); };
  const LIGHT = (() => { const l = [0.35, 1, 0.25], n = Math.hypot(...l); return l.map((v) => v / n); })();
  function shade(c, n, y, tall) {                      // sky light from above, a little darker low down and at the sides
    const d = Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
    const k = (0.5 + 0.5 * d) * (0.78 + 0.22 * Math.min(1, Math.max(0, y / tall))) * (0.94 + Math.random() * 0.12);
    return c.map((v) => Math.min(1, v * k));
  }
  function resourceOf(S) {                             // S: [{ p, s: [sx, sy, sz], c: [r, g, b], a }]
    const n = S.length, f = () => new Float32Array(n), x = f(), y = f(), z = f(), r0 = f(), r1 = f(), r2 = f(), r3 = f(), s0 = f(), s1 = f(), s2 = f(), op = f(), d0 = f(), d1 = f(), d2 = f();
    S.forEach((q, i) => {
      x[i] = q.p[0]; y[i] = q.p[1]; z[i] = q.p[2]; r0[i] = 1; r1[i] = r2[i] = r3[i] = 0;
      s0[i] = Math.log(q.s[0]); s1[i] = Math.log(q.s[1]); s2[i] = Math.log(q.s[2]); op[i] = logit(Math.min(0.995, Math.max(0.005, q.a)));
      d0[i] = (q.c[0] - 0.5) / C0; d1[i] = (q.c[1] - 0.5) / C0; d2[i] = (q.c[2] - 0.5) / C0;
    });
    const props = Object.entries({ x, y, z, rot_0: r0, rot_1: r1, rot_2: r2, rot_3: r3, scale_0: s0, scale_1: s1, scale_2: s2, opacity: op, f_dc_0: d0, f_dc_1: d1, f_dc_2: d2 })
      .map(([name, storage]) => ({ type: 'float', name, storage, byteSize: 4 }));
    const data = new pc.GSplatData([{ name: 'vertex', count: n, properties: props }]);
    const res = new pc.GSplatResource(app.graphicsDevice, data); resources.push(res); return res;
  }
  const SP = 0.032, R = 0.03;                          // spacing of the splats over a surface, and their size
  const count = (area) => Math.max(12, Math.round(area / (SP * SP)));
  function tube(S, rx, rz, y0, y1, c, tall, oy = 0, ox = 0, oz = 0) {   // an elliptic tube from y0 down to y1 (y0 > y1)
    const h = y0 - y1, n = count(Math.PI * (rx + rz) * h);
    for (let i = 0; i < n; i++) {
      const t = Math.random() * 2 * Math.PI, y = y1 + Math.random() * h, nx = Math.cos(t) / rx, nz = Math.sin(t) / rz, L = Math.hypot(nx, nz);
      const nn = [nx / L, 0, nz / L], p = [ox + rx * Math.cos(t), y, oz + rz * Math.sin(t)];
      S.push({ p, s: [R, R * 1.25, R], c: shade(c, nn, y + oy, tall), a: 0.82 + Math.random() * 0.15 });
    }
  }
  function blob(S, rx, ry, rz, cy, c, tall, pick, cx = 0, cz = 0) {   // an ellipsoid; pick(n) may choose another colour
    const n = count(4 * Math.PI * Math.pow((rx * ry + ry * rz + rx * rz) / 3, 1));
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, t = Math.random() * 2 * Math.PI, w = Math.sqrt(1 - u * u), d = [w * Math.cos(t), u, w * Math.sin(t)];
      const nn = [d[0] / rx, d[1] / ry, d[2] / rz], L = Math.hypot(...nn);
      const col = pick ? pick(d) : c;
      S.push({ p: [cx + rx * d[0], cy + ry * d[1], cz + rz * d[2]], s: [R * 0.8, R * 0.8, R * 0.8], c: shade(col, nn.map((v) => v / L), cy, tall), a: 0.85 + Math.random() * 0.12 });
    }
  }
  function shadowSplats() {                            // a soft dark patch under the feet
    const S = [];
    for (let i = 0; i < 70; i++) {
      const r = Math.sqrt(Math.random()), t = Math.random() * 2 * Math.PI;
      S.push({ p: [Math.cos(t) * r * 0.32, 0.015, Math.sin(t) * r * 0.42], s: [0.09, 0.004, 0.09], c: [0.06, 0.06, 0.06], a: 0.16 * (1 - r * 0.7) });
    }
    return resourceOf(S);
  }
  const splatEntity = (parent2, res) => { const e = new pc.Entity(); e.addComponent('gsplat', { resource: res }); parent2.addChild(e); return e; };

  // a person about 1.75 m tall (scaled per person), feet at y = 0, facing −Z
  function figure() {
    const root = new pc.Entity('person'), body = new pc.Entity(); root.addChild(body);
    const shirt = muted(pick(SHIRTS)), legs = muted(pick(LEGS)), skin = muted(pick(SKIN), 0.9), hair = muted(pick(HAIR)), shoe = [.07, .07, .07];
    const coat = Math.random() < 0.35, tall = 1.75, top = 1.5, bottom = coat ? 0.82 : 0.94;
    const T = [];                                      // torso, neck, head and hair
    tube(T, 0.18, 0.11, top - 0.06, bottom, shirt, tall);
    blob(T, 0.2, 0.07, 0.12, top - 0.05, shirt, tall);                          // shoulders
    tube(T, 0.05, 0.05, 1.56, top - 0.02, skin, tall);                          // neck
    blob(T, 0.095, 0.115, 0.105, 1.65, skin, tall, (d) => (d[1] > 0.15 || (d[2] > 0.25 && d[1] > -0.5)) ? hair : skin);   // hair over the top and back
    splatEntity(body, resourceOf(T));
    const limb = (x, y, len, r, col, endR, endCol, endY, endZ) => {
      const hinge = new pc.Entity(); hinge.setLocalPosition(x, y, 0); body.addChild(hinge);
      const L = []; tube(L, r, r, 0, -len, col, tall, y - len);
      blob(L, endR[0], endR[1], endR[2], -len - endY, endCol, tall, null, 0, endZ);
      splatEntity(hinge, resourceOf(L)); return hinge;
    };
    const legL = limb(-0.095, 0.93, 0.85, 0.07, legs, [0.055, 0.04, 0.12], shoe, 0.04, -0.05), legR = limb(0.095, 0.93, 0.85, 0.07, legs, [0.055, 0.04, 0.12], shoe, 0.04, -0.05);
    const armL = limb(-0.23, 1.45, 0.6, 0.05, shirt, [0.04, 0.06, 0.04], skin, 0.04, 0), armR = limb(0.23, 1.45, 0.6, 0.05, shirt, [0.04, 0.06, 0.04], skin, 0.04, 0);
    splatEntity(root, SHADOW || (SHADOW = shadowSplats()));
    const k = rnd(0.9, 1.08); root.setLocalScale(k, k, k);
    return { root, body, legL, legR, armL, armR, k };
  }
  let SHADOW = null;

  const P = { cfg: null, paths: [], walkers: [], enabled: true, ents: [] };

  function makePath(p) {
    const pts = p.pts, d = [0];
    for (let i = 1; i < pts.length; i++) d.push(d[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
    return { pts, d, len: d[d.length - 1], width: p.width || 2, next: [[], []] };
  }
  function link() {                                    // which path ends meet which: next[0] at the start, next[1] at the end
    const end = (r, e) => r.pts[e ? r.pts.length - 1 : 0];
    for (const a of P.paths) for (const ea of [0, 1]) for (const b of P.paths) for (const eb of [0, 1]) {
      if (a === b && ea === eb) continue;
      const p = end(a, ea), q = end(b, eb);
      if (Math.hypot(p[0] - q[0], p[2] - q[2]) < 4 && Math.abs(p[1] - q[1]) < 2) a.next[ea].push({ r: b, at: eb });
    }
  }
  const _a = new pc.Vec3(), _b = new pc.Vec3(), _p = new pc.Vec3();
  function along(r, s, out) {
    s = Math.max(0, Math.min(r.len, s)); let i = 1; while (i < r.d.length - 1 && r.d[i] < s) i++;
    const a = r.pts[i - 1], b = r.pts[i], u = (s - r.d[i - 1]) / ((r.d[i] - r.d[i - 1]) || 1);
    return out.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u);
  }
  function randomPath() {                              // longer paths get more people
    const total = P.paths.reduce((t, r) => t + r.len, 0); let x = Math.random() * total;
    for (const r of P.paths) if ((x -= r.len) <= 0) return r;
    return P.paths[0];
  }
  function setOut(w, r, dir, s, partner) {
    w.r = r; w.dir = dir; w.s = s; w.fade = s <= 0.01 || s >= r.len - 0.01 ? 0 : 1;
    w.v = partner ? partner.v : rnd(...P.speed);
    // keep left: walking along the path the left is −x in its frame; spread over the footpath's width
    const half = r.width / 2;
    w.lat = partner ? partner.lat + (partner.lat > -half * 0.4 ? -0.6 : 0.6) : -rnd(0.15, 0.85) * half;
    w.pause = 0; w.nextPause = rnd(15, 60); w.partner = partner || null; w.e.enabled = P.enabled;
  }
  function spawn(w, anywhere) {
    const r = randomPath(), dir = Math.random() < 0.5 ? 1 : -1;
    setOut(w, r, dir, anywhere ? rnd(0, r.len) : dir > 0 ? 0 : r.len);
    // a third of the time a second person sets out alongside, if one is free
    if (Math.random() < 0.33) { const o = P.walkers.find((x) => x !== w && x.idle); if (o) { o.idle = false; setOut(o, r, dir, w.s, w); } }
  }

  function build(cfg) {
    teardown(); if (!cfg?.paths?.length) return;
    P.cfg = cfg; P.speed = cfg.speed || [1.05, 1.5];
    P.paths = cfg.paths.filter((p) => p.pts?.length > 1).map(makePath).filter((r) => r.len > 2); link();
    if (!P.paths.length) return;
    for (let i = 0; i < (cfg.count ?? 16); i++) {
      const f = figure(); parent.addChild(f.root); P.ents.push(f.root);
      const w = { e: f.root, f, phase: rnd(0, 6.3), idle: true, r: null, s: 0, dir: 1, v: 1.3, lat: 0, fade: 1, yaw: 0, look: 0 };
      P.walkers.push(w);
    }
    for (const w of P.walkers) if (w.idle) { w.idle = false; spawn(w, true); w.fade = 1; }
  }
  function teardown() {
    P.ents.forEach((e) => e.destroy()); P.ents = []; P.walkers = []; P.paths = []; P.cfg = null;
    resources.forEach((r) => { try { r.destroy(); } catch { } }); resources.length = 0; SHADOW = null;
  }
  function setEnabled(on) { P.enabled = on; P.walkers.forEach((w) => { w.e.enabled = on && !w.idle; }); }

  // camera position in the parent's frame, to skip people too far away to see
  const _inv = new pc.Mat4(), _cam = new pc.Vec3();
  function update(dt, cameraPos, farAway = 220) {
    if (!P.walkers.length || !P.enabled) return;
    dt = Math.min(dt, 0.1);
    _inv.copy(parent.getWorldTransform()).invert(); _inv.transformPoint(cameraPos, _cam);
    for (const w of P.walkers) {
      if (w.idle) { if (Math.random() < dt * 0.5) { w.idle = false; spawn(w, false); } continue; }
      const r = w.r;
      // pausing to look at the view (pairs stop together)
      if (w.partner) { w.pause = w.partner.idle ? 0 : w.partner.pause; }
      else if (w.pause > 0) w.pause -= dt;
      else if ((w.nextPause -= dt) < 0) { w.pause = rnd(4, 12); w.nextPause = rnd(25, 80); w.look = Math.random() < 0.5 ? 70 : -70; }
      let v = w.pause > 0 ? 0 : w.v;
      // don't walk through the person ahead on the same side
      if (v > 0) for (const o of P.walkers) {
        if (o === w || o.idle || o.r !== r || o.dir !== w.dir || o === w.partner) continue;
        const gap = (o.s - w.s) * w.dir;
        if (gap > 0 && gap < 1.6 && Math.abs(o.lat - w.lat) < 0.5) v = Math.min(v, o.pause > 0 ? 0 : o.v * 0.9);
      }
      if (w.partner && !w.partner.idle && w.partner.r === r) v = w.partner.vNow ?? v;   // a pair keeps together
      w.vNow = v; w.s += v * w.dir * dt;
      if (w.s < 0 || w.s > r.len) {                    // the end of the path: carry on along a joining one, or fade out
        const end = w.s > r.len ? 1 : 0, nexts = r.next[end];
        const lead = w.partner && !w.partner.idle && w.partner.r !== r ? nexts.find((n) => n.r === w.partner.r) : null;
        if (lead || (nexts.length && Math.random() < 0.8)) {
          const n = lead || pick(nexts), over = end ? w.s - r.len : -w.s;
          w.r = n.r; w.dir = n.at === 0 ? 1 : -1; w.s = n.at === 0 ? over : n.r.len - over;
          w.lat = Math.max(-n.r.width / 2, Math.min(n.r.width / 2, w.lat));
        } else { w.idle = true; w.e.enabled = false; if (w.partner) w.partner = null; P.walkers.forEach((o) => { if (o.partner === w) o.partner = null; }); continue; }
      }
      const R = w.r;
      // fade in at the start and out near a dead end (scale up from nothing over 2 m)
      const toEnd = w.dir > 0 ? R.len - w.s : w.s, deadEnd = !R.next[w.dir > 0 ? 1 : 0].length;
      w.fade = Math.min(1, w.fade + dt * 0.8, deadEnd ? toEnd / 2 : 1);
      along(R, w.s, _p); along(R, w.s - 1.5, _a); along(R, w.s + 1.5, _b);
      const dx = (_b.x - _a.x) * w.dir, dz = (_b.z - _a.z) * w.dir, L = Math.hypot(dx, dz) || 1;
      const x = _p.x + (-dz / L) * w.lat, z = _p.z + (dx / L) * w.lat;   // (−dz, dx) is to the walker's right, so −lat is their left
      const far = Math.hypot(x - _cam.x, z - _cam.z) > farAway;
      w.e.enabled = P.enabled && !far && w.fade > 0.02;
      if (!w.e.enabled) continue;
      const target = Math.atan2(-dx, -dz) * 180 / Math.PI;
      let dy = target - w.yaw; while (dy > 180) dy -= 360; while (dy < -180) dy += 360;
      w.yaw += dy * Math.min(1, dt * 6);
      w.e.setLocalPosition(x, _p.y, z);
      w.e.setLocalEulerAngles(0, w.yaw + (w.pause > 0 && !w.partner ? w.look * Math.min(1, w.pause) : 0), 0);
      const k = w.f.k * w.fade; w.e.setLocalScale(k, k, k);
      // the walk: legs and arms swing with the stride, a little bob
      const stride = 1.45 * w.f.k;
      if (v > 0) w.phase += (v / stride) * Math.PI * 2 * dt;
      else w.phase *= Math.pow(0.02, dt);              // settle to standing
      const sw = Math.sin(w.phase), amp = v > 0 ? 1 : Math.min(1, Math.abs(sw));
      w.f.legL.setLocalEulerAngles(sw * 26 * amp, 0, 0); w.f.legR.setLocalEulerAngles(-sw * 26 * amp, 0, 0);
      w.f.armL.setLocalEulerAngles(-sw * 20 * amp, 0, 4); w.f.armR.setLocalEulerAngles(sw * 20 * amp, 0, -4);
      w.f.body.setLocalPosition(0, v > 0 ? Math.abs(Math.cos(w.phase)) * 0.035 : 0, 0);
    }
  }
  // walkers within r metres of p (parent frame) that are walking, for footsteps
  function near(p, r) { return P.walkers.filter((w) => !w.idle && w.e.enabled && w.pause <= 0 && Math.hypot(w.e.getLocalPosition().x - p.x, w.e.getLocalPosition().z - p.z) < r); }
  return { build, teardown, update, setEnabled, near, get walkers() { return P.walkers; }, get paths() { return P.paths; }, get enabled() { return P.enabled; } };
}

// ---------------------------------------------------------------- the path editor (index.html?preview=1&draft=1&site=<id>&edit=people)
// Click on the scan to add points to the selected path; the points sit on the scan where you click.
// Paths are drawn over the scan; the selected one is bright. The admin page receives the result when you press Save.
export function createPathEditor(pc, app, camera, parent, siteId, people, initial, onSave) {
  const cfg = JSON.parse(JSON.stringify(initial || { count: 16, speed: [1.05, 1.5], paths: [] }));
  cfg.paths = cfg.paths || [];
  let sel = cfg.paths.length ? cfg.paths.length - 1 : -1;
  const layer = app.scene.layers.getLayerByName('World');
  const picker = new pc.Picker(app, 1, 1, true);
  const box = document.createElement('div'); box.id = 'peopleEdit';
  box.innerHTML = `<style>
    #peopleEdit { position: fixed; right: 12px; top: 12px; z-index: 20; width: 300px; max-height: calc(100vh - 24px); overflow: auto; background: rgba(16,18,19,.94); color: #ECEDEC; border: 1px solid #2B3133; border-radius: 10px; padding: 12px 14px; font: 13px/1.45 Inter, system-ui, sans-serif }
    #peopleEdit h3 { margin: 0 0 6px; font: 500 15px "Space Grotesk", Inter, sans-serif } #peopleEdit p { margin: 4px 0 8px; color: #9AA0A1 }
    #peopleEdit .r { display: flex; gap: 6px; flex-wrap: wrap; margin: 6px 0 } #peopleEdit button { font: inherit; color: inherit; background: transparent; border: 1px solid #3a4244; border-radius: 6px; padding: 4px 9px; cursor: pointer }
    #peopleEdit button.on { background: #66ABA4; border-color: #66ABA4; color: #101213 } #peopleEdit button.go { background: #2E5E5B; border-color: #2E5E5B; color: #fff; font-weight: 500 }
    #peopleEdit input { width: 64px; font: inherit; color: inherit; background: transparent; border: 1px solid #3a4244; border-radius: 6px; padding: 3px 6px }
    #peopleEdit ol { margin: 4px 0; padding-left: 20px } #peopleEdit li { cursor: pointer; padding: 1px 0 } #peopleEdit li.sel { color: #66ABA4; font-weight: 600 }
  </style>
  <h3>People: footpaths</h3>
  <p>Click on the scan to add points to the selected path, along the middle of a footpath or quay. Drag to look around as usual. Where two paths' ends meet, walkers carry on from one to the other.</p>
  <div class="r"><button id="peNew">New path</button><button id="peUndo">Undo point</button><button id="peDel">Delete path</button></div>
  <div class="r"><label>Width <input id="peWidth" type="number" min="0.5" max="12" step="0.5"> m</label></div>
  <p id="peNone">No paths yet: press New path, then click along a footpath.</p>
  <ol id="peList"></ol>
  <div class="r"><label>People <input id="peCount" type="number" min="0" max="80" step="1"></label>
    <label>Speed <input id="peV0" type="number" min="0.4" max="2.5" step="0.05"> – <input id="peV1" type="number" min="0.4" max="2.5" step="0.05"> m/s</label></div>
  <div class="r"><button id="peTry" class="on">Walkers on</button><button id="peSave" class="go">Save to admin</button></div>
  <p id="peMsg"></p>`;
  document.body.appendChild(box);
  const $ = (id) => box.querySelector('#' + id), msg = (t) => { $('peMsg').textContent = t; };
  const len = (p) => p.pts.reduce((t, q, i) => i ? t + Math.hypot(q[0] - p.pts[i - 1][0], q[2] - p.pts[i - 1][2]) : 0, 0);
  function render() {
    $('peList').innerHTML = cfg.paths.map((p, i) => `<li data-i="${i}" class="${i === sel ? 'sel' : ''}">Path ${i + 1}: ${p.pts.length} points, ${Math.round(len(p))} m, ${p.width || 2} m wide</li>`).join('');
    $('peNone').hidden = cfg.paths.length > 0;
    $('peList').querySelectorAll('li[data-i]').forEach((li) => li.onclick = () => { sel = +li.dataset.i; render(); });
    $('peWidth').value = sel >= 0 ? (cfg.paths[sel].width || 2) : 2; $('peWidth').disabled = sel < 0;
    $('peCount').value = cfg.count ?? 16; $('peV0').value = (cfg.speed || [1.05, 1.5])[0]; $('peV1').value = (cfg.speed || [1.05, 1.5])[1];
  }
  const rebuild = () => { if ($('peTry').classList.contains('on')) people.build(cfg); else people.teardown(); };
  $('peNew').onclick = () => { cfg.paths.push({ pts: [], width: 2 }); sel = cfg.paths.length - 1; render(); msg('Click on the scan to start the path.'); };
  $('peUndo').onclick = () => { if (sel >= 0) { cfg.paths[sel].pts.pop(); render(); rebuild(); } };
  $('peDel').onclick = () => { if (sel >= 0 && confirm(`Delete path ${sel + 1}?`)) { cfg.paths.splice(sel, 1); sel = cfg.paths.length - 1; render(); rebuild(); } };
  $('peWidth').onchange = () => { if (sel >= 0) { cfg.paths[sel].width = Math.max(0.5, +$('peWidth').value || 2); render(); rebuild(); } };
  $('peCount').onchange = () => { cfg.count = Math.max(0, Math.round(+$('peCount').value || 0)); rebuild(); };
  $('peV0').onchange = $('peV1').onchange = () => { const a = +$('peV0').value || 1.05, b = +$('peV1').value || 1.5; cfg.speed = [Math.min(a, b), Math.max(a, b)]; rebuild(); };
  $('peTry').onclick = () => { $('peTry').classList.toggle('on'); $('peTry').textContent = $('peTry').classList.contains('on') ? 'Walkers on' : 'Walkers off'; rebuild(); };
  $('peSave').onclick = () => {
    const out = { ...cfg, paths: cfg.paths.filter((p) => p.pts.length > 1) };
    onSave(out); msg(`Saved ${out.paths.length} path${out.paths.length === 1 ? '' : 's'} to the admin page. Publish from there.`);
  };

  // where a click lands on the scan, in the parent's (borough) frame
  async function pickAt(x, y) {
    const cv = app.graphicsDevice.canvas, s = app.graphicsDevice.width / cv.clientWidth;
    const w = Math.max(1, Math.floor(app.graphicsDevice.width / 2)), h = Math.max(1, Math.floor(app.graphicsDevice.height / 2));
    picker.resize(w, h); picker.prepare(camera.camera, app.scene, [layer]);
    const p = await picker.getWorldPointAsync(x * s / 2, y * s / 2);
    if (!p || !isFinite(p.x)) return null;
    const inv = parent.getWorldTransform().clone().invert(), q = inv.transformPoint(p, new pc.Vec3());
    return [+q.x.toFixed(2), +q.y.toFixed(2), +q.z.toFixed(2)];
  }
  async function click(x, y) {
    if (sel < 0) { cfg.paths.push({ pts: [], width: 2 }); sel = 0; }
    const q = await pickAt(x, y);
    if (!q) { msg('Nothing of the scan there: click on the ground.'); return; }
    cfg.paths[sel].pts.push(q); render(); rebuild(); msg(`Point at ${q[0]}, ${q[1]} m OD, ${q[2]}.`);
  }
  // draw the paths over the scan each frame
  const col = new pc.Color(0.4, 0.67, 0.64), hi = new pc.Color(1, 0.8, 0.3), dot = new pc.Color(1, 1, 1);
  const wm = new pc.Vec3(), wn = new pc.Vec3();
  app.on('update', () => {
    const M = parent.getWorldTransform();
    cfg.paths.forEach((p, i) => {
      const c = i === sel ? hi : col;
      for (let j = 0; j < p.pts.length; j++) {
        M.transformPoint(wm.set(p.pts[j][0], p.pts[j][1] + 0.3, p.pts[j][2]), wm);
        if (j) app.drawLine(wn, wm, c, false);
        const s = parent.getWorldTransform().getScale().x;
        app.drawLine(wm.clone().add(new pc.Vec3(0, 1.2 * s, 0)), wm, dot, false);
        wn.copy(wm);
      }
    });
  });
  render(); rebuild();
  return { click, pickAt, cfg, get sel() { return sel; }, set sel(v) { sel = v; render(); }, render };
}
