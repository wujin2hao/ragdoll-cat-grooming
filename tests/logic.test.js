/* 逻辑自检：node tests/logic.test.js [名称过滤]
 * 不需要浏览器和依赖；用模拟时间跑真实的 Game，几秒内完成。 */
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const load = f => (0, eval)(fs.readFileSync(path.join(root, 'src', f), 'utf8') + '\n//# sourceURL=' + f);
['config.js', 'fur.js', 'cat.js', 'audio.js', 'fx.js', 'game.js'].forEach(load);
const { Game, CFG, ZONES } = RG, DT = 1 / 60;

const run = (g, sec, each) => { for (let i = 0; i < Math.round(sec / DT); i++) { g.update(DT); each && each(g); } };
const fresh = mode => { const g = new Game(); g.mode = mode || 'full'; g.start(); return g; };
function stroke(g, x0, y0, x1, y1, sec) {
  g.pointer(x0, y0); run(g, 0.08); g.press();
  const n = Math.max(1, Math.round((sec || 0.3) / DT));
  for (let i = 1; i <= n; i++) { g.pointer(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n); g.update(DT); }
  g.release();
}
const hold = (g, k) => { g.input.dirs.length = 0; if (k) g.key(k, true); };
const treat = (g, k) => { if (g.hand.mode !== 'treat') g.toggleHand(); hold(g, k); };

