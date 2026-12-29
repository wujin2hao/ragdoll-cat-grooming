/* 逻辑自检：node tests/logic.test.js [名称过滤]
 * 不需要浏览器和依赖；用模拟时间跑真实的 Game，几秒内完成。 */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const load = f => (0, eval)(fs.readFileSync(path.join(root, 'src', f), 'utf8') + '\n//# sourceURL=' + f);
['config.js', 'rig.js', 'fur.js', 'cat.js', 'audio.js', 'fx.js', 'game.js'].forEach(load);
const { Game, CFG, ZONES, Rig, M, V } = RG, DT = 1 / 60;

const run = (g, sec, each) => { for (let i = 0; i < Math.round(sec / DT); i++) { g.update(DT); each && each(g); } };
const fresh = mode => { const g = new Game(); g.mode = mode || 'full'; g.start(); return g; };
function stroke(g, x0, y0, x1, y1, sec) {
  g.pointer(x0, y0); run(g, 0.08); g.press();
  const n = Math.max(1, Math.round((sec || 0.3) / DT));
  for (let i = 1; i <= n; i++) { g.pointer(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n); g.update(DT); }
  g.release();
}
const { onScreen, lane, sideways } = require('./lane')(RG);
const mid = (g, id) => lane(g, id, 1, 3);
const along = (g, id, rev, sec) => { const [a, b] = mid(g, id); rev ? stroke(g, ...b, ...a, sec) : stroke(g, ...a, ...b, sec); };
const hold = (g, k) => { g.input.dirs.length = 0; if (k) g.key(k, true); };
const treat = (g, k) => { if (g.hand.mode !== 'treat') g.toggleHand(); hold(g, k); };

/* 机器人：一只手刷、一只手按策略操作。reaction 是挠痒 / 转身的反应延迟，miss 是没刹住车的概率 */
function bot(o) {
  const g = fresh(), cat = g.cat, ROWS = { right: 6, left: 6, ruff: 4, belly: 5 };
  let row = 0, limit = o.limit || 240, soothe = false;
  const pend = { want: cat.want, t: 0 };
  const left = () => {
    if (cat.want !== pend.want) { pend.t += DT; if (pend.t > o.reaction) { pend.want = cat.want; pend.t = 0; } }
    if (o.noScratch) soothe = false;
    else if (cat.patience < o.low) soothe = true; else if (cat.patience > o.high) soothe = false;
    const z = cat.zones, goal = !z.right.done && !o.treatOnly ? null : !z.left.done ? 'D' : !z.ruff.done ? 'W' : !z.belly.done ? 'S' : null;
    if (goal && !soothe) { if (g.input.dirs[0] !== goal || g.hand.mode !== 'treat') treat(g, goal); }
    else { if (g.hand.mode !== 'scratch') g.toggleHand(); if (g.input.dirs[0] !== pend.want) hold(g, o.noScratch ? null : pend.want); }
  };
  const step = sec => run(g, sec, left);
  while (g.state === 'play' && g.stats.time < limit) {
    left();
    const zs = cat.activeZones().filter(z => !z.done);
    if (!zs.length || cat.tr) { step(0.1); continue; }
    const z = zs[0], n0 = ROWS[z.id]; row++;
    let [A, B] = lane(g, z.id, row % n0, n0);
    if (Math.random() < o.miss) [A, B] = [B, A];
    g.pointer(...A); step(0.13); g.press();
    const n = Math.round(o.speed / DT);
    for (let i = 1; i <= n && g.state === 'play'; i++) { g.pointer(A[0] + (B[0] - A[0]) * i / n, A[1] + (B[1] - A[1]) * i / n); g.update(DT); left(); }
    g.release();
  }
  return g;
}

