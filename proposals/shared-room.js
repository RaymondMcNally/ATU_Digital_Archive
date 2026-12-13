// Shared room for the Proposals page: several Quest headsets round one tabletop model of the site,
// and a laptop that can present the room on a projector.
//
// - Joining: the first device to open a room code is the HOST (best: your laptop). Everyone else is a guest.
// - The host decides what everyone sees: the site, the proposal, Existing / Proposed, the layers, water
//   and sea level. Guests follow. Anyone in AR can turn or scale the table model; everyone sees it move.
// - Alignment: the Quest browser's experimental "shared" WebXR space (chrome://flags → WebXR experiments).
//   The first headset into AR puts the model on a table 1 m in front of itself; the others see it in the same place.
// - Networking: PeerJS (WebRTC), room IDs atu-proposals-<code>, so they never clash with the catalogue's shared room.
// - "Present on this screen": full-screen view of the room for a projector, with the work's caption, a tag and
//   view cone for each headset, overview / plan / through-a-headset views and a toolbar that hides itself.

const PREFIX = 'atu-proposals-';
const HEAD_MS = 200, TABLE_MS = 66, HB_MS = 1000, HOST_TIMEOUT = 5000, GUEST_TIMEOUT = 8000;
const COLOURS = [[1, 1, 1], [1, .5, .1], [.2, .5, 1], [.3, .85, .3], [1, .45, .75], [1, .9, .2], [.6, .35, .95], [.1, .8, .75], [.95, .15, .15]];

