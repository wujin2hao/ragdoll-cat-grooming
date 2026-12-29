/* 测试共用：由真实毛簇位置反算屏幕笔画。函数会被序列化进浏览器，不能引用外部变量。 */
'use strict';
module.exports = function (RG) {
  const { Rig, M, V } = RG;
  const onScreen = (g, t) => Rig.project(M.point(g.cat.rig.torso, t.p));
  const cross = { right: t => Math.atan2(t.p[1] - 1.2, t.p[2]), left: t => Math.atan2(t.p[1] - 1.2, -t.p[2]), ruff: t => t.p[2], belly: t => t.p[2] };
  // 沿毛流横贯区域的一条直线：第 k / n 行，从头侧到尾侧（围脖从下巴到胸口）
  function lane(g, id, k, n) {
    const ts = g.cat.zones[id].tufts, c = ts.map(cross[id]), lo = Math.min(...c), hi = Math.max(...c);
    const at = lo + (hi - lo) * (k + 0.5) / n, along = t => (id === 'ruff' ? -t.p[1] : t.p[0]);
    const row = ts.filter((t, i) => Math.abs(c[i] - at) <= (hi - lo) / n * 0.8).sort((a, b) => along(a) - along(b));
    const a = onScreen(g, row[0]), b = onScreen(g, row[row.length - 1]), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, e = 16 / L;
    return [[a[0] - (b[0] - a[0]) * e, a[1] - (b[1] - a[1]) * e], [b[0] + (b[0] - a[0]) * e, b[1] + (b[1] - a[1]) * e]];
  }
  // 区域中央、在切平面里与毛流垂直的一小笔
  function sideways(g, id) {
    const [a, b] = lane(g, id, 1, 3), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], m = g.cat.sample(...c), q = Rig.project(V.add(m.p, V.cross(m.n, m.flow), 0.2));
    const L = Math.hypot(q[0] - c[0], q[1] - c[1]), e = [(q[0] - c[0]) / L * 28, (q[1] - c[1]) / L * 28];
    return [[c[0] - e[0], c[1] - e[1]], [c[0] + e[0], c[1] + e[1]]];
  }
  return { onScreen, lane, sideways };
};
