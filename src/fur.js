/* 毛簇数据：四个可梳区域的几何、毛流方向、梳顺 / 炸毛状态。
 *
 * 坐标约定（canonical）：猫头朝左，原点在猫脚下正中，+x 指向尾巴，-y 向上。
 * 猫朝右时整体镜像。因此“从头往尾”在 canonical 里永远是 +x（围脖则是向下）。
 *
 * 区域命名沿用设计案口径，以屏幕为准：
 *   right —— 猫头在左、身体铺在屏幕右边时露出的那一侧（默认就能刷）
 *   left  —— 用猫条勾到右边后露出的那一侧
 */
(function (RG) {
  'use strict';
  const U = RG.U;

  function spline(pts, steps) {
    const out = [], n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[(i - 1 + n) % n], b = pts[i], c = pts[(i + 1) % n], d = pts[(i + 2) % n];
      for (let s = 0; s < steps; s++) {
        const t = s / steps, t2 = t * t, t3 = t2 * t;
        const f = k => 0.5 * (2 * b[k] + (c[k] - a[k]) * t +
          (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3);
        out.push([f(0), f(1)]);
      }
    }
    return out;
  }

  function inside(poly, x, y) {
    let r = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) r = !r;
    }
    return r;
  }

  const G = RG.GEOM = {
    body: spline([[-228, -95], [-196, -190], [-100, -236], [40, -246], [160, -226], [236, -156],
      [254, -74], [216, -14], [60, -4], [-110, -4], [-208, -20]], 8),
    ruff: { x: -196, y: -124, rx: 84, ry: 90 },
    bellyBody: { x: 8, y: -102, rx: 246, ry: 100 },
    belly: { x: 24, y: -98, rx: 194, ry: 80 },
    spline, inside
  };

  // 侧身毛流：沿着背部弧线从肩到臀，越靠上、越靠尾越往下弯
  function flankFlow(x, y) {
    const top = U.clamp01((-y - 60) / 180), k = U.clamp01((x + 140) / 380);
    return U.lerp(-0.10, 0.75, k * k) * (0.35 + 0.65 * top) + 0.04;
  }

  function tuft(x, y, flowAngle, o) {
    const up = Math.random() < 0.72 ? -1 : 1; // 炸毛多数往上翘
    return {
      x, y,
      fa: flowAngle, fx: Math.cos(flowAngle), fy: Math.sin(flowAngle),
      ma: flowAngle + up * U.rand(0.75, 2.1),  // 打结时乱指的方向
      len: U.rand(38, 50) * (o.len || 1), wid: U.rand(6.5, 8.5) * (o.wid || 1),
      n: 3 + ((Math.random() * 3) | 0),
      curl: U.rand(0.25, 0.6) * (Math.random() < 0.5 ? -1 : 1),
      tone: o.tone || 0, seed: Math.random() * 100, edge: !!o.edge,
      g: 0,      // 梳顺程度 0..1
      br: 0,     // 逆毛炸起（会自己慢慢落下）
      press: 0,  // 被梳子压陷
      shine: 0,  // 刚被梳过的流光
      got: 0     // 本笔已获得的梳顺量
    };
  }

  function grid(step, x0, y0, x1, y1, ok, make) {
    const out = [];
    let row = 0;
    for (let y = y0; y <= y1; y += step * 0.84, row++)
      for (let x = x0 + (row % 2) * step * 0.5; x <= x1; x += step) {
        const px = x + U.rand(-5, 5), py = y + U.rand(-5, 5);
        if (ok(px, py)) out.push(make(px, py));
      }
    return out;
  }

  const inEllipse = (e, x, y, k) =>
    ((x - e.x) / (e.rx * k)) ** 2 + ((y - e.y) / (e.ry * k)) ** 2 < 1;

  function makeFlank() {
    const hidden = (x, y) => inEllipse(G.ruff, x, y, 0.95) || (x < -92 && y < -165) || x < -165;
    const tone = y => U.clamp01((-y - 70) / 170);
    const list = grid(37, -170, -222, 250, -28,
      (x, y) => inside(G.body, x, y) && inside(G.body, x + 14, y) && inside(G.body, x, y - 12) && !hidden(x, y),
      (x, y) => tuft(x, y, flankFlow(x, y), { tone: tone(y) }));
    // 轮廓边缘的毛簇：决定剪影是“炸的”还是“顺的”
    let last = null;
    for (const p of G.body) {
      if (p[0] < -80 || p[1] > -40) continue;
      if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 31) continue;
      last = p;
      const f = flankFlow(p[0], p[1]) + (p[0] > 200 ? 0.55 : 0);
      const t = tuft(p[0] - 5, p[1] + 7, f, { tone: tone(p[1]), edge: true, len: 0.95 });
      t.ma = f - U.rand(0.7, 1.7); // 边缘的乱毛一律朝外炸
      list.push(t);
    }
    return list.sort((a, b) => (b.edge - a.edge) || (b.x - a.x));
  }

  function makeRuff() {
    const e = G.ruff;
    return grid(33, e.x - e.rx, e.y - e.ry, e.x + e.rx, e.y + e.ry,
      (x, y) => inEllipse(e, x, y, 0.98),
      (x, y) => tuft(x, y, Math.PI / 2 - (x - e.x) / e.rx * 0.5, { len: 1.08, wid: 1.05, tone: -1 }))
      .sort((a, b) => b.y - a.y);
  }

  function makeBelly() {
    const e = G.belly;
    return grid(36, e.x - e.rx, e.y - e.ry, e.x + e.rx, e.y + e.ry,
      (x, y) => inEllipse(e, x, y, 1),
      (x, y) => tuft(x, y, (y - e.y) / e.ry * 0.28 * U.clamp01((x + 60) / 200), { len: 0.98, tone: -1 }))
      .sort((a, b) => b.x - a.x);
  }

  RG.ZONES = ['right', 'left', 'ruff', 'belly'];
  RG.ZONE_NAMES = { right: '右侧身', left: '左侧身', ruff: '大围脖', belly: '软肚皮' };

  RG.makeZones = function () {
    const z = { right: makeFlank(), left: makeFlank(), ruff: makeRuff(), belly: makeBelly() };
    const out = {};
    for (const id of RG.ZONES) out[id] = { id, tufts: z[id], done: false };
    return out;
  };

  RG.zoneClean = function (zone) {
    let s = 0;
    for (const t of zone.tufts) s += t.g;
    return s / zone.tufts.length;
  };
})(globalThis.RG = globalThis.RG || {});
