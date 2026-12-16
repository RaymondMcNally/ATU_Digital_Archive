/* Proposals admin: turn an OBJ (with its MTL) or an STL from Revit, Rhino, SketchUp or Archicad into a GLB in the borough grid.
   Borough grid (the site kit's GLB): x = ITM E − 567100.1, y = m OD, z = −(ITM N − 833788.2).
   CAD files are usually Z up (X east, Y north, Z level), sometimes Y up already, and in metres, millimetres, centimetres or feet.
   The importer tries each reading and keeps the one that lands on a site at a sensible level; the admin can override it.
   window.MeshImport = { read(files) → parsed, toGLB(parsed, opts, sites) → { glb, used, choices } } */
(function (root) {
  'use strict';
  const UNITS = { m: 1, mm: 0.001, cm: 0.01, ft: 0.3048, in: 0.0254 };
  const UNIT_NAME = { m: 'metres', mm: 'millimetres', cm: 'centimetres', ft: 'feet', in: 'inches' };

  // ---------------------------------------------------------------- OBJ + MTL
  function parseMTL(text) {
    const M = {}; let cur = null;
    for (const raw of text.split(/\r?\n/)) {
      const l = raw.trim(); if (!l || l[0] === '#') continue;
      const p = l.split(/\s+/), k = p[0].toLowerCase();
      if (k === 'newmtl') { cur = M[p.slice(1).join(' ')] = { color: [0.8, 0.8, 0.8], opacity: 1 }; }
      else if (!cur) continue;
      else if (k === 'kd') cur.color = [+p[1], +p[2], +p[3]].map((v) => (isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.8));
      else if (k === 'd') cur.opacity = Math.min(1, Math.max(0, +p[1]));
      else if (k === 'tr') cur.opacity = Math.min(1, Math.max(0, 1 - +p[1]));
    }
    return M;
  }
  function parseOBJ(text, mtl) {
    const V = [], groups = new Map(); let mat = '';
    const get = (m) => { if (!groups.has(m)) groups.set(m, []); return groups.get(m); };
    let tri = get(mat);
    const lines = text.split(/\r?\n/);
    for (let li = 0; li < lines.length; li++) {
      let l = lines[li];
      while (l.endsWith('\\') && li + 1 < lines.length) l = l.slice(0, -1) + ' ' + lines[++li];
      const c0 = l.charCodeAt(0);
      if (c0 === 118 && l.charCodeAt(1) === 32) { const p = l.trim().split(/\s+/); V.push(+p[1], +p[2], +p[3]); }   // "v "
      else if (c0 === 102 && l.charCodeAt(1) === 32) {                                                               // "f "
        const p = l.trim().split(/\s+/), n = V.length / 3, idx = [];
        for (let i = 1; i < p.length; i++) { let k = parseInt(p[i], 10); if (!k) continue; idx.push(k < 0 ? n + k : k - 1); }
        for (let i = 1; i + 1 < idx.length; i++) tri.push(idx[0], idx[i], idx[i + 1]);
      } else if (l.startsWith('usemtl')) { mat = l.slice(6).trim(); tri = get(mat); }
    }
    const prims = [...groups].filter(([, t]) => t.length).map(([m, t]) => ({ name: m || 'default', idx: t, mat: (mtl && mtl[m]) || null }));
    return { kind: 'OBJ', pos: new Float64Array(V), prims, hasMtl: !!mtl };
  }

  // ---------------------------------------------------------------- STL (binary or ASCII)
  function parseSTL(buf) {
    const dv = new DataView(buf), n = buf.byteLength >= 84 ? dv.getUint32(80, true) : 0;
    if (n && 84 + n * 50 === buf.byteLength) {
      const pos = new Float64Array(n * 9);
      for (let i = 0; i < n; i++) for (let j = 0; j < 9; j++) pos[i * 9 + j] = dv.getFloat32(84 + i * 50 + 12 + j * 4, true);
      return { kind: 'STL', pos, prims: [{ name: 'default', idx: null, mat: null }] };
    }
    const t = new TextDecoder().decode(buf), V = [], re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g; let m;
    while ((m = re.exec(t))) V.push(+m[1], +m[2], +m[3]);
    if (!V.length) throw new Error('This STL has no triangles in it.');
    return { kind: 'STL', pos: new Float64Array(V), prims: [{ name: 'default', idx: null, mat: null }] };
  }

  async function read(files) {
    files = [...files];
    const ext = (f) => f.name.split('.').pop().toLowerCase();
    const obj = files.find((f) => ext(f) === 'obj'), stl = files.find((f) => ext(f) === 'stl'), mtlF = files.find((f) => ext(f) === 'mtl');
    if (obj) {
      const text = await obj.text(), mtl = mtlF ? parseMTL(await mtlF.text()) : null, P = parseOBJ(text, mtl);
      const wants = (text.match(/^mtllib\s+(.+)$/m) || [])[1];
      P.name = obj.name; P.mtlWanted = wants ? wants.trim() : ''; return P;
    }
    if (stl) { const P = parseSTL(await stl.arrayBuffer()); P.name = stl.name; return P; }
    throw new Error('Choose a GLB, an OBJ (with its .mtl, to keep the colours) or an STL file.');
  }

  // ---------------------------------------------------------------- which reading puts it on a site?
  const toGrid = (up, s) => up === 'z' ? (x, y, z) => [x * s, z * s, -y * s] : (x, y, z) => [x * s, y * s, z * s];
  function boxOf(pos, f) {
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i += 3) { const p = f(pos[i], pos[i + 1], pos[i + 2]); for (let r = 0; r < 3; r++) { if (p[r] < mn[r]) mn[r] = p[r]; if (p[r] > mx[r]) mx[r] = p[r]; } }
    return { mn, mx };
  }
  function score(b, sites) {
    const c = [(b.mn[0] + b.mx[0]) / 2, (b.mn[2] + b.mx[2]) / 2], size = Math.max(b.mx[0] - b.mn[0], b.mx[1] - b.mn[1], b.mx[2] - b.mn[2]);
    let d = Infinity, site = null; for (const s of sites) { const e = Math.hypot(c[0] - s.target[0], c[1] - s.target[2]); if (e < d) { d = e; site = s; } }
    const base = b.mn[1], lev = base > -20 && base < 400 ? 0 : 500, sz = size > 1 && size < 600 ? 0 : 1000;
    return { d, site, cost: d + lev + sz, size, base };
  }
  function choose(P, opts, sites) {
    const ups = opts.up && opts.up !== 'auto' ? [opts.up] : ['z', 'y'], units = opts.units && opts.units !== 'auto' ? [opts.units] : ['m', 'mm', 'ft', 'cm', 'in'];
    const all = [];
    for (const up of ups) for (const u of units) { const b = boxOf(P.pos, toGrid(up, UNITS[u])); all.push(Object.assign({ up, units: u, box: b }, score(b, sites))); }
    all.sort((a, b) => a.cost - b.cost || (a.up === 'z' ? -1 : 1));      // ties: Z up and metres, the CAD default
    return all[0];
  }

  // ---------------------------------------------------------------- GLB: one node (translated to the model's middle) and a primitive per material
  function toGLB(P, opts, sites) {
    const used = choose(P, opts || {}, sites), f = toGrid(used.up, UNITS[used.units]);
    const o = [Math.round((used.box.mn[0] + used.box.mx[0]) / 2), Math.round(used.box.mn[1]), Math.round((used.box.mn[2] + used.box.mx[2]) / 2)];
    const vert = (i) => { const p = f(P.pos[i * 3], P.pos[i * 3 + 1], P.pos[i * 3 + 2]); return [p[0] - o[0], p[1] - o[1], p[2] - o[2]]; };
    const chunks = [], bufferViews = [], accessors = [], materials = [], primitives = []; let off = 0, tris = 0;
    const add = (arr, target) => { const b = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength); chunks.push(b); bufferViews.push({ buffer: 0, byteOffset: off, byteLength: b.byteLength, target }); off += b.byteLength; const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(new Uint8Array(pad)); off += pad; } return bufferViews.length - 1; };
    for (const pr of P.prims) {
      const nT = pr.idx ? pr.idx.length / 3 : P.pos.length / 9; if (!nT) continue;
      // flat-shaded, but corners that share a point and a face direction share a vertex (CAD faces are fans of coplanar triangles)
      const pos = [], nor = [], ind = [], seen = new Map(), mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
      const corner = (vi, p, n) => {
        const key = (pr.idx ? vi : p.map((x) => Math.round(x * 1e4)).join(',')) + '|' + n.map((x) => Math.round(x * 200)).join(',');
        let k = seen.get(key);
        if (k === undefined) { k = pos.length / 3; seen.set(key, k); pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); for (let r = 0; r < 3; r++) { if (p[r] < mn[r]) mn[r] = p[r]; if (p[r] > mx[r]) mx[r] = p[r]; } }
        ind.push(k);
      };
      for (let t = 0; t < nT; t++) {
        const ia = pr.idx ? pr.idx[t * 3] : t * 3, ib = pr.idx ? pr.idx[t * 3 + 1] : t * 3 + 1, ic = pr.idx ? pr.idx[t * 3 + 2] : t * 3 + 2;
        const a = vert(ia), b = vert(ib), c = vert(ic);
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const L = Math.hypot(...n);
        if (!(L > 1e-12)) continue;                                                  // drop degenerate triangles
        n = n.map((x) => x / L);
        corner(ia, a, n); corner(ib, b, n); corner(ic, c, n);
      }
      if (!ind.length) continue; tris += ind.length / 3;
      const nv0 = pos.length / 3, I = nv0 < 65536 ? new Uint16Array(ind) : new Uint32Array(ind);
      const pv = add(new Float32Array(pos), 34962), nv = add(new Float32Array(nor), 34962), iv = add(I, 34963);
      accessors.push({ bufferView: pv, componentType: 5126, count: nv0, type: 'VEC3', min: mn, max: mx });
      accessors.push({ bufferView: nv, componentType: 5126, count: nv0, type: 'VEC3' });
      accessors.push({ bufferView: iv, componentType: nv0 < 65536 ? 5123 : 5125, count: ind.length, type: 'SCALAR' });
      const m = pr.mat || { color: [0.82, 0.81, 0.78], opacity: 1 };
      materials.push({ name: pr.name, doubleSided: true, alphaMode: m.opacity < 0.99 ? 'BLEND' : 'OPAQUE', pbrMetallicRoughness: { baseColorFactor: [...m.color, m.opacity], metallicFactor: 0, roughnessFactor: 0.9 } });
      primitives.push({ attributes: { POSITION: accessors.length - 3, NORMAL: accessors.length - 2 }, indices: accessors.length - 1, material: materials.length - 1 });
    }
    if (!primitives.length) throw new Error('No faces found in the file.');
    const json = { asset: { version: '2.0', generator: `ATU Design Archive proposals admin (from ${P.kind})` }, scene: 0, scenes: [{ nodes: [0] }],
      nodes: [{ name: (P.name || 'proposal').replace(/\.\w+$/, ''), mesh: 0, translation: o }], meshes: [{ primitives }], materials, accessors, bufferViews, buffers: [{ byteLength: off }] };
    let js = new TextEncoder().encode(JSON.stringify(json)); const jp = (4 - (js.length % 4)) % 4;
    if (jp) { const t = new Uint8Array(js.length + jp).fill(32); t.set(js); js = t; }
    const total = 12 + 8 + js.length + 8 + off, out = new Uint8Array(total), dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546C67, true); dv.setUint32(4, 2, true); dv.setUint32(8, total, true);
    dv.setUint32(12, js.length, true); dv.setUint32(16, 0x4E4F534A, true); out.set(js, 20);
    let p = 20 + js.length; dv.setUint32(p, off, true); dv.setUint32(p + 4, 0x004E4942, true); p += 8;
    for (const c of chunks) { out.set(c, p); p += c.length; }
    return { glb: out.buffer, used, tris, unitName: UNIT_NAME[used.units] };
  }

  root.MeshImport = { read, toGLB, UNIT_NAME };
})(window);