/* 机器人：一只手刷、一只手按策略操作。reaction 是挠痒 / 转身的反应延迟，miss 是没刹住车的概率 */
function bot(o) {
  const g = fresh(), cat = g.cat, X = CFG.cat.x, Y = CFG.cat.y;
  const flankY = [-45, -80, -115, -150, -185, -215], ruffX = [-250, -215, -180, -145], bellyY = [-150, -120, -90, -60, -38];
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
    const z = zs[0], f = cat.facing; row++;
    let a, b;
    if (z.id === 'ruff') { const x = ruffX[row % 4]; a = [x, -225]; b = [x, -65]; }
    else if (z.id === 'belly') { const y = bellyY[row % 5]; a = [-135, y]; b = [190, y]; }
    else { const y = flankY[row % 6]; a = [-140, y]; b = [235, y + (y < -140 ? 60 : 15)]; }
    if (Math.random() < o.miss) [a, b] = [b, a];
    const w = p => [X - p[0] * f, Y + p[1]], A = w(a), B = w(b);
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
    stroke(g, 520, 480, 860, 490);
    assert(g.stats.pops === 1 && RG.zoneClean(g.cat.zones.right) > 0.03, 'smooth stroke should pop');
    run(g, 1); assert(g.basket.fur > 0, 'ball lands');
    const h = fresh(); stroke(h, 860, 490, 520, 480);
    assert(h.stats.pops === 0 && h.stats.slips === 1, 'reverse stroke: no pop, one slip');
    assert(h.cat.patience < 97, 'reverse costs patience: ' + h.cat.patience);
  },
  '轻微蹭反只炸毛不扣耐心'() {
    const g = fresh(), p = g.cat.patience;
    stroke(g, 700, 480, 672, 480, 0.1);
    assert(g.stats.slips === 0 && p - g.cat.patience < 1 && g.cat.anger > 0.1);
  },
  '持续逆毛越扣越狠'() {
    const g = fresh();
    g.pointer(860, 480); run(g, 0.1); g.press();
    const loss = [];
    for (let k = 0; k < 3; k++) { const p = g.cat.patience; for (let i = 0; i < 12; i++) { g.pointer(860 - (k * 12 + i + 1) * 9, 480); g.update(DT); } loss.push(p - g.cat.patience); }
    assert(loss[1] > loss[0] && loss[2] > loss[1], loss.join());
  },
  '横刷不奖不罚'() {
    const g = fresh(); stroke(g, 640, 420, 640, 560);
    assert(g.stats.pops === 0 && g.stats.slips === 0 && g.cat.patience > 98);
  },
  '先转头再转身，之后顺逆反转'() {
    const g = fresh(); treat(g, 'D'); g.update(DT);
    assert(g.cat.telegraphing);
    let t = 0; while (g.cat.facing === -1 && t < 3) { g.update(DT); t += DT; }
    assert(t > 0.5 && t < 0.85, 'flip at ' + t);
    run(g, 0.4); const s = g.cat.sample(640, 480);
    assert(s.fx < 0 && s.zone.id === 'left');
    stroke(g, 760, 480, 420, 490); assert(g.stats.pops === 1 && g.stats.slips === 0);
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
        const d = { x: g.hand.x.x - g.cat.x - g.cat.hx.x, y: g.hand.y.x - g.cat.y - g.cat.hy.x };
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
    const g = fresh(); for (let i = 0; i < 6; i++) stroke(g, 520, 440 + i * 20, 860, 450 + i * 20);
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
      g.cat.zones.right.tufts.forEach(t => { if (Math.abs(t.y + 110) < 24) t.g = 0.3; });
      stroke(g, 520, 480, 860, 490); assert(g.winPending); run(g, 0.9);
      assert(g.state === 'win' && g.cat.hat === 0); run(g, 3); assert(g.cat.hat > 0.9 && g.cat.cloud > 0.9 && g.resultReady);
    }
  },
  '手感模式：无耐心惩罚、无输赢、可手动转身'() {
    const g = fresh('feel');
    for (let i = 0; i < 12; i++) stroke(g, 860, 480, 520, 480);
    assert(g.cat.patience === 100 && g.state === 'play');
    g.turnCat(); run(g, 1.2); assert(g.cat.facing === 1); run(g, 5); assert(g.cat.facing === 1, 'stays');
    g.cat.zones.left.tufts.forEach(t => (t.g = 0.99)); stroke(g, 760, 480, 420, 490); run(g, 2);
    assert(RG.zoneClean(g.cat.zones.left) < 0.2 && g.state === 'play', 're-messes');
  },
  '平衡：熟手能赢、手忙脚乱会输、只贪刷必输'() {
    const N = 12, sim = o => { const r = []; for (let i = 0; i < N; i++) r.push(bot(o)); return r; };
    const sum = (name, r) => {
      const wins = r.filter(g => g.cat.zones && (g.winPending || g.state === 'win')), avg = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);
      console.log(`    ${name}: 胜 ${wins.length}/${N}  用时 ${avg(r.map(g => g.stats.time)).toFixed(0)}s  进度 ${(avg(r.map(g => g.cat.progress())) * 100).toFixed(0)}%  啵 ${avg(r.map(g => g.stats.pops)).toFixed(0)}  失误 ${avg(r.map(g => g.stats.slips)).toFixed(1)}`);
      return wins.length;
    };
    const good = sum('熟手', sim({ reaction: 0.35, low: 45, high: 85, miss: 0.03, speed: 0.26 }));
    const mid = sum('普通', sim({ reaction: 0.8, low: 35, high: 70, miss: 0.14, speed: 0.34 }));
    const bad = sum('慌乱', sim({ reaction: 1.6, low: 18, high: 40, miss: 0.35, speed: 0.4 }));
    const greedy = sum('从不挠痒', sim({ reaction: 9, low: 0, high: 0, miss: 0.06, speed: 0.3, noScratch: true }));
    assert(good >= N * 0.9 && mid >= N * 0.4 && bad <= N * 0.6 && greedy <= N * 0.2);
  }
};

let bad = 0;
for (const [name, fn] of Object.entries(T)) {
  if (process.argv[2] && !name.includes(process.argv[2])) continue;
  try { fn(); console.log('ok   ' + name); } catch (e) { bad++; console.log('FAIL ' + name + '\n     ' + (e.stack || e).split('\n').slice(0, 4).join('\n     ')); }
}
process.exit(bad ? 1 : 0);
