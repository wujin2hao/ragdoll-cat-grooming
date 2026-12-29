/* 布偶猫模型。形体网格由 rig.js 的同一套 SDF 投影生成，姿态只来自 Rig.solvePose。 */
(function (RG) {
  'use strict';
  const T = THREE, U = RG.U, V = RG.V, M = RG.M, R = RG.Rig;
  const lin = hex => new T.Color(hex).toArray(), mix = V.lerp, sm = (a, b, x) => U.smooth(U.clamp01((x - a) / (b - a)));
  const K = { cream: lin('#FFF1DC'), white: lin('#FFFCF5'), saddle: lin('#DDB894'), mask: lin('#A67D66'), dark: lin('#6E4E42'), skin: lin('#EBCFB0') };

  const G = RG.Geo = {
    // 给几何体刷一个统一顶点色，便于合并成一次绘制
    paint(g, hex, m) {
      g = g.index ? g.toNonIndexed() : g;
      if (m) g.applyMatrix4(m);
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      const c = lin(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set(c, i * 3);
      g.setAttribute('color', new T.BufferAttribute(a, 3));
      return g;
    },
    at(x, y, z, rx, ry, rz, sx, sy, sz) {
      return new T.Matrix4().fromArray(M.chain(M.move(x, y, z), M.ry(ry || 0), M.rx(rx || 0), M.rz(rz || 0), M.scale(sx || 1, sy || sx || 1, sz || sx || 1)));
    },
    merge: list => { const g = T.mergeGeometries(list); list.forEach(x => x.dispose()); return g; },
    vmat: o => new T.MeshLambertMaterial(Object.assign({ vertexColors: true }, o))
  };

  function torsoColor(p, n) {
    if (n[1] < -0.42) return K.white;
    if (p[0] < -1.2) return mix(K.white, K.cream, sm(-1.7, -1.2, p[0]));
    return mix(K.cream, K.saddle, sm(1.45, 2.3, p[1]) * 0.75 * sm(-1.4, -0.5, p[0]) + sm(1.7, 2.6, p[0]) * 0.35);
  }
  // 双色布偶脸：深色面罩 + 倒 V 白鼻梁
  function headColor(p) {
    const [x, y, z] = p, v = Math.abs(x) - (0.1 + Math.max(0, 0.62 - y) * 0.34);
    const e = Math.hypot((Math.abs(x) - 0.47) / 0.5, (y - 0.12) / 0.62); // 眼周最深，往外晕开
    const ear = 1 - sm(0.1, 0.55, Math.hypot(Math.abs(x) - 0.62, y - 0.85, z));
    const m = sm(-0.03, 0.12, v) * Math.max((1 - sm(0.62, 1.15, e)) * sm(0.1, 0.45, z), ear * 0.85);
    return mix(mix(K.cream, K.white, sm(0, 0.5, z)), K.mask, m);
  }

  function skin(S, from, stretch, seg, color) {
    const g = new T.SphereGeometry(1, seg, seg * 0.6 | 0), pos = g.attributes.position, nor = g.attributes.normal, col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const d = V.norm([pos.getX(i) * stretch[0], pos.getY(i) * stretch[1], pos.getZ(i) * stretch[2]]), p = R.surface(S, from, d), n = R.normalAt(S, p);
      pos.setXYZ(i, ...p); nor.setXYZ(i, ...n); col.set(color(p, n), i * 3);
    }
    g.setAttribute('color', new T.BufferAttribute(col, 3)); g.deleteAttribute('uv');
    return g;
  }
  const faceZ = (x, y) => R.surface(R.HEAD, [x, y, 0], [0, 0, 1])[2];

  const EYE_FS = `
    varying vec2 vUv; uniform float uOpen, uHappy, uAngry, uLid, uPupil, uSide; uniform vec2 uLook;
    float cov(float d) { return clamp(.5 - d / fwidth(d), 0., 1.); }
    void main() {
      vec2 p = vUv * 2.4 - 1.2; float inner = -p.x * uSide;
      vec3 ink = vec3(.028, .012, .010), c = ink; float a;
      if (uHappy > .5) {
        float y = .30 - 1.0 * p.x * p.x; a = cov(abs(p.y - y) / sqrt(1. + 4. * p.x * p.x) - .13 * (1. - .35 * abs(p.x))) * cov(abs(p.x) - .86);
      } else {
        float o = max(.05, uOpen);
        float d = (length(p / vec2(.92, .98 * o)) - 1.) * .8;                      // 眼形
        float top = 1.05 - uLid * 1.15 - uAngry * (.42 + .62 * inner)
          + uLid * (1. - min(1., uAngry * 3.)) * (.24 * inner - .5 * p.x * p.x); // 眼皮：惬意时外眼角下垂，发火时内侧斜切
        float cut = p.y - top * o; d = max(d, cut);
        a = cov(d);
        float in1 = cov(max(d + .13, 0. + cut + .17));
        vec2 q = p - uLook * vec2(.17, .13); q.y /= max(.35, o);
        float r = length(q * vec2(1., .95));
        vec3 iris = mix(vec3(.30, .82, 1.), vec3(.030, .19, .62), smoothstep(-.75, .75, q.y));
        iris = mix(iris, vec3(.012, .07, .28), smoothstep(.58, .86, r));
        iris += vec3(.10, .22, .25) * smoothstep(.55, .0, length(q - vec2(0., -.48)));
        float pw = mix(.16, .62, uPupil), pd = length(q / vec2(pw, max(pw, .50))) - 1.;
        iris = mix(iris, vec3(.006, .006, .015), cov(pd * pw));
        iris = mix(iris, vec3(1.), cov(length(p - vec2(-.28, .36 * o)) - .20));
        iris = mix(iris, vec3(1.), .85 * cov(length(p - vec2(.30, -.34 * o)) - .10));
        c = mix(ink, iris, in1);
      }
      if (a < .01) discard;
      gl_FragColor = vec4(c, a);
      #include <colorspace_fragment>
    }`;

  function eye(side) {
    const g = new T.PlaneGeometry(0.62, 0.62, 10, 10), pos = g.attributes.position, cx = 0.43 * side, cy = -0.02;
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i) + cx, y = pos.getY(i) + cy; pos.setXYZ(i, x, y, faceZ(x, y) + 0.018); }
    return new T.Mesh(g, new T.ShaderMaterial({
      transparent: true, depthWrite: false, fragmentShader: EYE_FS,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      uniforms: { uOpen: { value: 1 }, uHappy: { value: 0 }, uAngry: { value: 0 }, uLid: { value: 0 }, uPupil: { value: 0.6 }, uLook: { value: new T.Vector2() }, uSide: { value: side } }
    }));
  }

  function line(pts, r, hex) {
    const c = new T.CatmullRomCurve3(pts.map(([x, y]) => new T.Vector3(x, y, faceZ(x, y) + 0.008)));
    return G.paint(new T.TubeGeometry(c, 20, r, 6), hex);
  }
  function mouths() {
    const ink = '#4A2A26', w = 0.02, y = -0.47, stem = () => line([[0, -0.36], [0, y]], w, ink);
    const dot = (x, yy, sx, sy, hex, dz) => G.paint(new T.SphereGeometry(1, 16, 12), hex, G.at(x, yy, faceZ(x, yy) + (dz || 0), 0, 0, 0, sx, sy, 0.05));
    return {
      smile: G.merge([stem(), line([[-0.17, y + 0.02], [-0.09, y - 0.05], [0, y], [0.09, y - 0.05], [0.17, y + 0.02]], w, ink)]),
      bliss: G.merge([stem(), line([[-0.23, y + 0.06], [-0.11, y - 0.06], [0, y], [0.11, y - 0.06], [0.23, y + 0.06]], w * 1.1, ink)]),
      flat: G.merge([stem(), line([[-0.14, y - 0.01], [0, y], [0.14, y - 0.01]], w, ink)]),
      frown: G.merge([stem(), line([[-0.17, y - 0.08], [-0.08, y - 0.01], [0, y], [0.08, y - 0.01], [0.17, y - 0.08]], w * 1.1, ink)]),
      hiss: G.merge([dot(0, -0.53, 0.19, 0.14, '#5A1F22'), dot(0, -0.59, 0.11, 0.06, '#F08E92', 0.02),
        ...[-1, 1].map(s => G.paint(new T.ConeGeometry(0.028, 0.1, 8), '#FFFFFF', G.at(0.1 * s, -0.47, faceZ(0.1 * s, -0.47) + 0.04, Math.PI)))]),
      lick: G.merge([stem(), line([[-0.17, y + 0.02], [-0.09, y - 0.05], [0, y], [0.09, y - 0.05], [0.17, y + 0.02]], w, ink), dot(0.03, -0.56, 0.075, 0.095, '#F5848C', 0.02)])
    };
  }

  function earGeometry(s) {
    const g = new T.ConeGeometry(0.42, 0.86, 28, 6), pos = g.attributes.position;
    const shape = (gg, k) => { const q = gg.attributes.position; for (let i = 0; i < q.count; i++) { const y = q.getY(i), t = (y + 0.43) / 0.86; q.setXYZ(i, q.getX(i) * (1 + 0.35 * Math.sin(t * Math.PI)) * k, y, q.getZ(i) * 0.42 + t * t * 0.06); } gg.computeVertexNormals(); return gg; };
    shape(g, 1); void pos;
    const inner = shape(new T.ConeGeometry(0.3, 0.64, 24, 6), 1);
    return G.merge([G.paint(g, '#7A574A'), G.paint(inner, '#EFA79C', G.at(0, -0.05, 0.1)),
      ...[0, 1, 2].map(i => G.paint(new T.ConeGeometry(0.05, 0.42, 6), '#FFF3E2', G.at((-0.16 + i * 0.09) * -s, -0.2, 0.21, 0.1, 0, (0.35 - i * 0.12) * s, 1, 1, 0.5)))]);
  }

  RG.CatView = class {
    constructor() {
      this.root = new T.Group();
      this.uni = { uTime: { value: 0 }, uCloud: { value: 0 } };
      this.uniHead = { uTime: this.uni.uTime, uCloud: { value: 0 } };
      const add = (o, parent, cast) => { (parent || this.root).add(o); o.receiveShadow = true; o.castShadow = cast !== false; return o; };
      const group = () => { const g = new T.Group(); g.matrixAutoUpdate = false; this.root.add(g); return g; };
      const vm = this.vm = G.vmat();

      // ── 躯干 ──
      this.torso = group();
      add(new T.Mesh(skin(R.TORSO, [0.12, 1.18, 0], [2.5, 1.12, 1.12], 72, (p, n) => V.mul(torsoColor(p, n), 0.78)), vm), this.torso);
      const shape = new RG.Cat().zones, tufts = [].concat(...RG.ZONES.map(id => shape[id].tufts.map((t, i) => ({ id, i, p: t.p }))));
      this.map = [];
      const locks = RG.scatter(3000, 0, 0.05).map((s, i) => [U.hash(i + 0.5), s]).sort((a, b) => a[0] - b[0]).map(x => x[1]).map((s, i) => {
        const ruff = s.p[0] < -1.25 && s.n[1] < 0.8, belly = s.n[1] < -0.42 && !ruff, f = RG.furFlow(s.p, s.n, ruff ? 'ruff' : belly ? 'belly' : 'flank');
        const near = tufts.map(t => ({ t, d: V.dist(t.p, s.p) })).sort((a, b) => a.d - b.d).slice(0, 3), w = near.map(n => 1 / (n.d * n.d + 0.004)), sum = w[0] + w[1] + w[2];
        this.map.push(near.map((n, k) => ({ id: n.t.id, i: n.t.i, w: w[k] / sum })));
        const a = U.hash(i + 21) * 6.283, side = V.cross(s.n, f), k = 0.55 + U.hash(i + 88) * 0.45;
        return { p: s.p, n: s.n, f, m: V.add(V.mul(f, Math.cos(a) * k), side, Math.sin(a) * k), g: 0, col: V.mul(torsoColor(s.p, s.n), 0.92 + U.hash(i + 5) * 0.14),
          len: (ruff ? 0.58 : belly ? 0.44 : 0.5) * (0.85 + U.hash(i) * 0.35), wid: (ruff ? 0.124 : 0.118) * (0.85 + U.hash(i + 9) * 0.4) };
      });
      this.fur = new RG.FurLayer(locks, this.uni, true); this.torso.add(this.fur.mesh, this.fur.prepass());

      // ── 头 ──
      this.head = group();
      add(new T.Mesh(skin(R.HEAD, [0, -0.05, 0.05], [1, 1, 1], 96, headColor), vm), this.head);
      const hl = [];
      for (let i = 0; i < 1500; i++) {
        const y = 1 - (i + 0.5) / 1500 * 2, r = Math.sqrt(1 - y * y), a = i * 2.399963, p = R.surface(R.HEAD, [0, -0.05, 0.05], [Math.cos(a) * r, y, Math.sin(a) * r]);
        const n = R.normalAt(R.HEAD, p), cheek = Math.abs(p[0]) > 0.72 && p[1] < 0.35, back = p[2] < 0.12;
        if (!(back || (cheek && p[2] < 0.62))) continue;
        const f = V.tangent(cheek ? [Math.sign(p[0]) * 0.9, -0.75, -0.35] : [p[0] * 0.5, -0.25, -1], n);
        if (f) hl.push({ p, n, f, col: V.mul(cheek ? K.white : headColor(p), 0.95 + U.hash(i) * 0.05), len: cheek ? 0.36 + U.hash(i + 2) * 0.16 : 0.24, wid: 0.075, g: cheek ? 0.86 : 1 });
      }
      for (let i = 0; i < 5; i++) hl.push({ p: [(i - 2) * 0.05, 0.98, 0.18], n: [0, 1, 0], f: V.norm([(i - 2) * 0.4, 0.2, 0.9]), m: V.norm([(i - 2) * 0.5, 0.3, 0.6]), col: K.white, len: 0.24, wid: 0.05, g: 0.5 }); // 头顶小呆毛
      this.headFur = new RG.FurLayer(hl, this.uniHead, false); this.head.add(this.headFur.mesh);
      this.ears = [-1, 1].map(s => { const e = add(new T.Mesh(earGeometry(s), vm), this.head); e.matrixAutoUpdate = false; return e; });
      this.eyes = [-1, 1].map(s => { const e = eye(s); this.head.add(e); return e; });
      const bits = [G.paint(new T.SphereGeometry(1, 18, 12), '#E98B86', G.at(0, -0.29, faceZ(0, -0.29) + 0.01, 0, 0, 0, 0.095, 0.066, 0.06))];
      for (const s of [-1, 1]) {
        for (let i = 0; i < 3; i++) bits.push(G.paint(new T.TubeGeometry(new T.CatmullRomCurve3([new T.Vector3(0.27 * s, -0.36 - i * 0.05, 0.98), new T.Vector3(0.72 * s, -0.3 - i * 0.11, 1.02), new T.Vector3(1.18 * s, -0.3 - i * 0.19, 0.82)]), 10, 0.009, 4), '#FFFDF8'));
        bits.push(G.paint(new T.SphereGeometry(1, 14, 10), '#F7B7A6', G.at(0.74 * s, -0.33, faceZ(0.74 * s, -0.33) - 0.012, 0, 0.55 * s, 0, 0.13, 0.075, 0.03)));
      }
      add(new T.Mesh(G.merge(bits), vm), this.head, false);
      this.mouths = mouths(); this.mouth = add(new T.Mesh(this.mouths.smile, vm), this.head, false);
      this.hat = add(new T.Mesh(this.hatGeometry(), vm), this.head);

      // ── 尾巴：一串球做芯，外面一圈会炸的毛 ──
      const ball = new T.SphereGeometry(1, 14, 10), N = R.TAIL_N;
      this.tailCore = add(new T.InstancedMesh(ball, new T.MeshLambertMaterial({ color: '#8A6353' }), N)); this.tailCore.frustumCulled = false;
      const tl = []; this.tailSeat = [];
      for (let i = 0; i < 370; i++) {
        const s = Math.min(1, (i + 0.5) / 330), a = i * 2.399963; this.tailSeat.push([s * (N - 1), a]);
        tl.push({ p: [0, 0, 0], n: [0, 1, 0], f: [1, 0, 0], col: mix(lin('#C79F82'), K.dark, sm(0, 0.6, s)), len: 0.46 + U.hash(i) * 0.16, wid: 0.12, g: 0.55 });
      }
      this.tailFur = new RG.FurLayer(tl, this.uni, true); this.root.add(this.tailFur.mesh);

      // ── 四肢 ──
      const legGeo = new T.CylinderGeometry(R.LEG.hip, R.LEG.paw, 1, 16); legGeo.translate(0, 0.5, 0);
      this.legs = add(new T.InstancedMesh(legGeo, new T.MeshLambertMaterial({ color: '#FFF1DC' }), 4));
      const paw = R.PAW.map((e, i) => G.paint(new T.SphereGeometry(1, i ? 12 : 20, i ? 10 : 14), '#FFFAF0', G.at(...e.c, 0, 0, 0, ...e.r)));
      this.paws = add(new T.InstancedMesh(G.merge(paw), vm, 4));
      this.legs.frustumCulled = this.paws.frustumCulled = false;
      this.tmp = new T.Matrix4();
    }

    hatGeometry() {
      const list = [G.paint(new T.TorusGeometry(0.5, 0.13, 12, 32), '#FFF3DF', G.at(0, 0, 0, Math.PI / 2)), G.paint(new T.SphereGeometry(0.2, 16, 12), '#FFF9EE', G.at(0.06, 0.66, 0))];
      for (let i = 0; i < 6; i++) { const a = i / 6 * 1.45, r = 0.5 * Math.cos(a); list.push(G.paint(new T.TorusGeometry(Math.max(0.05, r), 0.105, 10, 28), i % 2 ? '#F3DDBE' : '#E98A74', G.at(0.02 * i, 0.08 + 0.5 * Math.sin(a), 0, Math.PI / 2))); }
      return G.merge(list);
    }

    // 毛簇状态 -> 每撮毛（取最近三簇加权，边界柔和）
    syncFur(zones) {
      const a = this.fur.state.array, map = this.map; let dirty = false;
      for (let i = 0; i < map.length; i++) {
        let g = 0, b = 0, p = 0, s = 0;
        for (const k of map[i]) { const t = zones[k.id].tufts[k.i]; g += t.g * k.w; b += t.br * k.w; p += t.press * k.w; s += t.shine * k.w; }
        const o = i * 4;
        if (Math.abs(a[o] - g) + Math.abs(a[o + 1] - b) + Math.abs(a[o + 2] - p) + Math.abs(a[o + 3] - s) > 1e-3) { a[o] = g; a[o + 1] = b; a[o + 2] = p; a[o + 3] = s; dirty = true; }
      }
      if (dirty) this.fur.state.needsUpdate = true;
    }

    // look: { face, hat, cloud, puff, time }
    apply(pose, look) {
      this.uni.uTime.value = look.time; this.uni.uCloud.value = U.clamp(look.cloud, 0, 1.3); this.uniHead.uCloud.value = U.clamp(look.cloud, 0, 1) * 0.5;
      this.torso.matrix.fromArray(pose.torso); this.head.matrix.fromArray(pose.head);
      this.torso.matrixWorldNeedsUpdate = this.head.matrixWorldNeedsUpdate = true;

      this.ears.forEach((m, i) => { m.matrix.fromArray(pose.ears[i].m); m.matrixWorldNeedsUpdate = true; });
      const f = look.face;
      for (const m of this.eyes) {
        const u = m.material.uniforms;
        u.uOpen.value = U.clamp(f.open, 0.05, 1.1); u.uHappy.value = f.happy; u.uAngry.value = f.angry; u.uLid.value = f.lid; u.uPupil.value = f.pupil; u.uLook.value.set(f.lx, -f.ly);
      }
      this.mouth.geometry = this.mouths[f.mouth] || this.mouths.smile;
      this.hat.visible = look.hat > 0.01;
      const h = Math.max(0.01, look.hat); this.hat.position.set(0.05, 0.97 + 0.3 * (1 - Math.min(1, h)), 0.02); this.hat.scale.setScalar(h); this.hat.rotation.z = -0.1;

      const tl = pose.tail, P = this.tailFur.pos.array, N = this.tailFur.nrm.array, F = this.tailFur.flow.array;
      tl.forEach((s, i) => this.tailCore.setMatrixAt(i, this.tmp.fromArray(M.mul(M.move(...s.p), M.scale(s.r, s.r, s.r)))));
      const axes = tl.map((s, i) => V.norm(V.sub(tl[Math.min(i + 1, tl.length - 1)].p, tl[Math.max(0, i - 1)].p)));
      this.tailSeat.forEach(([k, a], i) => {
        const j = Math.min(k | 0, tl.length - 2), t = k - j, ax = V.norm(V.lerp(axes[j], axes[j + 1], t)), c = V.lerp(tl[j].p, tl[j + 1].p, t), r = U.lerp(tl[j].r, tl[j + 1].r, t);
        const u = V.norm(V.cross(ax, [0.02, 0.1, 1])), w = V.cross(ax, u), tip = U.clamp01((i - 326) / 44), e = Math.cos(tip * 1.5);
        const n = V.norm(V.add(V.mul(V.add(V.mul(u, Math.cos(a)), w, Math.sin(a)), e), ax, tip * 1.1)); // 最后一圈收成蓬松的尾尖
        P.set(V.add(c, n, r * 0.8), i * 3); N.set(n, i * 3); F.set(ax, i * 3);
        this.tailFur.state.array[i * 4 + 1] = Math.max(0.2, look.puff);
      });
      this.tailFur.pos.needsUpdate = this.tailFur.nrm.needsUpdate = this.tailFur.flow.needsUpdate = this.tailFur.state.needsUpdate = true;
      this.tailCore.instanceMatrix.needsUpdate = true;

      pose.legs.forEach((l, i) => {
        this.legs.setMatrixAt(i, this.tmp.fromArray(M.mul(l.leg, M.scale(1, l.L, 1)))); this.paws.setMatrixAt(i, this.tmp.fromArray(l.foot));
      });
      this.legs.instanceMatrix.needsUpdate = this.paws.instanceMatrix.needsUpdate = true;
    }

    dispose() {
      for (const m of Object.values(this.mouths)) m.dispose();
      this.fur.dispose(); this.headFur.dispose(); this.tailFur.dispose();
    }
  };
})(globalThis.RG = globalThis.RG || {});
