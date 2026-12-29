/* 场景与道具：房间、篮子、梳子、左手、猫条、毛团与粒子。
 * 游戏层的位置用“设计像素 + 视深”描述，这里统一换算成世界坐标。 */
(function (RG) {
  'use strict';
  const T = THREE, U = RG.U, V = RG.V, M = RG.M, R = RG.Rig, C = RG.CFG, G = RG.Geo, cam = R.cam;
  const px = (n, depth) => n * depth / cam.dist / C.cam.ppu; // 设计像素 -> 该视深处的世界长度
  const FACE = M.mul(M.move(0, 0, 0), M.rx(-C.cam.pitch * Math.PI / 180)); // 正对镜头的朝向

  RG.Room = function () {
    const list = [], P = (g, c, ...a) => list.push(G.paint(g, c, G.at(...a)));
    P(new T.PlaneGeometry(70, 40), '#E9BE8C', 0, -0.02, 0, -Math.PI / 2);
    for (let i = 0; i < 26; i++) P(new T.PlaneGeometry(70, 0.035), '#D7A56F', 0, -0.012, 7 - i * 1.0, -Math.PI / 2);
    [[4.7, '#FFF1DB'], [4.45, '#E98F78'], [4.1, '#FFF1DB'], [3.9, '#8FC1B8'], [2.95, '#A9D2CA'], [2.75, '#8FC1B8']].forEach(([r, c], i) => P(new T.CircleGeometry(r, 72), c, 0.15, 0.002 + i * 0.006, 0.1, -Math.PI / 2));
    P(new T.PlaneGeometry(70, 14), '#F8DDBE', 0, 7, -8.5); P(new T.BoxGeometry(70, 0.7, 0.2), '#FFF4E2', 0, 0.35, -8.4);
    // 角落小物：毛线球、猫抓柱、软垫
    P(new T.CylinderGeometry(1.35, 1.45, 0.3, 36), '#C98F68', -7.4, 0.15, -4.6); P(new T.CylinderGeometry(0.36, 0.36, 3.6, 24), '#E8CFA8', -7.4, 2, -4.6);
    for (let i = 0; i < 9; i++) P(new T.TorusGeometry(0.37, 0.045, 6, 24), '#D9B88A', -7.4, 0.55 + i * 0.36, -4.6, Math.PI / 2);
    P(new T.CylinderGeometry(1.1, 1.1, 0.25, 36), '#8DB9AE', -7.4, 3.9, -4.6);
    P(new T.SphereGeometry(0.55, 24, 18), '#E98A74', 6.9, 0.55, -4.4); for (let i = 0; i < 5; i++) P(new T.TorusGeometry(0.552, 0.03, 6, 36), '#F6B7A4', 6.9, 0.55, -4.4, 0.4 + i * 0.5, i * 0.6);
    P(new T.SphereGeometry(1, 28, 18), '#F2C46D', 8.6, 0.42, -5.6, 0, 0.3, 0, 1.5, 0.45, 1.2);
    // 从上层往下画，并排在猫之后：被挡住的地面像素直接被深度测试丢弃，不重复着色
    const m = new T.Mesh(G.merge(list.reverse()), G.vmat()); m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = 5;
    return m;
  };

  // 篮子落在地面上，屏幕位置由 C.basket 决定
  const bpos = R.unproject(C.basket.x, C.basket.y + 18, RG.BASKET_DEPTH);

  function basketGeometry() {
    const list = [G.paint(new T.CylinderGeometry(0.78, 0.6, 0.78, 32, 1, true), '#C98F5E', G.at(0, 0.39, 0)), G.paint(new T.CylinderGeometry(0.72, 0.56, 0.74, 32, 1, true), '#9C6840', G.at(0, 0.39, 0)),
      G.paint(new T.CircleGeometry(0.58, 32), '#9C6840', G.at(0, 0.03, 0, -Math.PI / 2))];
    for (let i = 0; i < 4; i++) list.push(G.paint(new T.TorusGeometry(0.625 + i * 0.044, 0.04, 6, 36), i % 2 ? '#DDA873' : '#B97D4C', G.at(0, 0.12 + i * 0.19, 0, Math.PI / 2)));
    list.push(G.paint(new T.TorusGeometry(0.78, 0.075, 10, 40), '#E3B27F', G.at(0, 0.78, 0, Math.PI / 2)));
    for (let i = 0; i < 18; i++) { const a = i / 18 * U.TAU; list.push(G.paint(new T.CylinderGeometry(0.03, 0.03, 0.76, 6), '#DDA873', G.at(Math.cos(a) * 0.7, 0.4, Math.sin(a) * 0.7, Math.sin(a) * 0.22, 0, -Math.cos(a) * 0.22))); }
    return G.merge(list);
  }

  // 毛团：带尖的蓬松球
  function fluffGeometry() {
    const N = 120, list = [G.paint(new T.SphereGeometry(0.84, 18, 14), '#FFF1DB')];
    for (let i = 0; i < N; i++) {
      const y = 1 - (i + 0.5) / N * 2, r = Math.sqrt(1 - y * y), a = i * 2.399963, d = [Math.cos(a) * r, y, Math.sin(a) * r], tilt = V.norm(V.add(d, [U.hash(i) - 0.5, U.hash(i + 9) - 0.5, U.hash(i + 4) - 0.5], 1.7));
      const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(...tilt));
      const g = G.paint(new T.ConeGeometry(0.21, 0.44, 5), i % 4 ? '#FFF6E6' : '#F5E2C6', new T.Matrix4().compose(new T.Vector3(...V.mul(d, 0.86)), q, new T.Vector3(1, 1, 0.6)));
      for (let k = 0; k < g.attributes.normal.count; k++) g.attributes.normal.setXYZ(k, ...d); // 法线统一朝外：受光柔和，像绒毛而不是尖刺
      list.push(g);
    }
    return G.merge(list);
  }

  // 梳子：齿尖在原点，+Y 离开表面，手柄朝 +X
  function combGeometry() {
    const list = [];
    for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) list.push(G.paint(new T.CylinderGeometry(0.012, 0.008, 0.2, 5), '#F7F2EA', G.at((i - 3) * 0.085, 0.1, (j - 1.5) * 0.1)));
    list.push(G.paint(new T.CapsuleGeometry(0.2, 0.36, 8, 20), '#FFE2B8', G.at(0, 0.215, 0, 0, 0, Math.PI / 2, 0.3, 1.05, 1)), G.paint(new T.CapsuleGeometry(0.235, 0.4, 8, 20), '#E8705A', G.at(0, 0.27, 0, 0, 0, Math.PI / 2, 0.32, 1.02, 1)));
    list.push(G.paint(new T.CapsuleGeometry(0.085, 0.75, 8, 16), '#E8705A', G.at(0.88, 0.36, 0, 0, 0, Math.PI / 2 + 0.16)), G.paint(new T.SphereGeometry(0.125, 16, 12), '#F6C65B', G.at(1.3, 0.43, 0)));
    return G.merge(list);
  }

  const COUNT = { hair: 200, puff: 420, star: 160, heart: 40, ring: 16 };
  function shapes() {
    const flat = (pts) => { const g = new T.BufferGeometry(), v = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; v.push(0, 0, 0, a[0], a[1], 0, b[0], b[1], 0); } g.setAttribute('position', new T.BufferAttribute(new Float32Array(v), 3)); g.computeVertexNormals(); return g; };
    const star = [], heart = [];
    for (let i = 0; i < 8; i++) { const r = i % 2 ? 0.36 : 1, a = i * Math.PI / 4; star.push([Math.cos(a) * r, Math.sin(a) * r]); }
    for (let i = 0; i < 28; i++) { const a = i / 28 * U.TAU, s = Math.sin(a); heart.push([s * s * s * 1.15, (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 14]); }
    const arc = new T.TorusGeometry(1, 0.13, 5, 10, 2.2); arc.rotateZ(0.47); arc.translate(0, -0.6, 0);
    return { hair: arc, puff: new T.SphereGeometry(1, 10, 8), star: flat(star), heart: flat(heart), ring: new T.TorusGeometry(1, 0.07, 6, 40) };
  }

  RG.PropsView = class {
    constructor() {
      this.root = new T.Group(); this.m4 = new T.Matrix4(); this.col = new T.Color();
      const vm = this.vm = G.vmat(), add = (o, cast) => { this.root.add(o); o.castShadow = !!cast; o.receiveShadow = true; return o; };
      const still = o => { o.matrixAutoUpdate = false; return o; };
      this.basket = still(add(new T.Mesh(basketGeometry(), vm), true)); this.basket.matrix.fromArray(M.mul(M.move(...bpos), M.scale(1.15, 1.15, 1.15)));
      this.fluff = add(new T.InstancedMesh(fluffGeometry(), vm, 24), true); this.fluff.frustumCulled = false;
      this.comb = still(add(new T.Mesh(combGeometry(), vm), true));
      // 左手：手套掌 + 四根会挠的手指；掌心朝猫、指尖 +Y
      const palm = [G.paint(new T.SphereGeometry(1, 22, 16), '#FFD9B8', G.at(0, 0, 0, 0, 0, 0, 0.36, 0.34, 0.2)), G.paint(new T.CapsuleGeometry(0.095, 0.24, 8, 14), '#FFD9B8', G.at(0.37, 0.08, 0.03, 0, 0, -0.95)),
        G.paint(new T.CylinderGeometry(0.27, 0.33, 0.4, 24), '#4F948C', G.at(0, -0.46, 0, 0, 0, 0, 1, 1, 0.75)), G.paint(new T.TorusGeometry(0.29, 0.07, 10, 28), '#FFF3DF', G.at(0, -0.28, 0, Math.PI / 2, 0, 0, 1, 0.75, 1))];
      this.palm = still(add(new T.Mesh(G.merge(palm), vm), true));
      const finger = new T.CapsuleGeometry(0.085, 0.28, 8, 14); finger.translate(0, 0.14, 0);
      this.fingers = add(new T.InstancedMesh(finger, new T.MeshLambertMaterial({ color: '#FFD9B8' }), 4), true); this.fingers.frustumCulled = false;
      this.treat = still(add(new T.Mesh(G.merge([G.paint(new T.CapsuleGeometry(0.1, 1.0, 8, 16), '#E2607C', G.at(0, 0.62, 0.14)), G.paint(new T.CylinderGeometry(0.105, 0.105, 0.3, 16), '#FFE9A8', G.at(0, 0.66, 0.14)), G.paint(new T.SphereGeometry(0.1, 14, 10), '#F3A36B', G.at(0, 1.26, 0.14, 0, 0, 0, 0.9, 1.5, 0.9))]), vm), true));

      const sh = shapes(); this.parts = {};
      for (const k of Object.keys(COUNT)) {
        const mat = new T.MeshBasicMaterial({ side: T.DoubleSide }), m = new T.InstancedMesh(sh[k], mat, COUNT[k]);
        for (let i = 0; i < COUNT[k]; i++) m.setColorAt(i, this.col); // 先建好颜色缓冲，避免首次出现时重编译
        m.frustumCulled = false; m.count = 0; this.root.add(m); this.parts[k] = m;
      }
      // 飘字：全游戏只有三个词，各一张固定纹理
      this.texts = {};
      for (const [str, color] of [['唔…', '#8A5A44'], ['嘶——！', '#D8432F'], ['啪！', '#D8432F']]) {
        const c = document.createElement('canvas'); c.width = 512; c.height = 160; const x = c.getContext('2d');
        x.font = '900 104px "PingFang SC","Microsoft YaHei","Hiragino Sans GB",system-ui,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
        x.lineWidth = 26; x.strokeStyle = '#FFFBF2'; x.strokeText(str, 256, 84); x.fillStyle = color; x.fillText(str, 256, 84);
        const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace;
        const s = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true })); s.renderOrder = 10; s.visible = false; this.root.add(s); this.texts[str] = s;
      }
      this.smooth = { n: V.mul(cam.fwd, -1), depth: cam.dist };
    }

    update(game, dt) {
      const b = game.basket, c = game.comb, fx = game.fx, play = game.state === 'play', items = [];
      if (!b.hidden) { const r = Math.max(0.1, b.r.x / C.cam.ppu * 0.95); items.push([V.add(bpos, [0, 0.28 + r * 0.8, 0]), r, 0]); }
      for (const o of fx.balls) items.push([R.unproject(o.x, o.y, o.z), px(14 + o.size * 24, o.z), o.rot]);

      // ── 梳子：按下时齿尖精确落在指针下的毛面；悬空时视深平滑过渡，不跳 ──
      const show = play || !!c.gone || (game.state === 'lose' && game.stateT < 1);
      this.comb.visible = show;
      if (show) {
        const hit = c.hit && c.hit.n && c.hit.cos > 0.12 ? c.hit : null, S = this.smooth, k = 1 - Math.exp(-(c.down && hit ? 40 : 14) * dt), want = c.hit ? c.hit.t : cam.dist - 0.2;
        S.depth = c.down && hit ? hit.t : U.lerp(S.depth, want, k);
        S.n = V.norm(V.lerp(S.n, hit ? V.norm(V.add(hit.n, cam.fwd, -0.35)) : V.mul(cam.fwd, -1), k));
        const tip = R.unproject(c.x + Math.sin(game.cat.time * 95) * 4 * c.jit, c.y, S.depth), y = S.n;
        const x = V.tangent(V.add(V.mul(cam.right, Math.cos(c.tilt + 0.5)), cam.up, -Math.sin(c.tilt + 0.5)), y), z = V.cross(x, y), h = c.down && c.onFur ? 0.0 : Math.max(0.02, 0.16 + c.lift.x * 0.12);
        const p = V.add(tip, y, h), q = 0.88;
        this.comb.matrix.fromArray([...V.mul(x, q), 0, ...V.mul(y, q), 0, ...V.mul(z, q), 0, ...p, 1]); this.comb.matrixWorldNeedsUpdate = true;
        if (c.load > 0.04) items.push([V.add(V.add(p, y, 0.12), x, -0.34), 0.1 + c.load * 0.2, 1]);
      }
      items.slice(0, 24).forEach(([p, r, rot], i) => this.fluff.setMatrixAt(i, this.m4.fromArray(M.chain(M.move(...p), M.rz(-rot), M.rx(rot * 0.6), M.scale(r, r, r)))));
      this.fluff.count = Math.min(24, items.length); this.fluff.instanceMatrix.needsUpdate = true;

      // ── 左手：永远在屏幕平面里移动，深度跟着猫头 ──
      const h = game.hand, on = play && game.mode === 'full', treat = h.mode === 'treat';
      this.palm.visible = this.fingers.visible = on; this.treat.visible = on && treat;
      if (on) {
        const [hx, hy, hz] = game.cat.hs, x = h.x.x, y = h.y.x, depth = hz - 0.75, scr = !treat && h.dir && game.cat.scratched;
        const a = Math.atan2(-(hy + (treat ? 42 : 10) - y), hx - x) - Math.PI / 2, pop = 1 + 0.25 * Math.sin(Math.min(1, h.swap) * Math.PI), t = game.cat.time;
        const jig = !treat && h.dir ? Math.sin(t * (scr ? 34 : 20)) * 0.12 : 0;
        const base = M.chain(M.move(...R.unproject(x, y, depth)), FACE, M.rz(treat ? a * 0.92 : a + jig), M.scale(pop, pop, pop));
        this.palm.matrix.fromArray(base); this.treat.matrix.fromArray(base); this.palm.matrixWorldNeedsUpdate = this.treat.matrixWorldNeedsUpdate = true;
        for (let i = 0; i < 4; i++) {
          const curl = treat ? 1.9 : 0.25 + (h.dir ? 0.45 + 0.45 * Math.sin(t * 26 + i * 1.1) : 0.12 * Math.sin(t * 2 + i));
          this.fingers.setMatrixAt(i, this.m4.fromArray(M.chain(base, M.move((i - 1.5) * 0.165, 0.24 - Math.abs(i - 1.4) * 0.035, 0.04), M.rz((1.5 - i) * 0.1), M.rx(curl)))); 
        }
        this.fingers.instanceMatrix.needsUpdate = true;
      }

      // ── 粒子 ──
      const n = { hair: 0, puff: 0, star: 0, heart: 0, ring: 0 };
      for (const p of fx.parts) {
        const m = this.parts[p.kind], i = n[p.kind]; if (i >= COUNT[p.kind]) continue; n[p.kind]++;
        const k = p.t / p.life; let s = px(p.s, p.z);
        if (p.kind === 'ring') s *= 0.35 + 0.85 * (1 - (1 - k) ** 3); else if (k > 0.6) s *= (1 - k) / 0.4;
        m.setMatrixAt(i, this.m4.fromArray(M.chain(M.move(...R.unproject(p.x, p.y, p.z)), FACE, M.rz(-p.rot), M.scale(s, s, p.kind === 'ring' ? s * (1 - k) : s)))); m.setColorAt(i, this.col.set(p.c || '#FFFDF6'));
      }
      for (const k in n) { const m = this.parts[k]; m.count = n[k]; if (n[k]) m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true; }
      for (const s of Object.values(this.texts)) s.visible = false;
      for (const p of fx.texts) {
        const s = this.texts[p.str]; if (!s) continue;
        const k = p.t / p.life, z = (k < 0.15 ? 0.5 + k / 0.15 * 0.65 : 1.15 - Math.min(0.15, (k - 0.15) * 0.6)) * p.size / 104, d = 7;
        s.visible = true; s.position.set(...R.unproject(p.x, p.y - k * 24, d)); s.scale.set(px(512 * z, d), px(160 * z, d), 1); s.material.rotation = -p.rot; s.material.opacity = k < 0.7 ? 1 : (1 - k) / 0.3;
      }
    }
  };
})(globalThis.RG = globalThis.RG || {});
