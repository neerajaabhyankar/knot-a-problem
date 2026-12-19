(function () {
  'use strict';
  const T = window.THREE;
  const D = JSON.parse(document.getElementById('model').textContent);
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const RINGVAR = ['--ringA', '--ringB', '--ringC', '--ringD'];
  const ringColour = (r) => css(RINGVAR[r]);
  const all = [];
  if (!T) { document.querySelectorAll('.view').forEach((v) => { v.innerHTML = '<p class="small" style="padding:12px">3D view needs WebGL and the three.js script, which did not load.</p>'; }); return; }

  // ---------------------------------------------------------------- viewer core
  function viewer(el, { az = 0.6, el: elev = 0.35 } = {}) {
    const canvas = document.createElement('canvas');
    el.prepend(canvas);
    let renderer;
    try { renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true }); }
    catch (e) { el.innerHTML = '<p class="small" style="padding:12px">This browser could not start WebGL.</p>'; return null; }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    const scene = new T.Scene();
    const camera = new T.PerspectiveCamera(34, 1, 1, 10000);
    scene.add(new T.HemisphereLight(0xffffff, 0x5a6068, 0.75));
    const key = new T.DirectionalLight(0xffffff, 0.55); scene.add(key);
    const fill = new T.DirectionalLight(0xffffff, 0.25); fill.position.set(-1, 0.6, -0.8); scene.add(fill);
    const root = new T.Group(); scene.add(root);
    const V = { el, canvas, renderer, scene, camera, root, az, el0: elev, elv: elev, dist: 500, target: new T.Vector3(), radius: 200, frame: null, dirty: true };
    const place = () => {
      const r = V.dist, ce = Math.cos(V.elv);
      camera.position.set(V.target.x + r * ce * Math.cos(V.az), V.target.y + r * Math.sin(V.elv), V.target.z + r * ce * Math.sin(V.az));
      camera.up.set(0, 1, 0); camera.lookAt(V.target);
      camera.near = Math.max(0.5, r - V.radius * 2.5); camera.far = r + V.radius * 3;
      camera.updateProjectionMatrix();
      key.position.copy(camera.position);
    };
    V.fit = (centre, radius) => {
      V.target.set(centre[0], centre[1], centre[2]); V.radius = radius;
      const v = camera.fov * Math.PI / 360, h = Math.atan(Math.tan(v) * (camera.aspect || 1));
      V.dist = radius / Math.sin(Math.min(v, h)) * 1.05; V.dirty = true;
    };
    V.request = () => { V.dirty = true; };
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false); camera.aspect = w / h; V.dirty = true;
    };
    new ResizeObserver(resize).observe(el); resize();
    // drag to turn, wheel / pinch to zoom (the wheel only after you have clicked in, so scrolling past works)
    const live = new Map(); let pinch = 0, engaged = false;
    canvas.addEventListener('pointerdown', (e) => { engaged = true; canvas.setPointerCapture(e.pointerId); live.set(e.pointerId, [e.clientX, e.clientY]); });
    canvas.addEventListener('pointermove', (e) => {
      if (!live.has(e.pointerId)) return;
      const was = live.get(e.pointerId); live.set(e.pointerId, [e.clientX, e.clientY]);
      if (live.size === 1) { V.az += (e.clientX - was[0]) * 0.008; V.elv = Math.max(-1.45, Math.min(1.45, V.elv + (e.clientY - was[1]) * 0.008)); }
      else if (live.size === 2) { const [a, b] = [...live.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) V.dist *= pinch / d; pinch = d; }
      V.dirty = true;
    });
    const drop = (e) => { live.delete(e.pointerId); if (live.size < 2) pinch = 0; };
    canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
    canvas.addEventListener('pointerleave', () => { if (!live.size) engaged = false; });
    canvas.addEventListener('wheel', (e) => { if (!engaged) return; e.preventDefault(); V.dist *= Math.exp(e.deltaY * 0.0012); V.dirty = true; }, { passive: false });
    // labels pinned to points in the scene: an anchor object (moves with whatever it is attached to) and a chip
    const layer = el.querySelector('.chips');
    V.labels = [];
    V.label = (parent, at, text, cls, away) => {
      const anchor = new T.Object3D(); anchor.position.set(at[0], at[1], at[2]); parent.add(anchor);
      let centre = null;
      if (away) { centre = new T.Object3D(); centre.position.set(away[0], away[1], away[2]); parent.add(centre); }
      const chip = document.createElement('span'); chip.className = 'chip ' + (cls || ''); chip.textContent = text; layer.appendChild(chip);
      V.labels.push({ anchor, chip, centre }); return chip;
    };
    const v3 = new T.Vector3(), c3 = new T.Vector3();
    const placeLabels = () => {
      const w = el.clientWidth, h = el.clientHeight;
      V.labels.forEach(({ anchor, chip, centre }) => {
        anchor.updateWorldMatrix(true, false); anchor.getWorldPosition(v3); v3.project(camera);
        const vis = anchor.visible !== false && v3.z < 1 && chip.dataset.hide !== '1';
        chip.style.display = vis ? '' : 'none';
        let x = (v3.x + 1) / 2 * w, y = (1 - v3.y) / 2 * h;
        if (centre) {   // push the chip out from the centre, so labels round a small face do not pile up
          centre.updateWorldMatrix(true, false); centre.getWorldPosition(c3); c3.project(camera);
          const cx = (c3.x + 1) / 2 * w, cy = (1 - c3.y) / 2 * h, d = Math.hypot(x - cx, y - cy) || 1;
          x += (x - cx) / d * 26; y += (y - cy) / d * 26;
          chip.style.transform = 'translate(-50%, -50%)';
        }
        chip.style.left = x.toFixed(1) + 'px'; chip.style.top = y.toFixed(1) + 'px';
      });
    };
    V.tick = (now) => { if (V.frame) V.frame(now); if (V.dirty) { place(); renderer.render(scene, camera); if (layer) placeLabels(); V.dirty = false; } };
    all.push(V); (window.__views = window.__views || {})[el.id] = V;
    return V;
  }
  (function loop(now) { all.forEach((V) => V.tick(now)); requestAnimationFrame(loop); })(0);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => all.forEach((V) => V.request()));

  // ---------------------------------------------------------------- geometry
  const geomOf = (tris) => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(tris.flat(2), 3));
    g.computeVertexNormals();
    return g;
  };
  const fan = (poly) => { const out = []; for (let i = 1; i + 1 < poly.length; i++) out.push([poly[0], poly[i], poly[i + 1]]); return out; };
  /** An arm (or a piece of one): 2k corners, start ring then end ring. */
  function solidTris(v) {
    const k = v.length / 2, S = v.slice(0, k), E = v.slice(k), tris = [];
    for (let j = 0; j < k; j++) { const j2 = (j + 1) % k; tris.push([S[j], E[j2], S[j2]], [S[j], E[j], E[j2]]); }
    tris.push(...fan([...S].reverse()), ...fan(E));
    return tris;
  }
  function solidEdges(v) {
    const k = v.length / 2, S = v.slice(0, k), E = v.slice(k), segs = [];
    for (let j = 0; j < k; j++) { const j2 = (j + 1) % k; segs.push(S[j], E[j], S[j], S[j2], E[j], E[j2]); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(segs.flat(), 3)); return g;
  }
  const paper = (colour, o = {}) => new T.MeshStandardMaterial({ color: colour, roughness: 0.92, metalness: 0, flatShading: true, side: T.DoubleSide,
    transparent: !!o.opacity, opacity: o.opacity ?? 1, depthWrite: !o.opacity, polygonOffset: !!o.offset, polygonOffsetFactor: o.offset || 0, polygonOffsetUnits: o.offset || 0 });
  const lineMat = (o = 0.45) => new T.LineBasicMaterial({ color: 0x1d2126, transparent: true, opacity: o });
  function armGroup(verts, colour, o = {}) {
    const g = new T.Group();
    g.add(new T.Mesh(geomOf(solidTris(verts)), paper(colour, o)));
    g.add(new T.LineSegments(solidEdges(verts), lineMat(o.opacity ? 0.3 : 0.5)));
    return g;
  }
  function flatGroup(poly, colour, o = {}) {
    const g = new T.Group();
    g.add(new T.Mesh(geomOf(fan(poly)), paper(colour, o)));
    const loop = []; poly.forEach((p, i) => loop.push(p, poly[(i + 1) % poly.length]));
    const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(loop.flat(), 3));
    g.add(new T.LineSegments(lg, lineMat(0.6)));
    return g;
  }
  const sphereOf = (pts) => {
    const c = [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length);
    return { c, r: Math.max(...pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]))) };
  };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const unit = (a) => mul(a, 1 / Math.hypot(...a));
  const lerp = (a, b, s) => add(a, mul(sub(b, a), s));
  const outward = (tab, eps) => { // nudge an outside tab off the face it lies on so it can be seen
    const n = unit([0, 1, 2].map((k) => { const u = sub(tab[1], tab[0]), v = sub(tab[2], tab[0]); return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]][k]; }));
    return tab.map((p) => add(p, mul(n, eps)));
  };
  const centroid = (pts) => [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length);
  function tabFacing(tab, arm) { // which side of its face is outside the arm it lies in? point the nudge that way
    const c = centroid(tab), a = centroid(arm.verts);
    const u = sub(tab[1], tab[0]), v = sub(tab[2], tab[0]);
    const n = unit([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
    const s = (c[0] - a[0]) * n[0] + (c[1] - a[1]) * n[1] + (c[2] - a[2]) * n[2];
    return s >= 0 ? n : mul(n, -1);
  }

  // ---------------------------------------------------------------- 1. the model
  (function model() {
    const el = document.getElementById('v-model'); if (!el) return;
    const V = viewer(el, { az: 0.9, el: 0.35 }); if (!V) return;
    const groups = [[], [], [], []];
    const insideTabs = [];
    D.arms.forEach((a) => {
      const g = armGroup(a.verts, ringColour(a.ring)); V.root.add(g); groups[a.ring].push(g);
      a.tabs.forEach((t) => {
        if (a.tabsOutside) { const n = tabFacing(t, D.arms[a.id % 6 === 5 ? a.id - 5 : a.id + 1]); const tg = flatGroup(t.map((p) => add(p, mul(n, 0.35))), ringColour(a.ring)); V.root.add(tg); groups[a.ring].push(tg); }
        else { const tg = flatGroup(t, ringColour(a.ring), { opacity: 0.9 }); tg.visible = false; V.root.add(tg); insideTabs.push([a.ring, tg]); groups[a.ring].push(tg); }
      });
    });
    const s = sphereOf(D.arms.flatMap((a) => a.verts)); V.fit(s.c, s.r);
    const shown = [true, true, true, true]; let xray = false;
    const apply = () => {
      groups.forEach((gs, r) => gs.forEach((g) => { g.visible = shown[r]; }));
      insideTabs.forEach(([r, g]) => { g.visible = shown[r] && xray; });
      V.root.traverse((o) => { if (o.isMesh && o.material && !o.material.transparent && xray) { o.material.transparent = true; o.material.opacity = 0.35; o.material.depthWrite = false; o.material.needsUpdate = true; } else if (o.isMesh && !xray && o.material.opacity === 0.35) { o.material.transparent = false; o.material.opacity = 1; o.material.depthWrite = true; o.material.needsUpdate = true; } });
      V.request();
    };
    document.querySelectorAll('[data-ring]').forEach((b) => b.addEventListener('click', () => { const r = +b.dataset.ring; shown[r] = !shown[r]; b.classList.toggle('on', shown[r]); apply(); }));
    const xb = document.getElementById('xray'); if (xb) xb.addEventListener('click', () => { xray = !xray; xb.classList.toggle('on', xray); apply(); });
    let spin = true; el.addEventListener('pointerdown', () => { spin = false; });
    V.frame = () => { if (spin) { V.az += 0.0025; V.request(); } };
    // close-ups of the two kinds of corner, seen from outside the model
    document.querySelectorAll('[data-corner]').forEach((b) => b.addEventListener('click', () => {
      const i = +b.dataset.corner, c = D.rings[0][i], r = Math.hypot(...c);
      [0, 1, 2, 3].forEach((q) => { shown[q] = q === 0; }); document.querySelectorAll('[data-ring]').forEach((x) => x.classList.toggle('on', +x.dataset.ring === 0)); apply();
      spin = false; V.target.set(c[0], c[1], c[2]); V.radius = 60; V.dist = 170;
      V.az = Math.atan2(c[2] / r, c[0] / r); V.elv = Math.asin(Math.max(-1, Math.min(1, c[1] / r)));
      V.request();
    }));
    document.querySelectorAll('[data-whole]').forEach((b) => b.addEventListener('click', () => {
      [0, 1, 2, 3].forEach((q) => { shown[q] = true; }); document.querySelectorAll('[data-ring]').forEach((x) => x.classList.add('on')); apply();
      V.fit(s.c, s.r); spin = false;
    }));
  })();

  // ---------------------------------------------------------------- 2. one ring and its mirror planes
  (function mirrors() {
    const el = document.getElementById('v-mirror'); if (!el) return;
    const V = viewer(el, { az: 0.3, el: 0.6 }); if (!V) return;
    const A = D.arms.filter((a) => a.ring === 0);
    const tint = new T.Color(ringColour(0)).lerp(new T.Color('#ffffff'), 0.45);
    A.forEach((a) => V.root.add(armGroup(a.verts, a.type === 'R' ? ringColour(0) : tint)));
    const ring = D.rings[0], n = ring.length;
    const hub = centroid(ring), axis = unit(D.arms[0].axis.map((_, k) => 0).map((_, k) => [1, 1, 1][k]));
    ring.forEach((c, i) => {
      const tin = unit(sub(c, ring[(i + n - 1) % n])), tout = unit(sub(ring[(i + 1) % n], c));
      const m = unit(add(tin, tout));
      // a square of the mirror plane through this corner, reaching across to the ring's axis
      const u = unit(sub(sub(hub, c), mul(m, (hub[0] - c[0]) * m[0] + (hub[1] - c[1]) * m[1] + (hub[2] - c[2]) * m[2])));
      const w = [m[1] * u[2] - m[2] * u[1], m[2] * u[0] - m[0] * u[2], m[0] * u[1] - m[1] * u[0]];
      const R = 0.42 * Math.hypot(...sub(ring[1], ring[0]));
      const quad = [add(c, mul(u, -0.25 * R)), add(c, mul(u, 1.1 * R)), add(add(c, mul(u, 1.1 * R)), mul(w, 0)), c];
      const sq = [add(add(c, mul(u, -0.3 * R)), mul(w, -0.7 * R)), add(add(c, mul(u, 1.15 * R)), mul(w, -0.7 * R)), add(add(c, mul(u, 1.15 * R)), mul(w, 0.7 * R)), add(add(c, mul(u, -0.3 * R)), mul(w, 0.7 * R))];
      const g = flatGroup(sq, css('--accent'), { opacity: 0.18 }); g.renderOrder = 2; V.root.add(g);
    });
    const s = sphereOf(A.flatMap((a) => a.verts)); V.fit(s.c, s.r * 1.05);
  })();

  // ---------------------------------------------------------------- 3. folding an arm
  function posed(chain, s) {
    const T3 = new Map();
    const rot = (ax, a) => { const [x, y, z] = ax, c = Math.cos(a), sn = Math.sin(a), C = 1 - c;
      return [[c + x * x * C, x * y * C - z * sn, x * z * C + y * sn], [y * x * C + z * sn, c + y * y * C, y * z * C - x * sn], [z * x * C - y * sn, z * y * C + x * sn, c + z * z * C]]; };
    const mv = (M, v) => [0, 1, 2].map((r) => M[r][0] * v[0] + M[r][1] * v[1] + M[r][2] * v[2]);
    const mm = (A, B) => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
    for (const P of chain) {
      if (!P.parent) { T3.set(P.id, { R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] }); continue; }
      const par = T3.get(P.parent), h = [P.hinge[0][0], P.hinge[0][1], 0], Rl = rot(P.axis, P.angle * s);
      T3.set(P.id, { R: mm(par.R, Rl), t: add(mv(par.R, sub(h, mv(Rl, h))), par.t) });
    }
    return T3;
  }
  const matOf = ({ R, t }) => new T.Matrix4().set(R[0][0], R[0][1], R[0][2], t[0], R[1][0], R[1][1], R[1][2], t[1], R[2][0], R[2][1], R[2][2], t[2], 0, 0, 0, 1);
  function netGroup(net, colour) {
    // inside of the tube (the side you draw on) is +z of the flat pattern: plain paper; the outside is coloured
    const parts = new Map();
    net.chain.forEach((P) => {
      const poly = P.poly.map(([x, y]) => [x, y, 0]);
      const g = new T.Group(); g.matrixAutoUpdate = false;
      const front = new T.Mesh(geomOf(fan(poly)), new T.MeshStandardMaterial({ color: css('--panel') || '#fffdf8', roughness: 0.95, side: T.FrontSide, flatShading: true }));
      const back = new T.Mesh(geomOf(fan(poly)), new T.MeshStandardMaterial({ color: P.id.startsWith('tab') ? css('--tab') : P.id === 'flap' ? css('--flap') : colour, roughness: 0.92, side: T.BackSide, flatShading: true, polygonOffset: P.id === 'flap', polygonOffsetFactor: 2, polygonOffsetUnits: 2 }));
      if (P.id === 'flap') front.material.polygonOffset = true, front.material.polygonOffsetFactor = 2, front.material.polygonOffsetUnits = 2;
      g.add(front, back);
      const loop = []; poly.forEach((p, i) => loop.push(p, poly[(i + 1) % poly.length]));
      const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(loop.flat(), 3));
      g.add(new T.LineSegments(lg, lineMat(0.7)));
      parts.set(P.id, g);
    });
    return parts;
  }
  (function fold() {
    const el = document.getElementById('v-fold'); if (!el) return;
    const V = viewer(el, { az: Math.PI / 2 - 0.35, el: 0.75 }); if (!V) return;
    let which = 'R', s = 0, playing = false, last = 0, parts = null;
    const slider = document.getElementById('fold-s'), badge = el.querySelector('.badge');
    // the strip lies along the screen, drawn side up: turn the pattern a quarter turn about its normal
    const turn = new T.Group(); turn.rotation.z = -Math.PI / 2; V.root.add(turn);
    const holder = new T.Group(); turn.add(holder);
    const build = () => {
      holder.clear();
      const net = D.nets[which];
      parts = netGroup(net, which === 'R' ? ringColour(0) : css('--ringA'));
      parts.forEach((g) => holder.add(g));
      el.querySelectorAll('.chips .chip').forEach((c) => c.remove()); V.labels.length = 0;
      const k = net.faces.length;
      net.X.forEach((x, j) => {
        const face = parts.get('face' + Math.min(j, k - 1));
        V.label(face, [x, net.lamS[j], 0], 'P' + j, 'p');
        V.label(face, [x, net.lamE[j], 0], 'Q' + j, 'q');
      });
      const pts = net.chain.flatMap((P) => P.poly.map(([x, y]) => [x, y, 0]));
      const c = sphereOf(pts);
      holder.position.set(-c.c[0], -c.c[1], 0);
      V.fit([0, 0, 0], c.r * 0.62);
      pose();
    };
    const pose = () => {
      const net = D.nets[which], T3 = posed(net.chain, s);
      net.chain.forEach((P) => { const g = parts.get(P.id); g.matrix.copy(matOf(T3.get(P.id))); g.matrixWorldNeedsUpdate = true; });
      if (badge) badge.textContent = `${which === 'R' ? 'arm template R' : 'arm template L'} — folded ${Math.round(s * 100)}%`;
      // once glued, line 3 lies on line 0: show one set of names there, not two on top of each other
      const k = net.faces.length;
      el.querySelectorAll('.chips .chip').forEach((c) => { c.dataset.hide = s > 0.97 && /^[PQ]/.test(c.textContent) && +c.textContent.slice(1) === k ? '1' : '0'; });
      V.request();
    };
    slider.addEventListener('input', () => { s = +slider.value; playing = false; pose(); });
    document.querySelectorAll('[data-fold]').forEach((b) => b.addEventListener('click', () => {
      which = b.dataset.fold; document.querySelectorAll('[data-fold]').forEach((x) => x.classList.toggle('on', x === b)); build();
    }));
    const pb = document.getElementById('fold-play');
    pb.addEventListener('click', () => { playing = !playing; if (playing && s >= 1) s = 0; last = 0; });
    V.frame = (now) => { if (!playing) return; if (last) { s = Math.min(1, s + (now - last) / 4000); slider.value = s; pose(); if (s >= 1) playing = false; } last = now; };
    build();
  })();

  // ---------------------------------------------------------------- 4. a joint
  (function joint() {
    const el = document.getElementById('v-joint'); if (!el) return;
    const V = viewer(el, { az: 0.4, el: 0.4 }); if (!V) return;
    const A0 = D.arms[0], A1 = D.arms[1];
    const g0 = armGroup(A0.verts, ringColour(0)); V.root.add(g0);
    A0.tabs.forEach((t) => V.root.add(flatGroup(t, css('--tab'))));
    const g1 = armGroup(A1.verts, css('--ringA'), { opacity: 0.45 }); V.root.add(g1);
    const mid = [0, 1, 2].map((k) => (A0.marks.Q[0][k] + A0.marks.Q[1][k] + A0.marks.Q[2][k]) / 3);
    const qChips = [0, 1, 2].map((j) => V.label(V.root, A0.marks.Q[j], 'A1 Q' + j, 'q', mid));
    const pChips = [0, 1, 2].map((j) => V.label(g1, A1.marks.P[j], 'A2 P' + j, 'p', mid));
    const corner = D.rings[0][1];
    // frame the corner from outside the model, a tube's length or so across
    V.fit(corner, 45);
    // look at the corner cut at a slant: along its normal, tipped toward the outside of the bend and across it
    const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const m = unit(add(A0.axis, A1.axis)), out = unit(sub(A1.axis, A0.axis)), side = unit(cr(A0.axis, A1.axis));
    const look = unit(add(add(m, mul(out, 0.6)), mul(side, 0.7)));
    V.az = Math.atan2(look[2], look[0]); V.elv = Math.asin(look[1]);
    const D0 = D.tabDepthMm + 3;
    let f = 1, playing = false, last = 0;
    const slider = document.getElementById('joint-s');
    const pose = () => {
      const d = mul(A1.axis, f * D0 * 2.2); g1.position.set(d[0], d[1], d[2]);
      const joined = f < 0.02;   // together: one name per corner
      qChips.forEach((c, j) => { c.textContent = joined ? `Q${j} = P${j}` : `A1 Q${j}`; });
      pChips.forEach((c) => { c.dataset.hide = joined ? '1' : '0'; });
      V.request();
    };
    slider.addEventListener('input', () => { f = 1 - +slider.value; playing = false; pose(); });
    document.getElementById('joint-play').addEventListener('click', () => { playing = !playing; if (playing && f <= 0) f = 1; last = 0; });
    V.frame = (now) => { if (!playing) return; if (last) { f = Math.max(0, f - (now - last) / 2500); slider.value = 1 - f; pose(); if (f <= 0) playing = false; } last = now; };
    pose();
  })();

  // ---------------------------------------------------------------- 5. the weave, step by step
  (function weave() {
    const el = document.getElementById('v-weave'); if (!el) return;
    const V = viewer(el, { az: 0.9, el: 0.35 }); if (!V) return;
    const steps = D.steps, N = steps.length;
    const groups = steps.map((st) => { const g = armGroup(st.verts, ringColour(st.ring)); g.visible = false; V.root.add(g); return g; });
    // tabs belong to the piece that carries them (the last piece of each arm); outside ones appear once both sides are in
    const carrier = new Map(); steps.forEach((st, k) => { const lastPiece = steps.filter((x) => x.arm === st.arm).at(-1); if (lastPiece === st) carrier.set(st.arm, k); });
    const tabs = [];
    D.arms.forEach((a) => {
      const k = carrier.get(a.id);
      const nextArm = D.arms[a.ring * 6 + (a.i + 1) % 6];
      const nextFirst = steps.findIndex((x) => x.arm === nextArm.id);
      a.tabs.forEach((t) => {
        const tg = flatGroup(a.tabsOutside ? t.map((p) => add(p, mul(tabFacing(t, nextArm), 0.35))) : t, a.tabsOutside ? ringColour(a.ring) : css('--tab'));
        tg.visible = false; V.root.add(tg); tabs.push({ g: tg, k, nk: nextFirst, outside: a.tabsOutside });
      });
    });
    const s = sphereOf(D.arms.flatMap((a) => a.verts)); V.fit(s.c, s.r);
    let cur = 0, u = 1, playing = false, last = 0, auto = false;
    const slider = document.getElementById('weave-s'), info = document.getElementById('weave-info'), list = document.getElementById('weave-list');
    slider.max = N; slider.value = 1;
    steps.forEach((st, k) => { const d = document.createElement('div'); d.innerHTML = `<span class="dot" style="background:${ringColour(st.ring)}"></span>${st.n}. ${st.label}`; d.addEventListener('click', () => go(k, 0)); list.appendChild(d); });
    const along = (path, f) => { // position along a polyline, by length
      const L = []; let tot = 0; for (let i = 0; i + 1 < path.length; i++) { const l = Math.hypot(...sub(path[i + 1], path[i])); L.push(l); tot += l; }
      let d = f * tot; for (let i = 0; i < L.length; i++) { if (d <= L[i] || i === L.length - 1) return lerp(path[i], path[i + 1], L[i] ? Math.min(1, d / L[i]) : 1); d -= L[i]; }
      return path[path.length - 1];
    };
    function show() {
      groups.forEach((g, k) => { g.visible = k <= cur; g.position.set(0, 0, 0); });
      const p = along(steps[cur].path, u); groups[cur].position.set(p[0], p[1], p[2]);
      tabs.forEach((t) => {
        if (t.outside) t.g.visible = cur > Math.max(t.k, t.nk) || (cur === Math.max(t.k, t.nk) && u >= 1);
        else t.g.visible = t.k < cur || (t.k === cur && u >= 1);
        if (t.k === cur && !t.outside) t.g.position.set(p[0], p[1], p[2]); else t.g.position.set(0, 0, 0);
        if (t.k === cur && !t.outside) t.g.visible = true;
      });
      info.innerHTML = steps[cur].html;
      [...list.children].forEach((d, k) => d.classList.toggle('cur', k === cur));
      const row = list.children[cur];
      if (row && auto) { // scroll the list only, never the page
        const top = row.offsetTop - list.offsetTop, bottom = top + row.offsetHeight;
        if (top < list.scrollTop) list.scrollTop = top; else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
      }
      slider.value = cur + 1;
      V.request();
    }
    function go(k, uu) { cur = Math.max(0, Math.min(N - 1, k)); u = uu; playing = uu < 1; last = 0; auto = true; show(); }
    slider.addEventListener('input', () => go(+slider.value - 1, 0));
    document.getElementById('weave-prev').addEventListener('click', () => go(cur - 1, 0));
    document.getElementById('weave-next').addEventListener('click', () => go(cur + 1, 0));
    document.getElementById('weave-all').addEventListener('click', () => { cur = N - 1; u = 1; playing = false; show(); });
    V.frame = (now) => { if (!playing) return; if (last) { u = Math.min(1, u + (now - last) / 2600); show(); if (u >= 1) playing = false; } last = now; };
    go(0, 0);
  })();

})();
