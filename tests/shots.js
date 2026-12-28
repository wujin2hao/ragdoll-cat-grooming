/* 用真实渲染代码离屏出图，供人工检查画面。
 * 需要：npm i --no-save @napi-rs/canvas
 * 用法：node tests/shots.js [场景名...]，输出到 node_modules/.shots/ */
'use strict';
const fs = require('fs'), path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const root = path.join(__dirname, '..'), out = path.join(root, 'node_modules', '.shots');
fs.mkdirSync(out, { recursive: true });
const load = f => (0, eval)(fs.readFileSync(path.join(root, 'src', f), 'utf8') + '\n//# sourceURL=' + f);
['config.js', 'fur.js', 'cat.js', 'audio.js', 'fx.js', 'game.js', 'draw-props.js', 'draw-cat.js', 'renderer.js'].forEach(load);
const DT = 1 / 60, run = (g, s) => { for (let i = 0; i < Math.round(s / DT); i++) g.update(DT); };
const sleek = (g, id, f) => g.cat.zones[id].tufts.forEach(t => { if (!f || f(t)) t.g = 1; });
const treat = (g, k) => { g.toggleHand(); g.key(k, true); };
const drag = (g, x0, y0, x1, y1, n) => { g.pointer(x0, y0); run(g, 0.1); g.press(); for (let i = 1; i <= n; i++) { g.pointer(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n); g.update(DT); } };
const win = g => { g.basket.fur = g.furMax; g.basket.r.to = g.ballR(); RG.ZONES.forEach(id => sleek(g, id)); g.win(); };

const S = {
  start: g => run(g, 0.5),
  brushing: g => { sleek(g, 'right', t => t.y < -150); drag(g, 520, 480, 800, 485, 16); },
  popped: g => { sleek(g, 'right', t => t.x < 60); g.basket.fur = 60; g.basket.r.to = g.ballR(); drag(g, 520, 480, 820, 485, 16); g.release(); run(g, 0.13); },
  reverse: g => { drag(g, 860, 480, 560, 470, 26); },
  scratch: g => { g.cat.want = 'A'; g.cat.wantT = 99; g.key('A', true); run(g, 1); },
  disdain: g => { g.cat.want = 'W'; g.cat.wantT = 99; g.key('D', true); run(g, 1); },
  telegraph: g => { treat(g, 'D'); run(g, 0.4); },
  turned: g => { sleek(g, 'right'); treat(g, 'D'); run(g, 1.3); },
  ruff: g => { sleek(g, 'right'); treat(g, 'W'); run(g, 1); },
  belly: g => { sleek(g, 'belly', t => t.x < 0); treat(g, 'S'); run(g, 1.2); },
  crouch: g => { g.cat.patience = 30; treat(g, 'S'); run(g, 1.2); },
  slap: g => { sleek(g, 'right', t => t.x < 40); g.cat.patience = 0.01; run(g, 0.42); },
  walk: g => { sleek(g, 'right', t => t.x < 40); sleek(g, 'ruff'); g.cat.patience = 0.01; run(g, 1.9); },
  cloud: g => { win(g); run(g, 0.7); },
  hat: g => { win(g); run(g, 3); }
};
const pick = process.argv.slice(2), names = pick.length ? pick : Object.keys(S);
for (const n of names) {
  const cv = createCanvas(1280, 720), v = new RG.Renderer(cv, () => createCanvas(1, 1));
  v.resize(1280, 720, 1);
  const g = new RG.Game(); g.start(); S[n](g);
  const t0 = performance.now(); v.render(g); const ms = performance.now() - t0;
  fs.writeFileSync(path.join(out, n + '.png'), cv.toBuffer('image/png'));
  console.log(n, ms.toFixed(1) + 'ms');
}
// 拼成联系表，一次看完
if (!pick.length) {
  const { loadImage } = require('@napi-rs/canvas');
  (async () => {
    for (let p = 0; p * 6 < names.length; p++) {
      const c = createCanvas(1600, 1350), x = c.getContext('2d');
      for (const [i, n] of names.slice(p * 6, p * 6 + 6).entries()) {
        const im = await loadImage(path.join(out, n + '.png')), px = (i % 2) * 800, py = (i >> 1) * 450;
        x.drawImage(im, px, py, 800, 450); x.fillStyle = '#c00'; x.font = '24px sans-serif'; x.fillText(n, px + 10, py + 30);
      }
      fs.writeFileSync(path.join(out, 'sheet' + p + '.png'), c.toBuffer('image/png'));
    }
  })();
}
