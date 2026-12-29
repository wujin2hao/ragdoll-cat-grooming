/* 猫的解析几何 + 相机：逻辑拾取与 3D 渲染共用的唯一几何真相。纯数学，无 DOM、无 THREE。
 *
 * 世界：Y 向上，相机在 +Z 一侧俯视，+X 是屏幕右。1 单位 ≈ 猫中心深度处 C.cam.ppu 个设计像素。
 * 躯干静止空间：头 -X、尾 +X，两侧腹 ±Z。
 * 偏航 yaw = 90° + 55° * turn：
 *   turn=-1 → 35°，头在屏幕左、露出 +Z 侧腹（“右侧身”，以屏幕为准）
 *   turn= 0 → 90°，正脸朝镜头（转身必经）
 *   turn=+1 → 145°，头在屏幕右、露出 -Z 侧腹（“左侧身”）
 * 矩阵一律是列主序 16 元数组，可直接喂给 THREE.Matrix4.fromArray。
 */
(function (RG) {
  'use strict';
  const U = RG.U, C = RG.CFG, RAD = Math.PI / 180;

  // ── 向量 / 矩阵 ─────────────────────────────────
  const V = RG.V = {
    add: (a, b, k) => { k = k === undefined ? 1 : k; return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; },
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: a => Math.hypot(a[0], a[1], a[2]),
    norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
    dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
    // 去掉法线分量后归一化；退化时返回 null
    tangent: (a, n) => { const t = V.add(a, n, -V.dot(a, n)), l = V.len(t); return l > 1e-5 ? V.mul(t, 1 / l) : null; }
  };
  const M = RG.M = {
    mul(a, b) {
      const o = new Array(16);
      for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
        o[c * 4 + r] = a[r] * b[c * 4] + a[r + 4] * b[c * 4 + 1] + a[r + 8] * b[c * 4 + 2] + a[r + 12] * b[c * 4 + 3];
      return o;
    },
    chain: (...m) => m.reduce(M.mul),
    move: (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1],
    scale: (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1],
    rx: a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; },
    ry: a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; },
    rz: a => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; },
    point: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]],
    dir: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]],
    inv(m) { // 仿射逆
      const a = [m[0], m[1], m[2]], b = [m[4], m[5], m[6]], c = [m[8], m[9], m[10]], t = [m[12], m[13], m[14]];
      const bc = V.cross(b, c), k = 1 / V.dot(a, bc), r0 = V.mul(bc, k), r1 = V.mul(V.cross(c, a), k), r2 = V.mul(V.cross(a, b), k);
      return [r0[0], r1[0], r2[0], 0, r0[1], r1[1], r2[1], 0, r0[2], r1[2], r2[2], 0, -V.dot(r0, t), -V.dot(r1, t), -V.dot(r2, t), 1];
    },
    // 法线：逆转置
    normal: (inv, n) => V.norm([inv[0] * n[0] + inv[1] * n[1] + inv[2] * n[2], inv[4] * n[0] + inv[5] * n[1] + inv[6] * n[2], inv[8] * n[0] + inv[9] * n[1] + inv[10] * n[2]])
  };

  // ── 固定相机 ────────────────────────────────────
  const cc = C.cam, p0 = cc.pitch * RAD, HALF = C.stage.h / 2, TAN = Math.tan(cc.fov / 2 * RAD);
  const DIST = HALF / cc.ppu / TAN;
  const cam = {
    fov: cc.fov, dist: DIST, target: cc.target,
    right: [1, 0, 0], up: [0, Math.cos(p0), -Math.sin(p0)], fwd: [0, -Math.sin(p0), -Math.cos(p0)]
  };
  cam.pos = V.add(cam.target, cam.fwd, -DIST);
  const FOCAL = HALF / TAN; // 设计像素焦距

  // 设计坐标 -> 射线。dir 不归一化：t 恰好等于视深
  function ray(x, y) {
    const a = (x - C.stage.w / 2) / FOCAL, b = -(y - HALF) / FOCAL, u = cam.up, f = cam.fwd;
    return { o: cam.pos, d: [a + f[0], b * u[1] + f[1], b * u[2] + f[2]] };
  }
  function project(p) {
    const v = V.sub(p, cam.pos), z = V.dot(v, cam.fwd);
    return [C.stage.w / 2 + v[0] / z * FOCAL, HALF - V.dot(v, cam.up) / z * FOCAL, z];
  }
  const unproject = (x, y, depth) => { const r = ray(x, y); return V.add(r.o, r.d, depth); };

  // ── 形体：椭球平滑并集 ──────────────────────────
  const E = (x, y, z, a, b, c) => ({ c: [x, y, z], r: [a, b, c] });
  const TORSO = { k: 0.55, e: [E(-1.22, 1.2, 0, 1.02, 1.1, 0.95), E(0.05, 1.16, 0, 1.5, 1.04, 1.04), E(1.4, 1.16, 0, 1.16, 1.18, 1.24)], bound: E(0.12, 1.2, 0, 2.95, 1.42, 1.42) };
  const HEAD = { k: 0.22, e: [E(0, 0.04, 0, 1.16, 0.96, 0.94), E(-0.56, -0.3, 0.2, 0.56, 0.48, 0.58), E(0.56, -0.3, 0.2, 0.56, 0.48, 0.58), E(0, -0.32, 0.74, 0.4, 0.29, 0.33)], bound: E(0, -0.05, 0.1, 1.4, 1.15, 1.2) };

  function sdEll(e, x, y, z) {
    x -= e.c[0]; y -= e.c[1]; z -= e.c[2];
    const r = e.r, ax = x / r[0], ay = y / r[1], az = z / r[2], k0 = Math.sqrt(ax * ax + ay * ay + az * az);
    if (k0 < 1e-4) return -Math.min(r[0], r[1], r[2]);
    const bx = ax / r[0], by = ay / r[1], bz = az / r[2];
    return k0 * (k0 - 1) / Math.sqrt(bx * bx + by * by + bz * bz);
  }
  function sdf(S, x, y, z) {
    let d = sdEll(S.e[0], x, y, z);
    for (let i = 1; i < S.e.length; i++) {
      const b = sdEll(S.e[i], x, y, z), h = U.clamp01(0.5 + 0.5 * (b - d) / S.k);
      d = b + (d - b) * h - S.k * h * (1 - h);
    }
    return d;
  }
  function normalAt(S, p) {
    const h = 1e-3, [x, y, z] = p;
    return V.norm([sdf(S, x + h, y, z) - sdf(S, x - h, y, z), sdf(S, x, y + h, z) - sdf(S, x, y - h, z), sdf(S, x, y, z + h) - sdf(S, x, y, z - h)]);
  }
  // 从中心沿 dir 向外找表面：网格与毛根都用它，保证和拾取是同一张皮
  function surface(S, from, dir) {
    let a = 0, b = 5;
    for (let i = 0; i < 34; i++) { const m = (a + b) / 2; if (sdf(S, from[0] + dir[0] * m, from[1] + dir[1] * m, from[2] + dir[2] * m) < 0) a = m; else b = m; }
    return V.add(from, dir, (a + b) / 2);
  }

  // 射线与椭球的最近正交点区间 [t0, t1]，未命中返回 null
  function hitEll(e, o, d) {
    const x = (o[0] - e.c[0]) / e.r[0], y = (o[1] - e.c[1]) / e.r[1], z = (o[2] - e.c[2]) / e.r[2];
    const u = d[0] / e.r[0], v = d[1] / e.r[1], w = d[2] / e.r[2];
    const a = u * u + v * v + w * w, b = x * u + y * v + z * w, q = b * b - a * (x * x + y * y + z * z - 1);
    if (q < 0) return null;
    const s = Math.sqrt(q);
    return (-b + s) / a > 0 ? [(-b - s) / a, (-b + s) / a] : null;
  }
  // 射线与锥台（底面在原点、轴 +Y、长 L、半径 a -> b）的最近交点
  function hitCone(o, d, a, b, L) {
    const k = (b - a) / L, q = a + k * o[1], A = d[0] * d[0] + d[2] * d[2] - k * k * d[1] * d[1], B = o[0] * d[0] + o[2] * d[2] - k * d[1] * q, D = B * B - A * (o[0] * o[0] + o[2] * o[2] - q * q);
    let best = null; const take = t => { if (t > 0 && (best === null || t < best)) best = t; };
    if (D >= 0 && Math.abs(A) > 1e-9) for (const s of [-1, 1]) { const t = (-B + s * Math.sqrt(D)) / A, y = o[1] + d[1] * t; if (y >= 0 && y <= L) take(t); }
    if (Math.abs(d[1]) > 1e-9) for (const [y, r] of [[0, a], [L, b]]) { const t = (y - o[1]) / d[1]; if (Math.hypot(o[0] + d[0] * t, o[2] + d[2] * t) <= r) take(t); }
    return best;
  }
  // SDF 步进：先包围体粗筛，再限次迭代
  function trace(S, m, inv, o, d) {
    const lo = M.point(inv, o), ld = M.dir(inv, d), span = hitEll(S.bound, lo, ld);
    if (!span) return null;
    const L = V.len(ld);
    let t = Math.max(0, span[0]);
    for (let i = 0; i < 48 && t < span[1]; i++) {
      const s = sdf(S, lo[0] + ld[0] * t, lo[1] + ld[1] * t, lo[2] + ld[2] * t);
      if (s < 0.002) {
        const p = V.add(lo, ld, t), n = normalAt(S, p);
        return { t, local: p, ln: n, n: M.normal(inv, n) };
      }
      t += s * 0.85 / L;
    }
    return null;
  }

  // ── 姿态：猫状态快照 -> 各部件世界矩阵。纯函数 ───────
  const REST = { x: C.cat.x, turn: -1, up: 0, crouch: 0, bellyT: 0, stand: 0, walk: 0, cloud: 0, swipe: 0, sq: { x: 0 }, puff: 0,
    ox: { x: 0 }, oy: { x: 0 }, yaw: { x: -0.44 }, pitch: { x: 0 }, roll: { x: 0 }, tailPhase: 0, tailAmp: 0.035, time: 0, ears: 0, earTwitch: 0 };
  const TAIL_N = 11;

  function solvePose(cat) {
    const wx = (cat.x - C.cat.x) / cc.ppu, belly = cat.bellyT, up = cat.up, walkK = cat.stand, ball = U.clamp(cat.cloud, 0, 1.25);
    const off = U.lerp(55, 74, walkK) * (1 - 0.34 * up) * (1 - 0.42 * ball); // 偏离正脸的角度：抬头时略转向镜头，露出胸口
    const psi = (90 + off * cat.turn) * RAD;
    const lift = 0.92 * walkK + Math.abs(Math.sin(cat.walk)) * 0.06 * walkK;
    const sq = U.clamp(cat.sq.x, -0.4, 0.4) * 0.38, breathe = Math.sin(cat.time * 1.9) * 0.006;
    // 胜利蓬球：身长收短、加高加宽，整只团成一个球
    const sy = (1 + sq + breathe) * (1 - 0.2 * cat.crouch) * (1 + 0.24 * ball), sxz = (1 - sq * 0.45) * (1 + 0.05 * cat.crouch);
    const base = M.chain(M.move(wx, lift, 0), M.ry(psi),
      M.move(1.5, 0.5, 0), M.rz(-17 * RAD * up), M.move(-1.5, -0.5, 0), M.scale(sxz * (1 - 0.36 * ball), sy, sxz * (1 + 0.36 * ball)));
    // 翻肚皮：绕身体长轴滚，朝镜头那一侧先抬起
    const torso = M.chain(base, M.move(0, 1.15, 0), M.rx(cat.turn * 128 * RAD * belly), M.move(0, -1.15, 0));

    // 头：颈部挂点跟身体走，再叠加屏幕平面内的弹性偏移与独立朝向
    let at = V.lerp([-1.95, 2.36, 0], [-1.5, 2.62, 0], up);
    at = V.lerp(at, [-2.25, 2.12, 0], cat.crouch);
    at = V.lerp(at, [-2.85, 1.02, 0], belly);
    at = V.lerp(at, [-2.25, 2.55, 0], walkK);
    at = V.lerp(at, [-2.55, 1.72, 0], ball);
    let hp = M.point(base, at);
    hp = V.add(V.add(hp, cam.right, cat.ox.x / cc.ppu), cam.up, -cat.oy.x / cc.ppu);
    hp[1] = Math.max(hp[1], 0.92);
    const hs = 1 + 0.04 * ball;
    const head = M.chain(M.move(hp[0], hp[1], hp[2]), M.ry(cat.yaw.x), M.rx(cat.pitch.x - 0.16), M.rz(-cat.roll.x), M.scale(hs, hs, hs));

    // 尾巴：世界空间里的一串球，不随躯干翻滚
    const out = M.dir(M.ry(psi), [1, 0, 0]), side = M.dir(M.ry(psi), [0, 0, 1]), tail = [];
    let p = M.point(base, [2.3, 0.95, 0]);
    for (let i = 0; i < TAIL_N; i++) {
      const s = i / (TAIL_N - 1), rise = U.lerp(-0.1 + s * 2.35, -0.25 + s * 0.5, belly);
      const wag = Math.sin(cat.tailPhase - s * 2.2) * cat.tailAmp * 9 * s;
      const r = (0.17 + 0.17 * Math.sin(Math.min(1, s * 1.25) * Math.PI * 0.62)) * (1 + cat.puff * 0.75 + cat.cloud * 0.25);
      p[1] = Math.max(p[1], r * 0.8);
      tail.push({ p: p.slice(), r: i === TAIL_N - 1 ? r * 0.55 : r });
      const dir = V.norm(V.add(V.add(V.mul(out, Math.cos(rise)), [0, 1, 0], Math.sin(rise)), side, wag));
      p = V.add(p, dir, 0.27);
    }

    // 四肢：hip -> paw。趴着时缩在身下，翻肚皮时举在空中，站立时落地行走
    const legs = [];
    for (let i = 0; i < 4; i++) {
      const front = i < 2, s = i % 2 ? -1 : 1, ph = cat.walk + (front === (s > 0) ? 0 : Math.PI);
      const loaf = V.lerp(front ? [-2.18, 0.24, 0.44 * s] : [1.25, 0.2, 1.02 * s], front ? [-2.2, 0.16, 0.34 * s] : [0.9, 0.2, 0.5 * s], Math.min(1, ball));
      const air = front ? [-2.02, -0.32, 0.6 * s] : [2.3, -0.36, 0.66 * s];
      const hipL = V.lerp(front ? [-1.25, 0.8, 0.5 * s] : [1.4, 0.8, 0.62 * s], front ? [-1.75, 0.8, 0.5 * s] : [1.95, 0.8, 0.6 * s], belly);
      let paw = V.lerp(M.point(base, loaf), M.point(torso, air), belly);
      if (walkK > 0.001) {
        const w = M.point(base, [hipL[0] + Math.sin(ph) * -0.42, 0, hipL[2]]);
        w[1] = 0.2 + Math.max(0, Math.cos(ph)) * 0.24;
        paw = V.lerp(paw, w, walkK);
      }
      const sw = Math.abs(cat.swipe || 0);
      if (front && s === (cat.turn < 0 ? 1 : -1) && sw > 0)
        paw = V.lerp(paw, M.point(base, [-3.0, 2.0 - cat.swipe * 0.7, (0.9 + cat.swipe * 0.5) * s]), sw);
      // 腿是一段锥台，原点在爪、+Y 指向髋；渲染与拾取共用这两个矩阵
      const d = V.sub(M.point(torso, hipL), paw), L = V.len(d) || 1e-3, y = V.mul(d, 1 / L), x = V.norm(V.cross(y, Math.abs(y[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])), z = V.cross(x, y);
      const leg = [...x, 0, ...y, 0, ...z, 0, ...paw, 1], foot = M.mul(M.move(...paw), M.ry(psi));
      legs.push({ L, leg, legInv: M.inv(leg), foot, footInv: M.inv(foot) });
    }
    // 耳朵：0 竖起 -> 1 飞机耳 -> 2 贴平。相对头的局部矩阵
    const e = U.clamp(cat.ears, 0, 2), wide = Math.min(1, e), flat = Math.max(0, e - 1);
    const ears = [-1, 1].map((s, i) => {
      const tw = Math.sin(cat.time * 46 + i * 2) * 0.16 * cat.earTwitch;
      const m = M.chain(M.move(s * (0.66 + 0.16 * wide), 1.02 - 0.2 * wide - 0.12 * flat, -0.04 - 0.12 * flat), M.rz(-s * (0.3 + 0.72 * wide + 0.3 * flat) + tw), M.rx(-0.12 - 0.75 * flat), M.ry(s * 0.18));
      return { m, inv: M.inv(M.mul(head, m)) };
    });
    return { ears, psi, torso, torsoInv: M.inv(torso), head, headInv: M.inv(head), headPos: hp, tail, legs };
  }

  const LEG = { paw: 0.21, hip: 0.25 }; // 锥台两端半径
  const PAW = [E(0, 0, 0, 0.34, 0.21, 0.28)].concat([-1, 0, 1].map(s => E(-0.2, -0.05, s * 0.15, 0.15, 0.15, 0.11)));
  const EAR = [E(0, -0.2, 0.01, 0.42, 0.25, 0.19), E(0, 0.0, 0.02, 0.29, 0.3, 0.13), E(0, 0.2, 0.04, 0.15, 0.24, 0.08)];

  // 所有部件里最近的可见表面。绝不越过它往后找
  function pick(pose, x, y) {
    const { o, d } = ray(x, y);
    let best = null;
    const take = (part, h) => { if (h && h.t > 0 && (!best || h.t < best.t)) { h.part = part; best = h; } };
    take('torso', trace(TORSO, pose.torso, pose.torsoInv, o, d));
    take('head', trace(HEAD, pose.head, pose.headInv, o, d));
    const solid = (part, inv, list) => { const lo = M.point(inv, o), ld = M.dir(inv, d); for (const e of list) { const h = hitEll(e, lo, ld); if (h) take(part, { t: h[0] }); } };
    for (const e of pose.ears) solid('ear', e.inv, EAR);
    for (const s of pose.tail) { const r = s.r * 1.15, h = hitEll({ c: s.p, r: [r, r, r] }, o, d); if (h) take('tail', { t: h[0] }); }
    for (const l of pose.legs) {
      solid('leg', l.footInv, PAW);
      const t = hitCone(M.point(l.legInv, o), M.dir(l.legInv, d), LEG.paw, LEG.hip, l.L); if (t) take('leg', { t });
    }
    if (!best) return null;
    best.p = V.add(o, d, best.t);
    best.cos = best.n ? -V.dot(best.n, V.norm(d)) : 0;
    return best;
  }

  // 屏幕方向 (dx,dy) 在 hit 切平面上的位移：两条射线、同一姿态、同一平面
  function screenToTangent(hit, x, y, dx, dy) {
    const at = s => {
      const r = ray(x + dx * s, y + dy * s), k = V.dot(r.d, hit.n);
      if (Math.abs(k) < 1e-4) return null;
      const t = V.dot(V.sub(hit.p, r.o), hit.n) / k;
      return t > 0 ? V.add(r.o, r.d, t) : null;
    };
    const a = at(-2), b = at(2);
    if (!a || !b) return null;
    const v = V.sub(b, a), l = V.len(v);
    return Number.isFinite(l) && l > 1e-6 ? V.mul(v, 1 / l) : null;
  }

  RG.Rig = { cam, ray, project, unproject, TORSO, HEAD, sdf, normalAt, surface, trace, solvePose, pick, screenToTangent, REST, TAIL_N, LEG, PAW };
})(globalThis.RG = globalThis.RG || {});
