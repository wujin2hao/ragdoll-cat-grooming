/* 真实浏览器端到端检查。各场景互相独立，在同一个浏览器里并行跑。
 * 需要：npm i --no-save playwright-core，并让 PLAYWRIGHT_BROWSERS_PATH 指向已安装的 chromium-headless-shell
 * 用法：node tests/page.test.js，截图输出到 node_modules/.shots/ */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { pathToFileURL } = require('url');
const root = path.join(__dirname, '..'), out = path.join(root, 'node_modules', '.shots');
if (!process.env.PLAYWRIGHT_BROWSERS_PATH) process.env.PLAYWRIGHT_BROWSERS_PATH = path.join(root, 'node_modules', '.browsers');
const { chromium } = require('playwright-core');
const BASE = '/ragdoll-cat-grooming/', MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
fs.mkdirSync(out, { recursive: true });

// 模拟 GitHub Pages：只在子路径下提供文件，写错成绝对路径会直接 404
const server = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  const f = path.join(root, u.startsWith(BASE) ? u.slice(BASE.length) || 'index.html' : '__none__');
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'text/plain' }); r.end(fs.readFileSync(f));
});

const wait = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 });
// 设计坐标 -> 页面坐标
const at = (p, x, y) => p.evaluate(([x, y]) => { const s = Math.min(innerWidth / 1280, innerHeight / 720); return [(innerWidth - 1280 * s) / 2 + x * s, (innerHeight - 720 * s) / 2 + y * s]; }, [x, y]);
async function drag(p, x0, y0, x1, y1, up) {
  await p.mouse.move(...await at(p, x0, y0)); await p.waitForTimeout(120); await p.mouse.down();
  await p.mouse.move(...await at(p, x1, y1), { steps: 18 });
  await p.waitForTimeout(120); if (up !== false) await p.mouse.up();
}
const shot = (p, n) => p.screenshot({ path: path.join(out, 'page-' + n + '.png') });

