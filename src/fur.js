/* 毛簇数据：四个可梳区域在躯干静止空间里的位置、法线、毛流，以及梳顺 / 炸毛状态。
 *
 * 唯一规则：从头往尾 = 静止空间 +X（臀部顺势下弯）；围脖 = 沿下巴往胸口向下。
 *
 * 区域命名沿用设计案口径，以屏幕为准：
 *   right —— 猫头在左、身体铺在屏幕右边时露出的那一侧（+Z，默认就能刷）
 *   left  —— 用猫条勾到右边后露出的那一侧（-Z）
 * 两侧是真实独立的两组毛簇，不镜像、不复用。
 */
(function (RG) {
  'use strict';
  const U = RG.U, V = RG.V, R = RG.Rig;

  RG.ZONES = ['right', 'left', 'ruff', 'belly'];
  RG.ZONE_NAMES = { right: '右侧身', left: '左侧身', ruff: '大围脖', belly: '软肚皮' };
  // 每个区域在哪些姿态下应当可刷；毛簇必须在所列的每个姿态里都真的看得见
  RG.ZONE_POSES = {
    right: [{ turn: -1 }], left: [{ turn: 1 }],
    ruff: [{ turn: -1, up: 1 }, { turn: 1, up: 1 }],
    belly: [{ turn: -1, bellyT: 1 }, { turn: 1, bellyT: 1 }]
  };

  function zoneOf(p, n) {
    if (n[1] < -0.42 && p[0] > -1.75 && p[0] < 1.9) return 'belly';
    if (p[0] < -1.3 && n[1] < 0.75) return 'ruff';
    if (Math.abs(p[2]) < 0.1 || p[0] < -1.3) return null;
    return p[2] > 0 ? 'right' : 'left';
  }

  // 任意表面点的毛流方向（切向单位向量）。装饰毛也用它，保证整只猫毛流一致
  RG.furFlow = function (p, n, zone) {
    const drop = U.smooth(U.clamp01((p[0] - 0.4) / 2.0));
    const want = zone === 'ruff' ? [-0.12, -1, p[2] * 0.25] : zone === 'belly' ? [1, 0, 0] : [1, -0.12 - 0.85 * drop, 0];
    return V.tangent(want, n) || V.tangent([0, -1, 0.01], n);
  };

  // 斐波那契球面方向投到躯干表面，再按最小间距筛选：分布均匀、每次加载一致
  RG.scatter = function (count, gap, jitter) {
    const from = [0.12, 1.18, 0], out = [];
    for (let i = 0; i < count; i++) {
      const y = 1 - (i + 0.5) / count * 2, r = Math.sqrt(1 - y * y), a = i * 2.399963;
      const d = V.norm([Math.cos(a) * r * 2.5, y * 1.12, Math.sin(a) * r * 1.12]);
      if (jitter) { d[0] += (U.hash(i) - 0.5) * jitter; d[1] += (U.hash(i + 9e3) - 0.5) * jitter; d[2] += (U.hash(i + 5e4) - 0.5) * jitter; }
      const p = R.surface(R.TORSO, from, V.norm(d));
      if (gap && out.some(q => V.dist(q.p, p) < gap)) continue;
      out.push({ p, n: R.normalAt(R.TORSO, p) });
    }
    return out;
  };

  // 毛簇布局只算一次；每局只换状态
  let layout = null;
  function makeLayout() {
    const poses = {};
    // 头会上下左右拱，取几个偏移都看得见才算数：不留“看得见却刷不到”的死角
    for (const id of RG.ZONES) poses[id] = [].concat(...RG.ZONE_POSES[id].map(o => [[0, 0], [0, 16], [-16, 6], [16, 6]].map(([x, y]) =>
      R.solvePose(Object.assign({}, R.REST, o, { ox: { x }, oy: { x: y }, yaw: { x: o.turn * 0.44 }, pitch: { x: o.up ? -0.42 : 0 } })))));
    const open = (pose, p, tol) => {
      const q = R.project(RG.M.point(pose.torso, p)), h = R.pick(pose, q[0], q[1]);
      return h && h.part === 'torso' && V.dist(h.local, p) < tol && h.cos > 0.27;
    };
    // 毛簇本身看得见，而且沿毛流前后都留得出下笔的空间（不紧贴腿和头）
    const seen = (pose, s, f) => open(pose, s.p, 0.12) && open(pose, V.add(s.p, f, 0.2), 0.2) && open(pose, V.add(s.p, f, -0.2), 0.2);
    const L = { right: [], left: [], ruff: [], belly: [] };
    for (const s of RG.scatter(1800, 0.262)) {
      const id = zoneOf(s.p, s.n);
      if (!id) continue;
      const f = RG.furFlow(s.p, s.n, id);
      if (poses[id].every(pose => seen(pose, s, f))) L[id].push({ p: s.p, n: s.n, f });
    }
    return L;
  }

  RG.makeZones = function () {
    layout = layout || makeLayout();
    const out = {};
    for (const id of RG.ZONES) out[id] = {
      id, done: false,
      tufts: layout[id].map(s => ({
        p: s.p, n: s.n, f: s.f, zone: id,
        g: 0,      // 梳顺程度 0..1
        br: 0,     // 逆毛炸起（会自己慢慢落下）
        press: 0,  // 被梳子压陷
        shine: 0,  // 刚被梳过的流光
        got: 0     // 本笔已获得的梳顺量
      }))
    };
    return out;
  };

  RG.zoneClean = function (zone) {
    let s = 0;
    for (const t of zone.tufts) s += t.g;
    return s / zone.tufts.length;
  };
})(globalThis.RG = globalThis.RG || {});
