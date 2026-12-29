// Sun and shadow for any proposals site: the real sun for a date and time at the site, casting shadows from the
// proposals (and, if wanted, from the scan's own buildings and trees) onto the scan.
//
// Splats can cast shadows but cannot receive them, so the shadows land on an invisible "shadow catcher": a surface
// over the scan's own ground, roofs and walls, made in the browser by looking straight down on the scan and reading
// its depth (about 1 m apart). It only darkens where a shadow falls; nothing else of it shows.
// A site may give "sun": {"latlon": [lat, lon]} in proposals.json; otherwise the centre of Sligo is used.
// Clock times are Irish time (GMT, or IST from the last Sunday of March to the last Sunday of October).

const SLIGO = [54.2715, -8.4747];
const LIFT = 0.1;                                      // the catcher sits just above the scan's surface
const rad = Math.PI / 180;

// the sun's elevation and azimuth (degrees, azimuth clockwise from north) at a UTC time, to about 0.1°
export function sunPosition(date, lat, lon) {
  const n = date.getTime() / 86400000 + 2440587.5 - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360, g = (357.528 + 0.9856003 * n) * rad;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, eps = (23.439 - 0.0000004 * n) * rad;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)), dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24, H = ((gmst + lon / 15) * 15) * rad - ra;
  const la = lat * rad, el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(H));
  return { el: el / rad, az: ((az / rad) + 360) % 360 };
}
const lastSunday = (y, m) => { const d = new Date(Date.UTC(y, m + 1, 0)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d; };
export function irishToUTC(year, dayOfYear, minutes) {   // local clock time in Ireland → a UTC Date
  const local = Date.UTC(year, 0, dayOfYear, 0, minutes);
  const start = lastSunday(year, 2).getTime() + 3600000, end = lastSunday(year, 9).getTime() + 3600000;
  const summer = local - 3600000 >= start && local - 3600000 < end;
  return new Date(local - (summer ? 3600000 : 0));
}
const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const compass = (az) => COMPASS[Math.round(az / 45) % 8];
export function dayLabel(year, doy) { return new Date(Date.UTC(year, 0, doy)).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', timeZone: 'UTC' }); }

export function createSun(pc, app, { borough, light, camera, scanEntity, shadowCasters }) {
  const S = { on: false, existing: false, year: new Date().getFullYear(), day: 172, minutes: 13 * 60, latlon: SLIGO, pos: { el: 0, az: 0 },
    catcher: null, baking: null, site: null, dirty: true, lastCam: new pc.Vec3(), lastFwd: new pc.Vec3(), saved: null };
  const mat = new pc.StandardMaterial();
  mat.blendType = pc.BLEND_MULTIPLICATIVE; mat.shadowCatcher = true; mat.useSkybox = false; mat.depthWrite = false;
  mat.diffuse.set(0, 0, 0); mat.specular.set(0, 0, 0); mat.update();
  // the catcher has its own layer, drawn after the World layer's splats so it can darken them
  const catcherLayer = new pc.Layer({ name: 'SunCatcher' });
  app.scene.layers.push(catcherLayer);
  camera.camera.layers = [...camera.camera.layers, catcherLayer.id];
  light.light.layers = [...light.light.layers, catcherLayer.id];

  // ---------------------------------------------------------------- the catcher: the scan's surface, seen from above
  async function bake(site) {
    const N = 512, R = 260, T = site.target, H = 400;
    const e = new pc.Entity('sunBake');
    const k = borough.getWorldTransform().getScale().x || 1;   // the camera's sizes are in world units (the table may be small)
    const world = app.scene.layers.getLayerByName('World');
    // a real, active camera drawing off screen, so the splats are sorted and streamed for this view, then read its depth
    const tex = new pc.Texture(app.graphicsDevice, { width: 64, height: 64, format: pc.PIXELFORMAT_RGBA8, mipmaps: false });
    e.addComponent('camera', { projection: pc.PROJECTION_ORTHOGRAPHIC, orthoHeight: R * k, nearClip: k, farClip: 1000 * k, aspectRatio: 1, aspectRatioMode: pc.ASPECT_MANUAL,
      priority: -10, layers: [world.id], clearColor: new pc.Color(0, 0, 0, 0) });
    e.camera.renderTarget = new pc.RenderTarget({ colorBuffer: tex, depth: true });
    borough.addChild(e); e.setLocalPosition(T[0], T[1] + H, T[2]); e.setLocalEulerAngles(-90, 0, 0);
    const hidden = shadowCasters().filter((x) => x.enabled); hidden.forEach((x) => { x.enabled = false; });   // the scan only, not the proposals
    for (let i = 0; i < 10; i++) await new Promise((r) => app.once('frameend', r));
    const picker = new pc.Picker(app, N, N, true);
    let px = null;
    try {
      picker.prepare(e.camera, app.scene, [world]);
      px = await picker._readTexture(picker.depthBuffer, 0, 0, N, N, picker.renderTargetDepth);
    } catch (err) { console.warn('sun: could not read the scan from above', err); }
    picker.destroy?.(); e.camera.renderTarget.destroy(); tex.destroy(); e.destroy();
    hidden.forEach((x) => { x.enabled = true; });
    if (!px || S.site !== site) return null;
    // heights in borough metres; rows come bottom (south, +z) first
    const near = 1, far = 1000;                        // in borough metres
    const hgt = new Float32Array(N * N).fill(NaN), dv = new DataView(new ArrayBuffer(4));
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const i = (r * N + c) * 4, bits = ((px[i] << 24) | (px[i + 1] << 16) | (px[i + 2] << 8) | px[i + 3]) >>> 0;
      if (bits === 0xffffffff) continue;
      dv.setUint32(0, bits); const d = dv.getFloat32(0);
      if (!(d > 0 && d < 1)) continue;
      hgt[r * N + c] = T[1] + H - (near + d * (far - near));
    }
    // a 3 × 3 median takes out single specks (floaters, the odd stray splat)
    const med = new Float32Array(N * N).fill(NaN), w = [];
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      w.length = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const v = hgt[(r + dr) * N + c + dc]; if (r + dr >= 0 && r + dr < N && c + dc >= 0 && c + dc < N && v === v) w.push(v); }
      if (w.length >= 5) { w.sort((a, b) => a - b); med[r * N + c] = w[w.length >> 1]; }
    }
    // fill small gaps (thin parts of the scan) from their neighbours, a few pixels deep
    for (let pass = 0; pass < 4; pass++) {
      const src = med.slice();
      for (let r = 1; r < N - 1; r++) for (let c = 1; c < N - 1; c++) {
        if (src[r * N + c] === src[r * N + c]) continue;
        let t = 0, n = 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const v = src[(r + dr) * N + c + dc]; if (v === v) { t += v; n++; } }
        if (n >= 3) med[r * N + c] = t / n;
      }
    }
    const step = 2 * R / N, pos = [], idx = [], at = new Int32Array(N * N).fill(-1);
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const v = med[r * N + c]; if (v !== v) continue;
      at[r * N + c] = pos.length / 3;
      pos.push(T[0] - R + (c + 0.5) * step, v + LIFT, T[2] + R - (r + 0.5) * step);
    }
    for (let r = 0; r < N - 1; r++) for (let c = 0; c < N - 1; c++) {
      const a = at[r * N + c], b = at[r * N + c + 1], d = at[(r + 1) * N + c], f = at[(r + 1) * N + c + 1];
      if (a < 0 || b < 0 || d < 0 || f < 0) continue;
      idx.push(a, b, d, b, f, d);                      // anticlockwise seen from above, so it faces up
    }
    if (!idx.length) return null;
    const normals = pc.calculateNormals(pos, idx);
    const mesh = new pc.Mesh(app.graphicsDevice);
    mesh.setPositions(pos); mesh.setNormals(normals); mesh.setIndices(idx); mesh.update();
    const mi = new pc.MeshInstance(mesh, mat); mi.drawBucket = 0; mi.castShadow = false;   // lower buckets draw later: after the splats, so it can darken them
    const ce = new pc.Entity('shadowCatcher'); ce.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: true, layers: [catcherLayer.id] });
    borough.addChild(ce); ce.enabled = S.on;
    return ce;
  }

  function forSite(site) {                             // a site opened: drop the old catcher; bake a new one when needed
    S.catcher?.destroy(); S.catcher = null; S.baking = null; S.site = site;
    S.latlon = site?.sun?.latlon || SLIGO; S.dirty = true;
    if (S.on) ensureCatcher();
  }
  function ensureCatcher() {
    const scan = scanEntity();
    if (S.catcher || S.baking || !S.site || !scan) return;
    const site = S.site;
    // give the scan a moment to stream in its detail first
    S.baking = new Promise((res) => setTimeout(res, 1500)).then(() => bake(site)).then((ce) => { if (S.site === site) { S.catcher = ce; casters(); } S.baking = null; });
  }

  function apply() {
    const date = irishToUTC(S.year, S.day, S.minutes);
    S.pos = sunPosition(date, S.latlon[0], S.latlon[1]);
    if (!S.on) return;
    const el = Math.max(S.pos.el, 0.5) * rad, az = S.pos.az * rad;
    // toward the sun in borough axes (x east, y up, z south), then into the world (the table may be turned)
    const v = new pc.Vec3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    borough.getWorldTransform().transformVector(v, v).normalize();
    // a directional light shines down its −Y: turn +Y to face the sun
    const q = new pc.Quat(), up = pc.Vec3.UP, ax = new pc.Vec3().cross(up, v), d = up.dot(v);
    if (ax.length() < 1e-6) q.set(0, 0, 0, d > 0 ? 1 : 0); else { ax.normalize(); q.setFromAxisAngle(ax, Math.acos(Math.max(-1, Math.min(1, d))) / rad); }
    light.setRotation(q);
    const L = light.light, day = S.pos.el > 0;
    L.intensity = day ? 0.55 + 0.75 * Math.min(1, S.pos.el / 30) : 0.15;
    L.color = day && S.pos.el < 12 ? new pc.Color(1, 0.86 + S.pos.el / 100, 0.7 + S.pos.el / 50) : new pc.Color(1, 0.97, 0.92);
    L.castShadows = day; S.dirty = true;
  }

  function setOn(on) {
    if (on === S.on) return;
    S.on = on; const L = light.light;
    if (on) {
      S.saved = { rot: light.getRotation().clone(), intensity: L.intensity, color: L.color.clone() };
      Object.assign(L, { shadowResolution: 4096, shadowDistance: 300, numCascades: 1, shadowBias: 0.3, normalOffsetBias: 0.06, shadowIntensity: 0.62, shadowType: pc.SHADOW_PCF3_32F, shadowUpdateMode: pc.SHADOWUPDATE_THISFRAME });
      ensureCatcher(); apply();
    } else {
      L.castShadows = false;
      if (S.saved) { light.setRotation(S.saved.rot); L.intensity = S.saved.intensity; L.color = S.saved.color; }
    }
    if (S.catcher) S.catcher.enabled = on;
    casters();
  }
  function casters() {                                 // proposals cast and take shadows; the scan casts if asked
    const want = S.on;
    for (const e of shadowCasters()) e.findComponents('render').forEach((r) => { r.castShadows = want; r.receiveShadows = want; });
    const scan = scanEntity(), ex = want && S.existing; if (scan?.gsplat) scan.gsplat.castShadows = ex;
    // with the scan casting, lift the catcher clear of the scan's own surface and loosen the bias, or the ground shades itself
    if (S.catcher) S.catcher.setLocalPosition(0, ex ? 0.9 : 0, 0);
    Object.assign(light.light, ex ? { shadowBias: 0.6, normalOffsetBias: 0.25 } : { shadowBias: 0.3, normalOffsetBias: 0.06 });
    S.dirty = true;
  }

  // each frame: keep the shadow's reach to what is in view, and redraw the shadow map only when something changed
  const _c = new pc.Vec3(), _f = new pc.Vec3();
  function update() {
    if (!S.on) return;
    if (!S.catcher) ensureCatcher();
    _c.copy(camera.getPosition()); _f.copy(camera.forward);
    const s = borough.getWorldTransform().getScale().x || 1;
    if (_c.distance(S.lastCam) > 0.5 * s || _f.distance(S.lastFwd) > 0.01) { S.dirty = true; S.lastCam.copy(_c); S.lastFwd.copy(_f); }
    if (S.dirty && light.light.castShadows) {
      const ground = S.site ? S.site.target[1] : 0, h = Math.abs(borough.getWorldTransform().transformPoint(new pc.Vec3(0, ground, 0)).y - _c.y) / s;
      light.light.shadowDistance = Math.min(900, Math.max(80, h * 3 + 120)) * s;
      light.light.shadowUpdateMode = pc.SHADOWUPDATE_THISFRAME; S.dirty = false;
    }
  }

  return {
    get on() { return S.on; }, setOn, forSite, update, casters,
    get state() { return { on: S.on, day: S.day, minutes: S.minutes, existing: S.existing }; },
    set(day, minutes) { if (day != null) S.day = Math.max(1, Math.min(365, Math.round(day))); if (minutes != null) S.minutes = Math.max(0, Math.min(1439, Math.round(minutes))); apply(); },
    setExisting(v) { S.existing = v; casters(); },
    get day() { return S.day; }, get minutes() { return S.minutes; }, get year() { return S.year; }, get pos() { apply(); return S.pos; }, get existing() { return S.existing; },
    get catcher() { return S.catcher; }, get baking() { return S.baking; },
    refresh() { S.dirty = true; apply(); },
  };
}