const T = {
  async '开局、刷毛、左手、静音、重开'(p) {
    await shot(p, 'menu');
    await p.click('#go'); await wait(p, () => RG.game.state === 'play');
    assert.equal(await p.evaluate(() => RG.game.audio.ctx.state), 'running');
    await drag(p, 520, 480, 860, 490); await wait(p, () => RG.game.stats.pops === 1);
    await p.keyboard.down('d'); await p.waitForTimeout(300);
    assert(await p.locator('[data-key="D"].on').count());
    await p.keyboard.press('Space'); await wait(p, () => RG.game.cat.telegraphing); await p.waitForTimeout(250); await shot(p, 'telegraph');
    await wait(p, () => RG.game.cat.facing === 1);
    assert.equal(await p.getAttribute('#hand-mode', 'data-mode'), 'treat');
    await p.keyboard.up('d'); await wait(p, () => RG.game.cat.facing === -1);
    await p.keyboard.press('m'); assert.equal(await p.getAttribute('#mute', 'aria-pressed'), 'true');
    assert.equal(await p.evaluate(() => scrollY + document.documentElement.scrollHeight - innerHeight), 0);
    await p.keyboard.press('r'); await wait(p, () => RG.game.stats.time < 1 && RG.game.stats.pops === 0);
  },
  async '鼠标拖出画面会结算抬手'(p) {
    await p.click('#go'); await drag(p, 520, 480, 800, 485, false);
    assert(await p.evaluate(() => RG.game.comb.down));
    await p.evaluate(() => dispatchEvent(new PointerEvent('pointermove', { clientX: -5, clientY: 300, buttons: 1, isPrimary: true })));
    await wait(p, () => !RG.game.comb.down && RG.game.stats.pops === 1);
  },
  async '赢：毛球、小帽、结算、再来一局'(p) {
    await p.click('#go');
    await p.evaluate(() => { for (const z of Object.values(RG.game.cat.zones)) { z.done = z.id !== 'right'; z.tufts.forEach(t => (t.g = z.id === 'right' && Math.abs(t.y + 110) < 24 ? 0.3 : 1)); } });
    await drag(p, 520, 480, 860, 490); await wait(p, () => RG.game.state === 'win');
    await p.waitForSelector('#result:not([hidden])'); await p.waitForTimeout(500); await shot(p, 'win');
    assert.equal(await p.locator('#r-stats dd').count(), 3);
    await p.click('#again'); await wait(p, () => RG.game.state === 'play' && RG.game.cat.cloud === 0);
  },
  async '输：发型照、按 R 重开'(p) {
    await p.click('#go');
    await p.evaluate(() => { RG.game.cat.zones.right.tufts.forEach(t => (t.g = t.x < 60 ? 1 : 0)); RG.game.cat.patience = 0.01; });
    await wait(p, () => RG.game.comb.gone); await p.waitForTimeout(150); await shot(p, 'slap');
    await p.waitForSelector('#result:not([hidden])'); await p.waitForTimeout(500); await shot(p, 'lose');
    assert.equal(await p.textContent('#r-stats dd'), await p.textContent('#total'));
    await p.keyboard.press('r'); await wait(p, () => RG.game.state === 'play'); assert(await p.locator('#result').isHidden());
  },
  async '手感模式'(p) {
    await p.click('#mode-feel'); await wait(p, () => RG.game.mode === 'feel' && RG.game.state === 'play');
    await p.click('#turn'); await wait(p, () => RG.game.cat.facing === 1);
    await drag(p, 760, 480, 420, 490); await wait(p, () => RG.game.stats.pops === 1); await shot(p, 'feel');
    await p.click('#mode-full'); await wait(p, () => RG.game.mode === 'full');
  },
  async '音效：唰声音调升高、啵和呼噜有声、不爆音'(p) {
    await p.click('#go');
    const r = await p.evaluate(async () => {
      const a = RG.game.audio, c = a.ctx, an = c.createAnalyser(); an.fftSize = 4096; an.smoothingTimeConstant = 0; a.master.connect(an);
      const sleep = ms => new Promise(f => setTimeout(f, ms)), t = new Float32Array(4096), f = new Float32Array(2048);
      const peak = () => { an.getFloatTimeDomainData(t); return Math.max(...t.map(Math.abs)); };
      const centroid = () => { an.getFloatFrequencyData(f); let s = 0, w = 0; f.forEach((d, i) => { const m = 10 ** (d / 20); s += m * i; w += m; }); return s / w * c.sampleRate / 4096; };
      const update = RG.game.update; RG.game.update = () => {}; // 单独测音源
      const hold = async (fn, ms) => { for (let i = 0; i < ms / 20; i++) { fn(); await sleep(20); } };
      const o = {};
      await hold(() => a.brush('smooth', 900, 20), 400); o.low = centroid(); o.brush = peak();
      await hold(() => a.brush('smooth', 900, 600), 400); o.high = centroid();
      await hold(() => a.brush('none', 0, 0), 400); o.silent = peak();
      a.pop(0, 0.6); await sleep(60); o.pop = peak(); await sleep(250);
      await hold(() => a.purr(1), 700); o.purr = peak(); a.purr(0);
      RG.game.update = update; return o;
    });
    console.log('     ', JSON.stringify(r, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)));
    assert(r.high > r.low * 1.2 && r.brush > 0.03 && r.pop > r.brush && r.purr > 0.03 && r.silent < 0.01 && Math.max(r.pop, r.brush, r.purr) < 1.2);
  },
  async '帧耗时'(p) {
    await p.click('#go');
    const ms = await p.evaluate(() => new Promise(done => { let n = 0; const t0 = performance.now(); (function f() { if (++n > 90) done((performance.now() - t0) / 90); else requestAnimationFrame(f); })(); }));
    console.log('      平均帧间隔 ' + ms.toFixed(1) + 'ms（无 GPU 的软件渲染，且与其他场景并行）');
  }
};
for (const [w, h] of [[1920, 1080], [1024, 768], [1366, 620]])
  T['窗口 ' + w + 'x' + h] = async p => {
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(200); await shot(p, w + '-menu');
    const box = await p.locator('#start').boundingBox(); assert(box.x >= 0 && box.y >= 0 && box.y + box.height <= h, JSON.stringify(box));
    await p.click('#go'); await p.waitForTimeout(400); await shot(p, w + '-play');
  };
T['file:// 双击打开'] = async p => { await p.goto(pathToFileURL(path.join(root, 'index.html')).href); await p.click('#go'); await wait(p, () => RG.game.state === 'play'); };

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port, b = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
  let bad = 0; const queue = Object.entries(T).filter(([n]) => !process.argv[2] || n.includes(process.argv[2]));
  const worker = async () => {
    for (let job; (job = queue.shift());) {
      const [name, fn] = job, p = await b.newPage({ viewport: { width: 1280, height: 720 } }), errs = [];
      p.on('console', m => /error|warning/.test(m.type()) && errs.push(m.text())); p.on('pageerror', e => errs.push(e.stack));
      p.on('request', q => { if (!/^(data|file):/.test(q.url()) && !q.url().startsWith(origin + BASE)) errs.push('外部请求 ' + q.url()); });
      p.on('response', r => r.status() >= 400 && errs.push(r.status() + ' ' + r.url()));
      try { await p.goto(origin + BASE); await fn(p); assert.deepEqual(errs, []); console.log('ok   ' + name); }
      catch (e) { bad++; console.log('FAIL ' + name + '\n     ' + (e.stack || e).split('\n').slice(0, 6).join('\n     ') + '\n     ' + errs.join('\n     ')); }
      await p.close();
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]); // 4 路并行，不压垮机器
  await b.close(); server.close(); process.exit(bad ? 1 : 0);
})();