const T = {
  '顺毛梳顺并啵出毛球，逆毛不会'() {
    const g = fresh();
    along(g, 'right');
    assert(g.stats.pops === 1 && RG.zoneClean(g.cat.zones.right) > 0.03, 'smooth stroke should pop');
    run(g, 1); assert(g.basket.fur > 0, 'ball lands');
    const h = fresh(); along(h, 'right', true);
    assert(h.stats.pops === 0 && h.stats.slips === 1, 'reverse stroke: no pop, one slip');
    assert(h.cat.patience < 97, 'reverse costs patience: ' + h.cat.patience);
  },
  '轻微蹭反只炸毛不扣耐心'() {
    const g = fresh(), p = g.cat.patience;
    const [, b] = mid(g, 'right'); stroke(g, b[0] - 60, b[1], b[0] - 92, b[1], 0.1);
    assert(g.stats.slips === 0 && p - g.cat.patience < 1 && g.cat.anger > 0.1);
  },
  '持续逆毛越扣越狠'() {
    const g = fresh();
    const [a, b] = mid(g, 'right'), at = k => g.pointer(b[0] + (a[0] - b[0]) * k, b[1] + (a[1] - b[1]) * k);
    at(0.08); run(g, 0.1); g.press();
    const loss = [];
    for (let k = 0; k < 3; k++) { const p = g.cat.patience; for (let i = 0; i < 12; i++) { at(0.08 + 0.84 * (k * 12 + i + 1) / 36); g.update(DT); } loss.push(p - g.cat.patience); }
    assert(loss[1] > loss[0] && loss[2] > loss[1], loss.join());
  },
  '横刷不奖不罚'() {
    const g = fresh(), [a, b] = sideways(g, 'right');
    stroke(g, ...a, ...b); stroke(g, ...b, ...a);
    assert(g.stats.pops === 0 && g.stats.slips === 0 && g.cat.patience > 98);
  },
  '先转头再转身，之后顺逆反转'() {
    const g = fresh(); treat(g, 'D'); g.update(DT);
    assert(g.cat.telegraphing);
    let t = 0; while (g.cat.facing === -1 && t < 3) { g.update(DT); t += DT; }
    assert(t > 0.5 && t < 0.85, 'flip at ' + t);
    run(g, 0.4); const [a, b] = mid(g, 'left'), s = g.cat.sample((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    assert(s.flow[0] < 0 && s.zone.id === 'left' && b[0] < a[0]);
    along(g, 'left'); assert(g.stats.pops === 1 && g.stats.slips === 0);
  },
  '预兆期间松手可以挽回'() {
    const g = fresh(); treat(g, 'D'); run(g, 0.3); hold(g, null); run(g, 1);
    assert(g.cat.facing === -1 && !g.cat.tr);
  },
  '松开猫条约两秒后先预兆再回正'() {
    for (let i = 0; i < 10; i++) {
      const g = fresh(); treat(g, 'D'); run(g, 1.2); hold(g, null);
      let tele = 0, flip = 0, t = 0;
      while (!flip && t < 5) { g.update(DT); t += DT; if (!tele && g.cat.telegraphing) tele = t; if (g.cat.facing === -1) flip = t; }
      assert(tele >= 1.78 && tele <= 2.55, 'tele ' + tele); assert(flip - tele > 0.5, 'warning ' + (flip - tele));
    }
  },
  '左手方向以屏幕为准'() {
    for (const face of ['A', 'D']) {
      const g = fresh(); treat(g, face); run(g, 1.2); g.toggleHand();
      for (const [k, ax, s] of [['A', 'x', -1], ['D', 'x', 1], ['W', 'y', -1], ['S', 'y', 1]]) {
        hold(g, k); run(g, 0.5);
        const d = { x: g.hand.x.x - g.cat.hs[0], y: g.hand.y.x - g.cat.hs[1] };
        assert(d[ax] * s > 60, face + k + JSON.stringify(d));
      }
    }
  },
  '挠对回耐心，挠错不额外扣'() {
    const g = fresh(); g.cat.patience = 50; g.cat.wantT = 99;
    hold(g, g.cat.want); run(g, 2); assert(g.cat.patience > 60, 'got ' + g.cat.patience);
    const h = fresh(); h.cat.patience = 50; h.cat.wantT = 99;
    hold(h, h.cat.want === 'A' ? 'D' : 'A'); run(h, 2);
    assert(Math.abs(50 - h.cat.patience - 2 * CFG.patience.idle) < 0.2 && h.cat.disdain > 0.8);
  },
  '猫条：抬头露围脖；耐心决定翻不翻肚皮'() {
    const g = fresh(); treat(g, 'W'); run(g, 0.8);
    assert(g.cat.activeZones()[0].id === 'ruff');
    treat(g, 'S'); run(g, 1); assert(g.cat.pose === 'belly' && g.cat.activeZones()[0].id === 'belly');
    const h = fresh(); h.cat.patience = 40; treat(h, 'S'); run(h, 1.5); assert(h.cat.pose === 'crouch');
  },
  '按住猫条时耐心持续下降'() {
    const g = fresh(); treat(g, 'D'); run(g, 5);
    assert(g.cat.patience < 82 && g.cat.patience > 70, '' + g.cat.patience);
  },
  '失败保留真实半成品发型，R 可重开'() {
    const g = fresh(); for (let i = 0; i < 6; i++) { const [a, b] = lane(g, 'right', i, 6); stroke(g, ...a, ...b); }
    const a = RG.zoneClean(g.cat.zones.right); g.cat.patience = 0.01; run(g, 0.1);
    assert(g.state === 'lose'); run(g, 6);
    assert(g.resultReady && Math.abs(RG.zoneClean(g.cat.zones.right) - a) < 1e-6 && RG.zoneClean(g.cat.zones.left) === 0);
    assert(g.cat.x < -300, 'cat left the stage');
    g.start(); run(g, 0.1); assert(g.state === 'play' && !g.comb.gone && g.cat.patience > 99 && g.cat.x === CFG.cat.x);
  },
  '连续两局胜利演出都完整'() {
    const g = fresh();
    for (let r = 0; r < 2; r++) {
      g.start();
      for (const id of ZONES) { const z = g.cat.zones[id]; z.done = id !== 'right'; for (const t of z.tufts) t.g = 1; }
      g.cat.zones.right.tufts.slice(0, 5).forEach(t => (t.g = 0.79));
      for (let i = 0; i < 6 && !g.winPending; i++) { const [a, b] = lane(g, 'right', i, 6); stroke(g, ...a, ...b); } assert(g.winPending); run(g, 0.9);
      assert(g.state === 'win' && g.cat.hat === 0); run(g, 3); assert(g.cat.hat > 0.9 && g.cat.cloud > 0.9 && g.resultReady);
    }
  },
  '手感模式：无耐心惩罚、无输赢、可手动转身'() {
    const g = fresh('feel');
    for (let i = 0; i < 12; i++) along(g, 'right', true);
    assert(g.cat.patience === 100 && g.state === 'play');
    g.turnCat(); run(g, 1.2); assert(g.cat.facing === 1); run(g, 5); assert(g.cat.facing === 1, 'stays');
    g.cat.zones.left.tufts.forEach(t => (t.g = 0.99)); along(g, 'left'); run(g, 2);
    assert(RG.zoneClean(g.cat.zones.left) < 0.2 && g.state === 'play', 're-messes');
  },
  '几何：头左转右经过正脸，两侧真实侧腹，无瞬间镜像'() {
    const g = fresh(), head = () => Rig.project(M.point(g.cat.rig.torso, [-2, 1.2, 0]))[0], tail = () => Rig.project(M.point(g.cat.rig.torso, [2, 1.2, 0]))[0];
    assert(head() < tail(), 'head starts left');
    treat(g, 'D');
    let prev = g.cat.rig.psi, maxStep = 0, front = false;
    run(g, 1.3, () => { const p = g.cat.rig.psi; maxStep = Math.max(maxStep, Math.abs(p - prev)); prev = p; front = front || Math.abs(p - Math.PI / 2) < 0.15; const T = g.cat.rig.torso; assert(V.dot(V.cross(T.slice(0, 3), T.slice(4, 7)), T.slice(8, 11)) > 0, 'mirrored'); });
    assert(head() > tail() && front && maxStep < 0.25, 'step ' + maxStep);
    assert(g.cat.zones.left.tufts.every(t => t.p[2] < 0) && g.cat.zones.right.tufts.every(t => t.p[2] > 0));
  },
  '拾取：头挡住就刷不到背后，对侧刷不到，可见毛簇都刷得到'() {
    const g = fresh(), [hx, hy] = g.cat.hs, s = g.cat.sample(hx, hy);
    assert(s.part === 'head' && !s.zone, 'head occludes');
    assert(Rig.trace(Rig.TORSO, g.cat.rig.torso, g.cat.rig.torsoInv, Rig.ray(hx + 40, hy + 30).o, Rig.ray(hx + 40, hy + 30).d), 'torso is really behind the head');
    stroke(g, hx - 40, hy, hx + 40, hy); assert(g.stats.pops === 0 && g.stats.slips === 0 && g.cat.progress() === 0);
    for (let i = 0; i < 6; i++) { const [a, b] = lane(g, 'right', i, 6); stroke(g, ...a, ...b); }
    assert(RG.zoneClean(g.cat.zones.left) === 0 && RG.zoneClean(g.cat.zones.belly) === 0 && RG.zoneClean(g.cat.zones.ruff) === 0);
    for (const [id, k, face] of [['right', null, 'A'], ['left', 'D', 'D'], ['ruff', 'W', 'A'], ['belly', 'S', 'A'], ['ruff', 'W', 'D'], ['belly', 'S', 'D']]) {
      const h = fresh(); treat(h, face); run(h, 1.2); if (k) treat(h, k); else hold(h, null); run(h, 1.2);
      const ts = h.cat.zones[id].tufts, ok = ts.filter(t => { const q = onScreen(h, t), m = h.cat.sample(q[0], q[1]); return m && m.zone && m.zone.id === id && m.cos > CFG.brush.grazing; }).length;
      assert(ok / ts.length > 0.93, `${id}/${face} reachable ${ok}/${ts.length}`);
    }
  },
  '默认姿态下侧腹没有明显死角'() {
    const g = fresh(); let all = 0, ok = 0;
    for (let x = 320; x < 960; x += 8) for (let y = 120; y < 620; y += 8) {
      const m = g.cat.sample(x, y); if (!m || m.part !== 'torso' || m.cos < 0.35 || m.local[0] < -1.05 || m.ln[1] < -0.35) continue;
      all++; if (m.zone) ok++;
    }
    assert(all > 500 && ok / all > 0.93, `${ok}/${all}`);
  },
  '两朝向 × 四区：顺 / 逆 / 横判定正确'() {
    for (const face of ['A', 'D']) for (const [id, k] of [[face === 'A' ? 'right' : 'left', face], ['ruff', 'W'], ['belly', 'S']]) {
      const kinds = {};
      for (const how of ['smooth', 'reverse', 'side']) {
        const g = fresh(); treat(g, face); run(g, 1.2); treat(g, k); run(g, 1.2); g.cat.patience = 100;
        let [a, b] = mid(g, id); if (how === 'reverse') [a, b] = [b, a];
        if (how === 'side') [a, b] = sideways(g, id);
        const n = { smooth: 0, reverse: 0, side: 0 };
        g.pointer(...a); run(g, 0.1); g.press();
        for (let i = 1; i <= 24; i++) { g.pointer(a[0] + (b[0] - a[0]) * i / 24, a[1] + (b[1] - a[1]) * i / 24); g.update(DT); if (g.kind in n) n[g.kind]++; }
        g.release();
        const other = Object.entries(n).filter(([x]) => x !== how && x !== 'side').reduce((x, [, y]) => x + y, 0);
        assert(n[how] > 8 && other === 0, `${face} ${id} ${how} ${JSON.stringify(n)}`);
      }
    }
  },
  '按住不放跨转身：转身期间不判定，转完同一横向笔画反号'() {
    const g = fresh('feel'), [a, b] = mid(g, 'right'), y = (a[1] + b[1]) / 2, seen = {};
    const x0 = 600, x1 = 690; g.pointer(x0, y); run(g, 0.1); g.press(); g.turnCat();
    for (let i = 0; i < 110; i++) { // 只往右划；到头就抬手回位，不产生左划
      if (i && i % 18 === 0) { g.release(); g.pointer(x0, y); run(g, 0.08); g.press(); }
      g.pointer(x0 + (x1 - x0) * (i % 18) / 17, y);
      const ph = g.cat.turning ? 'move' : g.cat.facing < 0 ? 'before' : 'after'; g.update(DT); (seen[ph] = seen[ph] || new Set()).add(g.kind);
    }
    assert(seen.before.has('smooth') && !seen.before.has('reverse'), 'before ' + [...seen.before] + ' y=' + y + ' part=' + (g.comb.hit && g.comb.hit.part)); assert(![...seen.move].some(k => k === 'smooth' || k === 'reverse'), 'move ' + [...seen.move]);
    assert(seen.after.has('reverse') && !seen.after.has('smooth'), 'after');
    // 真正一直按住的情况：转身后无需重新按下就继续判定
    const h = fresh('feel'); h.pointer(600, y); run(h, 0.1); h.press(); h.turnCat(); run(h, 1.2);
    for (let i = 0; i < 12; i++) { h.pointer(600 + i * 8, y); h.update(DT); } assert(h.comb.down && h.rev > 10);
  },
  '断触不补算、不清逆毛累计'() {
    const g = fresh(), [a, b] = mid(g, 'right'), at = k => [b[0] + (a[0] - b[0]) * k, b[1] + (a[1] - b[1]) * k];
    g.pointer(...at(0.1)); run(g, 0.1); g.press();
    for (let i = 1; i <= 10; i++) { g.pointer(...at(0.1 + i * 0.04)); g.update(DT); }
    const rev = g.rev, p = g.cat.patience; assert(rev > 45, 'rev ' + rev);
    const [hx, hy] = g.cat.hs; g.comb.x = g.input.x = hx; g.comb.y = g.input.y = hy; g.slideStep(1, 0, 1); assert(g.kind === 'none' && g.rev === rev, 'kept');
    const q = at(0.2), was = g.stroke.gained; g.comb.x = q[0] - 5; g.comb.y = q[1]; g.slideStep(5, 0, 5);
    assert(g.stroke.gained === was && g.cat.patience === p && g.rev === rev, 'first contact is baseline only');
    // 掠射：把阈值提到 1.01，等价于整笔都是掠射
    const keep = CFG.brush.grazing; CFG.brush.grazing = 1.01;
    try { const h = fresh(); along(h, 'right', true); along(h, 'right'); assert(h.stats.slips === 0 && h.stats.pops === 0 && h.cat.patience > 98.5); } finally { CFG.brush.grazing = keep; }
  },
  '不同帧率下同一笔结果一致'() {
    const out = [30, 60, 144].map(hz => {
      const g = fresh(), [a, b] = mid(g, 'right'), n = Math.round(0.3 * hz); g.pointer(...a); for (let i = 0; i < hz / 5; i++) g.update(1 / hz); g.press();
      for (let i = 1; i <= n; i++) { g.pointer(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n); for (let k = 0; k < Math.ceil(60 / hz); k++) g.update(1 / hz / Math.ceil(60 / hz)); }
      const gained = g.stroke.gained; g.release(); return gained;
    });
    assert((Math.max(...out) - Math.min(...out)) / out[1] < 0.12, out.map(v => v.toFixed(2)).join());
  },
  '快甩逆刷不免罚，抬手补完真实路径且不跨空隙'() {
    for (const hz of [30, 60, 144]) for (const ms of [8, 17, 34, 50, 67, 200, 400]) {
      const g = fresh(), [a, b] = mid(g, 'right'), L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(ms / 1000 * hz)), at = k => [b[0] + (a[0] - b[0]) * (0.25 + 100 / L * k), b[1] + (a[1] - b[1]) * (0.25 + 100 / L * k)];
      g.pointer(...at(0)); for (let i = 0; i < hz / 5; i++) g.update(1 / hz); g.press();
      for (let i = 1; i <= n; i++) { g.pointer(...at(i / n)); g.update(1 / hz); } g.release();
      assert(g.stats.slips === 1 && g.rev > 45 && g.cat.patience < 99.8, `${hz}Hz ${ms}ms rev ${g.rev.toFixed(0)} slips ${g.stats.slips}`);
    }
    // 绕过头顶的弧线不会被拉直成穿过毛区的一笔
    const g = fresh(), [a, b] = mid(g, 'right'); g.pointer(...b); run(g, 0.1); g.press();
    for (const p of [[b[0] + 60, 60], [640, 40], [a[0], 60]]) g.pointer(...p); g.release();
    assert(g.rev < 60 && g.stats.pops === 0, 'rev ' + g.rev);
    // 压在头上结束的逆笔：头上的那段不计
    const h = fresh(), [c] = mid(h, 'right'), q = h.cat.hs; h.pointer(c[0] + 20, c[1]); run(h, 0.1); h.press(); h.pointer(q[0], q[1]); h.release();
    assert(h.rev < 60 && h.cat.patience > 98, 'head part counted ' + h.rev);
  },
  '毛量归一化：全部梳顺约等于满篮'() {
    const g = fresh(); let sum = 0;
    for (const id of ZONES) { const o = id === 'belly' ? CFG.brush.bellyBonus : 1; sum += g.cat.zones[id].tufts.length * o; }
    assert(Math.abs(sum - g.furMax) < 1e-9);
  },
  '平衡：熟手能赢、手忙脚乱会输、只贪刷必输'() {
    // 固定种子，三档各 12 局连续跑，结果可复现；到时限还没分胜负的单列“超时”，不算输
    const real = Math.random; let seed = 17; Math.random = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    try {
    const N = 12, sim = o => { const r = []; for (let i = 0; i < N; i++) r.push(bot(o)); return r; };
    const sum = (name, r) => {
      const wins = r.filter(g => g.cat.zones && (g.winPending || g.state === 'win')), late = r.filter(g => g.state === 'play' && !g.winPending).length, avg = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
      console.log(`    ${name}: 胜 ${wins.length}  负 ${N - wins.length - late}  超时 ${late}  用时 ${avg(r.map(g => g.stats.time)).toFixed(0)}s  进度 ${(avg(r.map(g => g.cat.progress())) * 100).toFixed(0)}%  啵 ${avg(r.map(g => g.stats.pops)).toFixed(0)}  失误 ${avg(r.map(g => g.stats.slips)).toFixed(1)}`);
      return wins.length;
    };
    const good = sum('熟手', sim({ reaction: 0.35, low: 45, high: 85, miss: 0.03, speed: 0.26 }));
    const mid = sum('普通', sim({ reaction: 0.8, low: 35, high: 70, miss: 0.14, speed: 0.34 }));
    const bad = sum('慌乱', sim({ reaction: 1.6, low: 18, high: 40, miss: 0.35, speed: 0.4 }));
    const greedy = sum('从不挠痒', sim({ reaction: 9, low: 0, high: 0, miss: 0.06, speed: 0.3, noScratch: true }));
    assert(good >= N * 0.9 && mid >= N * 0.4 && bad <= N * 0.6 && greedy <= N * 0.2);
    } finally { Math.random = real; }
  }
};

let bad = 0;
for (const [name, fn] of Object.entries(T)) {
  if (process.argv[2] && !name.includes(process.argv[2])) continue;
  try { fn(); console.log('ok   ' + name); } catch (e) { bad++; console.log('FAIL ' + name + '\n     ' + (e.stack || e).split('\n').slice(0, 4).join('\n     ')); }
}
process.exit(bad ? 1 : 0);