export function sharedRoom(o) {
  const { pc, app, camera, table, world } = o;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ------------------------------------------------------------ panel UI and HUD
  const css = document.createElement('style');
  css.textContent = `
  #srBox { margin-top: 12px; border-top: 1px solid var(--rule); padding-top: 10px }
  #srBox .r { display: flex; gap: 8px } #srBox input { flex: 1; min-width: 0; font: inherit; color: inherit; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--rule); background: transparent }
  #srBox .btn { flex: 0 0 auto; padding: 8px 14px } #srState { margin-top: 6px; white-space: pre-line } #srState.warn { color: #b5532f }
  #srPresent { width: 100%; margin-top: 8px }
  body.sr-guest .hostonly { opacity: .45; pointer-events: none }
  body.sr-present { background: radial-gradient(130% 95% at 50% 38%, #1b2427 0%, #0e1315 55%, #06080a 100%) }
  body.sr-present #panel { display: none !important }
  body.sr-present.idle, body.sr-present.idle * { cursor: none !important }
  #srHud { display: none; position: fixed; inset: 0; pointer-events: none; color: #f4f6f5; font-family: Inter, "Segoe UI", system-ui, sans-serif }
  body.sr-present #srHud { display: block }
  #srHud .glass, #srBar { background: rgba(14,19,21,.62); border: 1px solid rgba(255,255,255,.09); border-radius: 14px; backdrop-filter: blur(14px) saturate(1.2); -webkit-backdrop-filter: blur(14px) saturate(1.2); box-shadow: 0 10px 40px rgba(0,0,0,.35) }
  #srBrand { position: absolute; left: 3.2vw; top: 3.6vh; display: flex; align-items: center; gap: .8em; font-size: clamp(12px, 1vw, 19px) }
  #srBrand .mark { width: 2.4em; height: 2.4em; border-radius: .6em; display: grid; place-items: center; font-weight: 800; font-size: .95em; background: linear-gradient(140deg, #5fd6c6, #1f8f84); color: #06201d }
  #srBrand .n { font-weight: 700; letter-spacing: .14em; text-transform: uppercase; font-size: .82em } #srBrand .s { color: #a9b4b2; font-size: .82em; margin-top: .15em }
  #srLive { position: absolute; right: 3.2vw; top: 3.6vh; display: flex; flex-direction: column; align-items: flex-end; gap: .7em; font-size: clamp(11px, .9vw, 17px) }
  #srLive .pill { display: flex; align-items: center; gap: .6em; padding: .55em 1em; border-radius: 999px; font-weight: 600 } #srLive .room { color: #a9b4b2; font-weight: 500 }
  #srDot { width: .6em; height: .6em; border-radius: 50%; background: #ff4d4d; animation: srbeat 2s infinite } #srDot.off { background: #8a8f8e; animation: none }
  @keyframes srbeat { 0% { box-shadow: 0 0 0 0 rgba(255,77,77,.6) } 70% { box-shadow: 0 0 0 .7em rgba(255,77,77,0) } 100% { box-shadow: 0 0 0 0 rgba(255,77,77,0) } }
  #srLegend { display: flex; flex-direction: column; gap: .4em; align-items: flex-end }
  #srLegend .chip { display: flex; align-items: center; gap: .55em; padding: .38em .8em; border-radius: 999px; font-size: .92em; font-weight: 500 }
  #srLegend .chip.on { outline: 2px solid #46c2b3 } #srLegend i, #srView i, .srTag i { width: .7em; height: .7em; border-radius: 50%; display: inline-block }
  #srView { position: absolute; left: 50%; top: 3.6vh; transform: translateX(-50%); padding: .5em 1.1em; border-radius: 999px; font-size: clamp(11px, .9vw, 17px); font-weight: 600; display: flex; align-items: center; gap: .55em }
  #srCap { position: absolute; left: 3.2vw; bottom: 5vh; max-width: min(60vw, 1100px); padding: 1.3em 1.7em 1.35em; border-left: 3px solid #46c2b3; border-radius: 4px 14px 14px 4px; font-size: clamp(12px, 1vw, 20px); transition: opacity .6s, transform .6s }
  #srCap.swap { opacity: 0; transform: translateY(12px) }
  #srCap .o { color: #46c2b3; font-weight: 700; letter-spacing: .18em; text-transform: uppercase; font-size: .78em; display: flex; align-items: center; gap: .8em }
  #srCap .badge { letter-spacing: .08em; padding: .25em .6em; border-radius: 4px; background: #46c2b3; color: #06201d } #srCap .badge.ex { background: #a9b4b2 }
  #srCap .t { font: 700 2.6em/1.08 "Space Grotesk", Inter, sans-serif; margin-top: .3em; letter-spacing: -.015em } #srCap .a { color: #d6dcda; font-size: 1.15em; margin-top: .45em }
  #srCap .s { color: #a9b4b2; font-size: .9em; margin-top: .8em; white-space: pre-line } #srCap .s:empty, #srCap .a:empty { display: none }
  #srJoinHint { position: absolute; right: 3.2vw; bottom: calc(5vh + 74px); font-size: clamp(10px, .8vw, 15px); color: #a9b4b2; text-align: right; line-height: 1.5 } #srJoinHint b { color: #f4f6f5; font-weight: 600 }
  .srTag { position: absolute; transform: translate(-50%, -100%); padding: .28em .7em; border-radius: 999px; font-size: clamp(10px, .82vw, 16px); font-weight: 600; white-space: nowrap; background: rgba(10,14,16,.72); border: 1px solid rgba(255,255,255,.09); display: flex; align-items: center; gap: .45em; transition: opacity .3s }
  #srFade { position: fixed; inset: 0; background: #06080a; opacity: 0; pointer-events: none; transition: opacity .7s ease } #srFade.now { opacity: 1; transition: none }
  #srBar { display: none; position: fixed; left: 50%; bottom: 2.4vh; transform: translateX(-50%); padding: 7px; gap: 4px; align-items: center; font-family: Inter, "Segoe UI", system-ui, sans-serif; transition: opacity .5s, transform .5s; z-index: 5 }
  body.sr-present #srBar { display: flex } body.sr-present.idle #srBar { opacity: 0; transform: translate(-50%, 16px) }
  #srBar button { margin: 0; padding: 9px 13px; border-radius: 9px; border: 0; background: transparent; color: #dfe5e3; font: 500 14px Inter, system-ui, sans-serif; display: flex; align-items: center; gap: 7px; cursor: pointer; white-space: nowrap }
  #srBar button:hover { background: rgba(255,255,255,.08) } #srBar button.on { background: rgba(70,194,179,.18); color: #fff; box-shadow: inset 0 0 0 1px rgba(70,194,179,.55) }
  #srBar button i { width: 9px; height: 9px; border-radius: 50%; display: inline-block } #srBar .sep { width: 1px; align-self: stretch; margin: 6px 5px; background: rgba(255,255,255,.09) }
  #srBar kbd { font: 11px/1 ui-monospace, monospace; color: #a9b4b2; border: 1px solid rgba(255,255,255,.09); border-radius: 4px; padding: 2px 4px }`;
  document.head.appendChild(css);
  const fonts = document.createElement('link'); fonts.rel = 'stylesheet';
  fonts.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;700&display=swap';
  document.head.appendChild(fonts);

  const box = document.createElement('div'); box.id = 'srBox';
  box.innerHTML = `<b>Shared room</b> <span class="dim">several headsets, one model</span>
    <input id="srName" maxlength="24" autocomplete="off" placeholder="Your name (optional, shown on your headset's tag)" aria-label="Your name" style="width:100%;box-sizing:border-box;margin-top:8px;font:inherit;color:inherit;padding:8px 10px;border-radius:8px;border:1px solid var(--rule);background:transparent">
    <div class="r" style="margin-top:8px"><input id="srRoom" value="${esc(new URLSearchParams(location.search).get('room') || 'crit')}" aria-label="Room code" autocomplete="off"><button class="btn" id="srJoin" type="button">Join</button></div>
    <div id="srState" class="dim">Open this page on each headset and join the same room code. Join first on the laptop to lead.</div>
    <button class="btn ghost" id="srPresent" type="button">Present on this screen</button>`;
  $('status').before(box);
  const hud = document.createElement('div'); hud.id = 'srHud';
  hud.innerHTML = `<div id="srBrand"><div class="mark">ATU</div><div><div class="n">Digital Archive</div><div class="s">Proposals · shared room</div></div></div>
    <div id="srView" class="glass"><i></i><span id="srViewName">Overview</span></div>
    <div id="srLive"><div class="pill glass"><span id="srDot" class="off"></span><span id="srLiveText">Not in a room</span><span class="room" id="srLiveRoom"></span></div><div id="srLegend"></div></div>
    <div id="srCap" class="glass"><div class="o"><span id="srOver">Site</span><span class="badge ex" id="srBadge">Existing</span></div><div class="t" id="srTitle"></div><div class="a" id="srBy"></div><div class="s" id="srNote"></div></div>
    <div id="srJoinHint"></div><div id="srTags"></div>`;
  document.body.appendChild(hud);
  const fade = document.createElement('div'); fade.id = 'srFade'; document.body.appendChild(fade);
  const bar = document.createElement('div'); bar.id = 'srBar'; document.body.appendChild(bar);

  // ------------------------------------------------------------ state
  let peer = null, isHost = false, hostConn = null, roomCode = '', inRoom = false, joining = false, rejoinTimer = null;
  let myRole = 'lobby', lastFromHost = 0, lastState = null, lastStateKey = '', applying = Promise.resolve();
  const guests = {}, roles = {}, lastFromGuest = {};
  let slots = {}, names = {};                         // the host numbers the headsets and collects the names typed when joining
  const cleanName = (n) => String(n || '').replace(/[<>&"]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
  const myName = () => cleanName($('srName').value);
  // the table: where the model stands in the shared space (p, r) and how big it is (zoom × the site's own table scale)
  let tablePose = { p: [0, 0.8, 0], r: [0, 0, 0, 1], zoom: 1, placed: false };
  let presenting = false, spaceMode = null;

  const hostId = () => PREFIX + roomCode;
  const say = (t, warn) => { $('srState').textContent = t; $('srState').className = 'dim' + (warn ? ' warn' : ''); updateHud(); };
  const send = (c, m) => { if (c && c.open) try { c.send(m); } catch { } };
  const toGuests = (m, except) => { for (const [id, c] of Object.entries(guests)) if (id !== except) send(c, m); };

  function loadPeerJS() {
    if (window.Peer) return Promise.resolve();
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'; s.onload = res; s.onerror = () => rej(new Error('Could not load PeerJS')); document.head.appendChild(s); });
  }
  async function join() {
    roomCode = $('srRoom').value.trim().toLowerCase().replace(/[^a-z0-9-]/g, '') || 'crit';
    $('srRoom').value = roomCode;
    if (inRoom || joining) return;
    $('srName').disabled = true; try { localStorage.setItem('atu-shared-name', myName()); } catch { }
    joining = true; $('srJoin').disabled = true; say(`Connecting to room "${roomCode}" …`);
    try { await loadPeerJS(); } catch (e) { joining = false; $('srJoin').disabled = false; return say(e.message, true); }
    peer = new Peer(hostId());
    peer.on('open', () => becameHost());
    peer.on('error', (err) => {
      if (err.type === 'unavailable-id') { try { peer.destroy(); } catch { } guestConnect(); }
      else { joining = false; $('srJoin').disabled = false; say('Network error: ' + err.type + '. If it keeps happening, the Wi-Fi may be blocking connections between devices.', true); }
    });
  }
  function guestConnect() {
    clearTimeout(rejoinTimer);
    peer = new Peer();
    peer.on('open', () => {
      hostConn = peer.connect(hostId(), { reliable: true });
      hostConn.on('open', () => {
        inRoom = true; joining = false; isHost = false; lastFromHost = performance.now();
        document.body.classList.add('sr-guest'); $('srJoin').textContent = 'Joined';
        send(hostConn, { t: 'hello', role: myRole, name: myName() });
        say('Joined as a guest: the host chooses what everyone sees.'); o.onRoomChange?.();
      });
      hostConn.on('data', (m) => { lastFromHost = performance.now(); fromHost(m); });
      hostConn.on('close', () => lostHost());
    });
    peer.on('error', (err) => {
      if (err.type === 'peer-unavailable') { say('Waiting for the host … retrying.', true); rejoinLater(3000); }
      else { say('Network error: ' + err.type + '. Retrying …', true); rejoinLater(3000); }
    });
  }
  function lostHost() {
    if (!inRoom || isHost) return;
    clearMarkers(); say('Lost the host. Reconnecting …', true); rejoinLater(1500);
  }
  function rejoinLater(ms) { clearTimeout(rejoinTimer); rejoinTimer = setTimeout(() => { try { peer?.destroy(); } catch { } guestConnect(); }, ms); }

  function becameHost() {
    inRoom = true; joining = false; isHost = true; $('srJoin').textContent = 'Hosting';
    names = {}; if (myName()) names[peer.id] = myName();
    document.body.classList.remove('sr-guest');
    say(`Hosting room "${roomCode}". Open this page on the headsets and join "${roomCode}".`); o.onRoomChange?.();
    peer.on('connection', (c) => {
      c.on('open', () => {
        guests[c.peer] = c; lastFromGuest[c.peer] = performance.now();
        send(c, { t: 'state', s: o.getState() }); send(c, { t: 'table', ...tablePose }); send(c, { t: 'slots', slots, names });
        updateHud();
      });
      c.on('data', (m) => { lastFromGuest[c.peer] = performance.now(); fromGuest(c.peer, m); });
      c.on('close', () => dropGuest(c.peer));
    });
  }
  function dropGuest(id) {
    if (!guests[id]) return;
    delete guests[id]; delete lastFromGuest[id]; delete roles[id]; delete names[id];
    if (slots[id]) { delete slots[id]; toGuests({ t: 'slots', slots, names }); }
    removeMarker(id); toGuests({ t: 'leave', id }); updateHud(); say(statusText());
  }
  function fromGuest(id, m) {
    if (m.t === 'hello') {
      roles[id] = m.role;
      const nm = cleanName(m.name);
      if (nm !== (names[id] || '')) { if (nm) names[id] = nm; else delete names[id]; toGuests({ t: 'slots', slots, names }); updateHud(); buildBar(); }
      if (m.role === 'headset' && !slots[id]) { const used = new Set(Object.values(slots)); let n = 1; while (used.has(n)) n++; slots[id] = n; toGuests({ t: 'slots', slots, names }); recolour(); }
      say(statusText());
    } else if (m.t === 'head') { headFrom(id, m); toGuests({ t: 'head', id, p: m.p, r: m.r }, id); }
    else if (m.t === 'table') { applyTable(m); toGuests({ t: 'table', ...tablePose }, id); }
  }
  function fromHost(m) {
    if (m.t === 'state') { const k = JSON.stringify(m.s); if (k !== lastStateKey) { lastStateKey = k; lastState = m.s; applying = applying.then(() => o.applyState(m.s)).catch(() => { }).then(updateHud); } }
    else if (m.t === 'table') applyTable(m);
    else if (m.t === 'head') headFrom(m.id, m);
    else if (m.t === 'slots') { slots = m.slots || {}; names = m.names || {}; recolour(); updateHud(); buildBar(); }
    else if (m.t === 'leave') removeMarker(m.id);
  }
  function setRole(r) {
    if (r === myRole) return;
    myRole = r;
    if (inRoom && !isHost) send(hostConn, { t: 'hello', role: r, name: myName() });
  }
  function statusText() {
    if (!inRoom) return 'Not in a room.';
    const n = Object.keys(markers).length;
    const heads = `${n} headset${n === 1 ? '' : 's'} in AR`;
    const sp = app.xr.active ? (spaceMode === 'shared' ? '\nAR: shared space ✓' : '\nAR: NOT shared, so the model is not in the same place for everyone. Turn on chrome://flags → WebXR experiments.') : '';
    return isHost ? `Hosting room "${roomCode}" · ${Object.keys(guests).length} connected · ${heads}.${sp}` : `Guest in room "${roomCode}": the host chooses what everyone sees · ${heads}.${sp}`;
  }

  // ------------------------------------------------------------ the table (the model's place in the room)
  const siteK = () => 1 / (o.site()?.tableScale || 250);
  function poseTable() {                               // put the tabletop model where the room has agreed
    const k = siteK() * tablePose.zoom;
    table.setPosition(...tablePose.p); table.setRotation(new pc.Quat(...tablePose.r)); table.setLocalScale(k, k, k);
    const s = o.site(); if (s) world.setLocalPosition(-s.target[0], -s.target[1], -s.target[2]);
  }
  function readTable() {
    const p = table.getPosition(), r = table.getRotation();
    tablePose = { p: [p.x, p.y, p.z], r: [r.x, r.y, r.z, r.w], zoom: table.getLocalScale().x / siteK(), placed: true };
  }
  function applyTable(m) {
    tablePose = { p: m.p, r: m.r, zoom: m.zoom || 1, placed: !!m.placed };
    if ((app.xr.active && o.isAR()) || presenting) poseTable();
  }
  let lastTableSent = 0, tableDirty = false;
  function tableMoved() { readTable(); tableDirty = true; }
  function flushTable(now) {
    if (!tableDirty || now - lastTableSent < TABLE_MS) return;
    tableDirty = false; lastTableSent = now;
    const m = { t: 'table', ...tablePose };
    if (isHost) toGuests(m); else send(hostConn, m);
  }
  // entering tabletop AR in a room: the first headset in places the table 1 m in front of itself
  function arStarted(mode) {
    spaceMode = mode; setRole('headset');
    if (!tablePose.placed) {
      setTimeout(() => {                               // the shared space may reset once as it forms
        const f = camera.forward.clone(); f.y = 0; if (f.length() < 1e-3) f.set(0, 0, -1); f.normalize();
        const c = camera.getPosition(), yaw = Math.atan2(-f.x, -f.z) * 180 / Math.PI;
        const q = new pc.Quat().setFromEulerAngles(0, yaw, 0);
        tablePose = { p: [c.x + f.x, Math.max(0.6, c.y - 0.6), c.z + f.z], r: [q.x, q.y, q.z, q.w], zoom: tablePose.zoom || 1, placed: true };
        poseTable(); tableDirty = true;
      }, 1500);
    }
    poseTable(); say(statusText());
  }
  function arEnded() { spaceMode = null; setRole(presenting ? 'screen' : 'lobby'); say(statusText()); }

  // ------------------------------------------------------------ headset markers (block, post to the floor, view cone, name tag)
  const markers = {};
  const colourIndex = (id) => id === hostId() ? 0 : slots[id] ? 1 + ((slots[id] - 1) % (COLOURS.length - 1)) : 1 + [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % (COLOURS.length - 1);
  const css3 = (id) => `rgb(${COLOURS[colourIndex(id)].map((v) => Math.round(v * 255)).join(',')})`;
  const nameOf = (id) => {                            // "2 · Aoife" when a name was given, "Headset 2" when not
    const host = id === hostId(), n = names[id];
    if (n) return host ? `Host · ${n}` : slots[id] ? `${slots[id]} · ${n}` : n;
    return host ? 'Host headset' : slots[id] ? `Headset ${slots[id]}` : 'Headset';
  };
  const ordered = () => Object.keys(markers).sort((a, b) => (a === hostId() ? 0 : slots[a] || 99) - (b === hostId() ? 0 : slots[b] || 99));
  function mat(c) { const m = new pc.StandardMaterial(); m.diffuse = new pc.Color(...c); m.emissive = new pc.Color(...c); m.update(); return m; }
  function markerFor(id) {
    if (markers[id]) return markers[id];
    const m = mat(COLOURS[colourIndex(id)]);
    const e = new pc.Entity('head-' + id); e.addComponent('render', { type: 'box', material: m }); e.setLocalScale(0.16, 0.08, 0.1);
    e.mat = m; e.target = null; app.root.addChild(e);
    e.body = new pc.Entity('post-' + id); e.body.addComponent('render', { type: 'cylinder', material: m }); e.body.enabled = false; app.root.addChild(e.body);
    markers[id] = e; updateHud(); return e;
  }
  function removeMarker(id) { const m = markers[id]; if (!m) return; m.body.destroy(); m.destroy(); delete markers[id]; tags[id]?.remove(); delete tags[id]; updateHud(); }
  function clearMarkers() { Object.keys(markers).forEach(removeMarker); }
  function recolour() { for (const [id, e] of Object.entries(markers)) { const c = COLOURS[colourIndex(id)]; e.mat.diffuse.set(...c); e.mat.emissive.set(...c); e.mat.update(); } }
  function headFrom(id, m) { if (!m.p || (peer && id === peer.id)) return; const e = markerFor(id); e.target = { p: new pc.Vec3(...m.p), r: new pc.Quat(...m.r) }; e.seen = performance.now(); }
  function smoothMarkers(dt) {
    const k = 1 - Math.exp(-dt * 12), now = performance.now();
    for (const [id, e] of Object.entries(markers)) {
      if (now - (e.seen || now) > 6000) { removeMarker(id); continue; }
      if (!e.target) continue;
      if (!e.placed) { e.setPosition(e.target.p); e.setRotation(e.target.r); e.placed = true; }
      else { const p = e.getPosition(); p.lerp(p, e.target.p, k); e.setPosition(p); const q = new pc.Quat().slerp(e.getRotation(), e.target.r, k); e.setRotation(q); }
      const big = presenting; e.setLocalScale(...(big ? [0.2, 0.11, 0.14] : [0.16, 0.08, 0.1]));
      const p = e.getPosition(), h = Math.max(p.y - 0.12, 0.05);
      e.body.setPosition(p.x, h / 2, p.z); e.body.setLocalScale(0.035, h, 0.035);
    }
  }

  // ------------------------------------------------------------ presenter view
  let view = { mode: 'overview', follow: null }, lastViewKey = '', headsetKey = '';
  const orbit = { auto: 0, yaw: 0, pitch: 0.5, zoom: 1, touched: -1e9 };
  const stage = new pc.Entity('sr-stage'); app.root.addChild(stage); stage.enabled = false;
  (function buildStage() {
    const fm = new pc.StandardMaterial(); fm.diffuse = new pc.Color(0, 0, 0); fm.emissive = new pc.Color(0.075, 0.095, 0.1); fm.useLighting = false; fm.update();
    const disc = new pc.Entity('floor'); disc.addComponent('render', { type: 'cylinder', material: fm }); disc.setLocalScale(14, 0.004, 14); disc.setLocalPosition(0, -0.004, 0); stage.addChild(disc);
    const pos = [], col = [], R = 7;
    const shade = (d, b) => { const f = Math.max(0, 1 - d / R) ** 1.4; return [b[0] * f + 0.075 * (1 - f), b[1] * f + 0.095 * (1 - f), b[2] * f + 0.1 * (1 - f), 1]; };
    const seg = (ax, az, bx, bz, b) => { pos.push(ax, 0.001, az, bx, 0.001, bz); col.push(...shade(Math.hypot(ax, az), b), ...shade(Math.hypot(bx, bz), b)); };
    for (let x = -R; x <= R + 1e-6; x += 0.5) {
      const h = Math.sqrt(Math.max(R * R - x * x, 0)), b = Math.abs(x % 1) < 1e-6 ? [0.17, 0.21, 0.22] : [0.12, 0.15, 0.155];
      for (let z = -h; z < h; z += 0.5) { const z2 = Math.min(z + 0.5, h); seg(x, z, x, z2, b); seg(z, x, z2, x, b); }
    }
    for (let r = 1; r <= 6; r++) for (let i = 0; i < 128; i++) { const a = i / 128 * Math.PI * 2, b = (i + 1) / 128 * Math.PI * 2; seg(Math.cos(a) * r, Math.sin(a) * r, Math.cos(b) * r, Math.sin(b) * r, [0.17, 0.32, 0.3]); }
    const mesh = new pc.Mesh(app.graphicsDevice); mesh.setPositions(pos); mesh.setColors(col); mesh.update(pc.PRIMITIVE_LINES);
    const lm = new pc.StandardMaterial(); lm.diffuse = new pc.Color(0, 0, 0); lm.emissive = new pc.Color(1, 1, 1); lm.emissiveVertexColor = true; lm.useLighting = false; lm.update();
    const grid = new pc.Entity('grid'); grid.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, lm)] }); stage.addChild(grid);
  })();

  const lp = [], lc = [];
  const line = (a, b, c) => { lp.push(a.x, a.y, a.z, b.x, b.y, b.z); lc.push(...c, ...c); };
  function tableRadius() { const s = o.site(); return (s?.tableRadius || (s?.distance || 150) * 0.8) * siteK() * tablePose.zoom; }   // half the model's width, in metres
  function drawLines() {
    lp.length = 0; lc.length = 0;
    const p = new pc.Vec3(...tablePose.p), r = Math.max(tableRadius(), 0.15), c = [0.36, 0.78, 0.72, 0.9], c2 = [0.36, 0.78, 0.72, 0.35];
    for (let i = 0; i < 96; i++) {                   // the table: a ring under the model, one on the floor, four legs
      const a = i / 96 * Math.PI * 2, b = (i + 1) / 96 * Math.PI * 2;
      line(new pc.Vec3(p.x + Math.cos(a) * r, p.y - 0.005, p.z + Math.sin(a) * r), new pc.Vec3(p.x + Math.cos(b) * r, p.y - 0.005, p.z + Math.sin(b) * r), c);
      line(new pc.Vec3(p.x + Math.cos(a) * r * 0.6, 0.002, p.z + Math.sin(a) * r * 0.6), new pc.Vec3(p.x + Math.cos(b) * r * 0.6, 0.002, p.z + Math.sin(b) * r * 0.6), c2);
    }
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; line(new pc.Vec3(p.x + Math.cos(a) * r * 0.6, 0.002, p.z + Math.sin(a) * r * 0.6), new pc.Vec3(p.x + Math.cos(a) * r * 0.6, p.y - 0.005, p.z + Math.sin(a) * r * 0.6), c2); }
    const hidden = view.mode === 'follow' ? view.follow : null;
    for (const [id, m] of Object.entries(markers)) {
      if (!m.placed || id === hidden) continue;
      const col = [...COLOURS[colourIndex(id)], 0.75], q = m.getPosition(), f = m.forward, u = m.up, rt = m.right, d = 0.55, w = d * 0.55, h = d * 0.42;
      const tip = q.clone().add(f.clone().mulScalar(d));
      const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => tip.clone().add(rt.clone().mulScalar(sx * w)).add(u.clone().mulScalar(sy * h)));
      for (let i = 0; i < 4; i++) { line(q, cs[i], col); line(cs[i], cs[(i + 1) % 4], col); }
    }
    if (lp.length) app.drawLineArrays(lp, lc);
  }
  const tags = {}, scr = new pc.Vec3();
  function updateTags() {
    const hidden = view.mode === 'follow' ? view.follow : null;
    for (const [id, m] of Object.entries(markers)) {
      let el = tags[id];
      if (!el) { el = tags[id] = document.createElement('div'); el.className = 'srTag'; $('srTags').appendChild(el); }
      const label = `<i style="background:${css3(id)}"></i>${nameOf(id)}`; if (el.dataset.l !== label) { el.innerHTML = label; el.dataset.l = label; }
      const q = m.getPosition().clone(); q.y += 0.16; camera.camera.worldToScreen(q, scr);
      el.style.opacity = (!m.placed || id === hidden || scr.z < 0) ? 0 : 1; el.style.left = scr.x + 'px'; el.style.top = scr.y + 'px';
    }
  }
  function presentCamera(dt) {
    const key = view.mode + (view.follow || '');
    if (key !== lastViewKey) { if (lastViewKey) { fade.classList.add('now'); requestAnimationFrame(() => requestAnimationFrame(() => fade.classList.remove('now'))); } lastViewKey = key; updateHud(); }
    const target = view.mode === 'follow' ? markers[view.follow] : null;
    for (const [id, m] of Object.entries(markers)) { const hide = m === target; m.enabled = !hide; m.body.enabled = !hide && view.mode !== 'plan'; }
    if (target && target.placed) { camera.camera.fov = 70; camera.setPosition(target.getPosition()); camera.setRotation(target.getRotation()); return; }
    const c = new pc.Vec3(...tablePose.p), size = Math.max(tableRadius() * 2, 0.4);
    let spread = 0; for (const m of Object.values(markers)) { const q = m.getPosition(); spread = Math.max(spread, Math.hypot(q.x - c.x, q.z - c.z)); }
    const r = Math.max(size * 1.6, spread * 2 + 1, 1.6) * orbit.zoom;
    if (view.mode === 'plan') { camera.camera.fov = 34; camera.setPosition(c.x, c.y + r * 1.5, c.z + 0.0001); camera.lookAt(c.x, c.y, c.z, 0, 0, -1); return; }
    camera.camera.fov = 42;
    if (performance.now() - orbit.touched > 8000) orbit.auto += dt * 0.06;
    const a = orbit.auto + orbit.yaw;
    camera.setPosition(c.x + Math.sin(a) * r, c.y + r * orbit.pitch, c.z + Math.cos(a) * r); camera.lookAt(c);
  }
  function setPresenting(on) {
    if (on === presenting || app.xr.active) return;
    presenting = on;
    document.body.classList.toggle('sr-present', on); stage.enabled = on;
    for (const m of Object.values(markers)) { m.enabled = true; m.body.enabled = on; }
    if (on) {
      camera.camera.clearColor = new pc.Color(0, 0, 0, 0); poseTable(); setRole('screen');
      try { document.documentElement.requestFullscreen?.()?.catch?.(() => { }); } catch { }
      poke();
    } else {
      if (document.fullscreenElement) document.exitFullscreen?.();
      for (const id of Object.keys(tags)) { tags[id].remove(); delete tags[id]; }
      setRole('lobby'); o.onPresentEnd?.();
    }
    lastViewKey = ''; buildBar(); updateHud(); o.onRoomChange?.();
  }
  const canLead = () => !inRoom || isHost;
  function chooseView(v) { view = (v === 'overview' || v === 'plan') ? { mode: v, follow: null } : { mode: 'follow', follow: v }; buildBar(); updateHud(); }
  function tableAct(a) {
    const q = new pc.Quat(...tablePose.r);
    if (a === 'left' || a === 'right') { const t = new pc.Quat().setFromEulerAngles(0, a === 'left' ? 15 : -15, 0); q.copy(t.mul(q)); tablePose.r = [q.x, q.y, q.z, q.w]; }
    if (a === 'bigger' || a === 'smaller') tablePose.zoom = Math.min(Math.max(tablePose.zoom * (a === 'bigger' ? 1.15 : 1 / 1.15), 0.2), 8);
    if (a === 'up' || a === 'down') tablePose.p = [tablePose.p[0], Math.max(0.2, tablePose.p[1] + (a === 'up' ? 0.05 : -0.05)), tablePose.p[2]];
    poseTable(); tableDirty = true;
  }
  function buildBar() {
    if (!presenting) return;
    const b = (v, html, on, title) => `<button data-v="${v}" class="${on ? 'on' : ''}" title="${title || ''}">${html}</button>`;
    const st = o.getState(), lead = canLead();
    bar.innerHTML = b('overview', 'Overview <kbd>O</kbd>', view.mode === 'overview', 'Circle the table') + b('plan', 'Plan <kbd>P</kbd>', view.mode === 'plan', 'Look down from above') +
      ordered().map((id, i) => b(id, `<i style="background:${css3(id)}"></i>${nameOf(id)}${i < 9 ? ` <kbd>${i + 1}</kbd>` : ''}`, view.mode === 'follow' && view.follow === id, 'Look through this headset')).join('') +
      (lead ? '<span class="sep"></span>' + b('#existing', 'Existing <kbd>E</kbd>', st.mode === 'existing') + b('#proposed', 'Proposed <kbd>Space</kbd>', st.mode === 'proposed') +
        b('#prev', '‹', false, 'Previous proposal (←)') + b('#next', '›', false, 'Next proposal (→)') +
        '<span class="sep"></span>' + b('#left', '⟲', false, 'Turn the model') + b('#right', '⟳', false, 'Turn the model') + b('#smaller', '−', false, 'Smaller') + b('#bigger', '+', false, 'Bigger') : '') +
      '<span class="sep"></span>' + b('#full', '⛶', false, 'Full screen (F)') + b('#exit', 'Exit <kbd>Esc</kbd>', false, 'Back to the controls');
  }
  bar.addEventListener('click', (e) => {
    const v = e.target.closest('button')?.dataset.v; if (!v) return;
    if (v === '#exit') setPresenting(false);
    else if (v === '#full') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.()?.catch?.(() => { }); }
    else if (v === '#existing' || v === '#proposed') { o.setMode(v.slice(1)); setTimeout(() => { buildBar(); updateHud(); }, 50); }
    else if (v === '#prev' || v === '#next') o.step(v === '#next' ? 1 : -1);
    else if (v.startsWith('#')) tableAct(v.slice(1));
    else chooseView(v);
  });
  addEventListener('keydown', (e) => {
    if (!presenting || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase(), lead = canLead();
    if (k === 'escape' && !document.fullscreenElement) setPresenting(false);
    else if (k === 'o') chooseView('overview');
    else if (k === 'p') chooseView('plan');
    else if (k === 'f') { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.()?.catch?.(() => { }); }
    else if (/^[1-9]$/.test(k)) { const id = ordered()[+k - 1]; if (id) chooseView(id); }
    else if (lead && k === 'e') { o.setMode('existing'); setTimeout(buildBar, 50); }
    else if (lead && k === ' ') { e.preventDefault(); o.setMode(o.getState().mode === 'proposed' ? 'existing' : 'proposed'); setTimeout(buildBar, 50); }
    else if (lead && (k === 'arrowright' || k === 'arrowleft')) o.step(k === 'arrowright' ? 1 : -1);
    else if (lead && (k === '+' || k === '=' || k === '-')) tableAct(k === '-' ? 'smaller' : 'bigger');
    poke();
  });
  let idleTimer = null;
  function poke() { document.body.classList.remove('idle'); clearTimeout(idleTimer); idleTimer = setTimeout(() => presenting && document.body.classList.add('idle'), 3000); }
  addEventListener('mousemove', () => presenting && poke());
  const cv = app.graphicsDevice.canvas; let drag = null;
  cv.addEventListener('pointerdown', (e) => { if (presenting) drag = { x: e.clientX, y: e.clientY }; });
  addEventListener('pointermove', (e) => {
    if (!drag) return;
    orbit.yaw -= (e.clientX - drag.x) * 0.006; orbit.pitch = Math.min(Math.max(orbit.pitch + (e.clientY - drag.y) * 0.004, 0.08), 1.6);
    drag = { x: e.clientX, y: e.clientY }; orbit.touched = performance.now();
  });
  addEventListener('pointerup', () => { drag = null; });
  cv.addEventListener('wheel', (e) => { if (!presenting) return; e.preventDefault(); e.stopImmediatePropagation(); orbit.zoom = Math.min(Math.max(orbit.zoom * Math.exp(e.deltaY * 0.0012), 0.35), 3); orbit.touched = performance.now(); }, { passive: false, capture: true });

  function updateHud() {
    if (!presenting) return;
    const c = o.caption();
    if ($('srTitle').textContent !== c.title) { const cap = $('srCap'); cap.classList.add('swap'); setTimeout(() => { $('srTitle').textContent = c.title; cap.classList.remove('swap'); }, 450); }
    $('srOver').textContent = c.over; $('srBy').textContent = c.by || ''; $('srNote').textContent = c.note || '';
    $('srBadge').textContent = c.proposed ? 'Proposed' : 'Existing'; $('srBadge').className = 'badge' + (c.proposed ? '' : ' ex');
    const n = Object.keys(markers).length;
    $('srDot').className = inRoom ? '' : 'off';
    $('srLiveText').textContent = inRoom ? (n ? `Live · ${n} headset${n === 1 ? '' : 's'}` : 'Live · waiting for headsets') : 'Not in a room';
    $('srLiveRoom').textContent = inRoom ? `Room ${roomCode}` : '';
    $('srJoinHint').innerHTML = inRoom ? `Join from a headset<br><b>${esc(location.host + location.pathname)}</b> · room <b>${esc(roomCode)}</b>` : '';
    const fm = view.mode === 'follow' && markers[view.follow];
    $('srViewName').textContent = view.mode === 'plan' ? 'Plan view' : fm ? `Through the eyes of ${nameOf(view.follow)}` : 'Overview';
    const vi = $('srView').querySelector('i'); vi.style.display = fm ? 'inline-block' : 'none'; if (fm) vi.style.background = css3(view.follow);
    $('srLegend').innerHTML = ordered().map((id) => `<div class="chip glass${fm && view.follow === id ? ' on' : ''}"><i style="background:${css3(id)}"></i>${nameOf(id)}</div>`).join('');
  }

  // ------------------------------------------------------------ every frame
  let lastHead = 0, lastHb = 0, lastStateCheck = 0, lastStateSent = 0;
  app.on('update', (dt) => {
    const now = performance.now();
    smoothMarkers(dt);
    if (inRoom) {
      if (isHost && now - lastStateCheck > 250) {      // the host shares any change, and the whole state every 3 s
        lastStateCheck = now;
        const s = o.getState(), k = JSON.stringify(s);
        if (k !== lastStateKey || now - lastStateSent > 3000) { lastStateKey = k; lastStateSent = now; toGuests({ t: 'state', s }); if (presenting) buildBar(); updateHud(); }
      }
      if (app.xr.active && o.isAR() && now - lastHead > HEAD_MS) {
        lastHead = now; const p = camera.getPosition(), r = camera.getRotation(), m = { t: 'head', p: [p.x, p.y, p.z], r: [r.x, r.y, r.z, r.w] };
        if (isHost) toGuests({ ...m, id: peer.id }); else send(hostConn, m);
      }
      flushTable(now);
      if (now - lastHb > HB_MS) {
        lastHb = now;
        if (isHost) { toGuests({ t: 'hb' }); for (const [id, t] of Object.entries(lastFromGuest)) if (now - t > GUEST_TIMEOUT) dropGuest(id); }
        else { send(hostConn, { t: 'hb' }); if (now - lastFromHost > HOST_TIMEOUT) lostHost(); }
        say(statusText());
      }
    }
    if (presenting) {
      const key = ordered().join(); if (key !== headsetKey) { headsetKey = key; buildBar(); updateHud(); }
      presentCamera(dt); drawLines(); updateTags();
    }
  });
  setInterval(updateHud, 1000);
  try { $('srName').value = new URLSearchParams(location.search).get('name') || localStorage.getItem('atu-shared-name') || ''; } catch { }
  $('srJoin').onclick = join;
  $('srRoom').onkeydown = (e) => { if (e.key === 'Enter') join(); };
  $('srPresent').onclick = () => setPresenting(true);
  if (new URLSearchParams(location.search).get('room')) setTimeout(join, 300);

  return {
    get inRoom() { return inRoom; }, get isHost() { return isHost; }, get presenting() { return presenting; },
    canLead, arStarted, arEnded, tableMoved, poseTable, setPresenting, updateHud,
    _test: {                                           // for automated tests without headsets
      sendHead: (p, r) => { const m = { t: 'head', p, r }; if (isHost) toGuests({ ...m, id: peer.id }); else send(hostConn, m); },
      get tablePose() { return tablePose; }, markers,
    },
  };
}
