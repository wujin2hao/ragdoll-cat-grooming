/* 浏览器 WebGL 实帧出图，供人工检查画面。
 * 需要：npm i，以及系统里的 Chrome（或设 RG_CHANNEL=msedge）
 * 用法：node tests/shots.js [场景名...]，输出到 node_modules/.shots/ */
'use strict';
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url'), { launch } = require('./browser');
const root = path.join(__dirname, '..'), out = path.join(root, 'node_modules', '.shots');
fs.mkdirSync(out, { recursive: true });

// 在页面里执行：用固定步长推进真实的 Game，再由真实的 Renderer 画出来
function helpers() {
  const g = RG.game, DT = 1 / 60, R = RG.Rig, M = RG.M; RG.noAdapt = true;
  const run = s => { for (let i = 0; i < Math.round(s / DT); i++) g.update(DT); };
  const sleek = (id, f) => g.cat.zones[id].tufts.forEach(t => { if (!f || f(t.p)) t.g = 1; });
  const treat = k => { if (g.hand.mode !== 'treat') g.toggleHand(); g.input.dirs.length = 0; g.key(k, true); };
  const span = id => { const q = g.cat.zones[id].tufts.map(t => ({ t, s: R.project(M.point(g.cat.rig.torso, t.p)) })).filter(o => id === 'ruff' || id === 'belly' ? Math.abs(o.t.p[2]) < 0.3 : Math.abs(o.t.p[1] - 1.55) < 0.35).sort((a, b) => a.t.p[0] - b.t.p[0]); return [q[0].s, q[q.length - 1].s]; };
  const drag = (a, b, k, n) => { g.pointer(a[0], a[1]); run(0.1); g.press(); for (let i = 1; i <= n; i++) { const t = k * i / n; g.pointer(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); g.update(DT); } };
  const win = () => { g.basket.fur = g.furMax; g.basket.r.to = g.ballR(); RG.ZONES.forEach(id => sleek(id)); g.win(); };
  return { g, run, sleek, treat, span, drag, win };
}
const S = {
  menu: null,
  start: h => h.run(0.5),
  brushing: h => { h.sleek('right', p => p[1] > 1.75); h.drag(...h.span('right'), 0.75, 16); },
  popped: h => { h.sleek('right', p => p[0] < 0.6); h.g.basket.fur = 60; h.g.basket.r.to = h.g.ballR(); h.drag(...h.span('right'), 0.8, 16); h.g.release(); h.run(0.13); },
  reverse: h => { h.sleek('right'); const [a, b] = h.span('right'); h.drag(b, a, 0.75, 26); },
  half: h => { h.sleek('right', p => p[0] < 0.3); h.run(0.4); },
  sleekall: h => { RG.ZONES.forEach(id => h.sleek(id)); h.run(0.4); },
  scratch: h => { h.g.cat.want = 'A'; h.g.cat.wantT = 99; h.g.key('A', true); h.run(1); },
  scratchS: h => { h.g.cat.want = 'S'; h.g.cat.wantT = 99; h.g.key('S', true); h.run(1); },
  disdain: h => { h.g.cat.want = 'W'; h.g.cat.wantT = 99; h.g.key('D', true); h.run(1); },
  telegraph: h => { h.treat('D'); h.run(0.4); },
  midturn: h => { h.treat('D'); h.run(0.75); },
  turned: h => { h.sleek('right'); h.treat('D'); h.run(1.3); },
  ruff: h => { h.sleek('right'); h.treat('W'); h.run(1); },
  midbelly: h => { h.treat('S'); h.run(0.52); },
  belly: h => { h.sleek('belly', p => p[0] < 0); h.treat('S'); h.run(1.2); },
  bellyL: h => { h.treat('D'); h.run(1.2); h.treat('S'); h.run(1.2); },
  crouch: h => { h.g.cat.patience = 30; h.treat('S'); h.run(1.2); },
  angry: h => { h.g.cat.patience = 14; h.run(0.8); },
  slap: h => { h.sleek('right', p => p[0] < 0.4); h.g.cat.patience = 0.01; h.run(0.42); },
  walk: h => { h.sleek('right', p => p[0] < 0.4); h.sleek('ruff'); h.g.cat.patience = 0.01; h.run(1.9); },
  cloud: h => { h.win(); h.run(0.7); },
  hat: h => { h.win(); h.run(3); },
  photos: h => { h.sleek('right', p => p[0] < 0.4); h.g.cat.patience = 0.01; h.run(3.8); }
};
module.exports = { helpers };

if (require.main === module) (async () => {
  const names = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(S), b = await launch(), queue = names.slice(), bad = [];
  const worker = async () => {
    for (let n; (n = queue.shift());) {
      const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
      p.on('pageerror', e => bad.push(n + ' ' + e.message)); p.on('console', m => m.type() === 'error' && bad.push(n + ' ' + m.text().slice(0, 700)));
      await p.goto(pathToFileURL(path.join(root, 'index.html')).href); await p.waitForFunction(() => globalThis.RG && RG.view);
      if (S[n]) await p.evaluate(([h, s]) => { document.getElementById('go').click(); const H = (0, eval)('(' + h + ')')(); (0, eval)('(' + s + ')')(H); RG.game.update = () => {}; }, [helpers.toString(), S[n].toString()]);
      await p.waitForTimeout(n === 'photos' ? 700 : 250); await p.screenshot({ path: path.join(out, n + '.png') }); await p.close();
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  // 联系表：六张一页
  for (let i = 0; i * 6 < names.length; i++) {
    const p = await b.newPage({ viewport: { width: 1600, height: 1350 } });
    const cells = names.slice(i * 6, i * 6 + 6).map(n => `<figure><img src="data:image/png;base64,${fs.readFileSync(path.join(out, n + '.png')).toString('base64')}"><figcaption>${n}</figcaption></figure>`).join('');
    await p.setContent(`<style>body{margin:0;display:grid;grid-template-columns:800px 800px}figure{margin:0;position:relative}img{width:800px;display:block}figcaption{position:absolute;left:8px;top:60px;font:24px sans-serif;color:#c00}</style>${cells}`);
    await p.screenshot({ path: path.join(out, 'sheet' + i + '.png') }); await p.close();
  }
  await b.close(); console.log(names.length + ' 张 -> ' + out); if (bad.length) { console.log(bad.length + ' 条错误，首条：' + bad[0]); process.exit(1); }
})();
