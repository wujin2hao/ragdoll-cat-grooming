/* 真实浏览器端到端检查：系统 Chrome / Edge + 真 GPU。各场景互相独立，并行跑。
 * 需要：npm i（只装开发工具）。RG_CHANNEL=msedge 换浏览器，RG_SOFT=1 用软件渲染，RG_JOBS 调并行数
 * 用法：node tests/page.test.js [名称过滤]，截图输出到 node_modules/.shots/ */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const { pathToFileURL } = require('url'), { launch } = require('./browser'), laneSrc = require('./lane').toString();
const root = path.join(__dirname, '..'), out = path.join(root, 'node_modules', '.shots');
const BASE = '/ragdoll-cat-grooming/', MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
fs.mkdirSync(out, { recursive: true });

// 模拟 GitHub Pages：只在子路径下提供文件，写错成绝对路径会直接 404
const server = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  const f = path.join(root, u.startsWith(BASE) ? u.slice(BASE.length) || 'index.html' : '__none__');
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'text/plain' }); r.end(fs.readFileSync(f));
});

// 页面加载前埋点：统计监听器、动画循环、WebGL 上下文，并记录每一种报错
const probe = () => {
  const P = window.__probe = { listeners: 0, gl: 0, raf: 0 };
  for (const [k, d] of [['addEventListener', 1], ['removeEventListener', -1]]) { const f = EventTarget.prototype[k]; EventTarget.prototype[k] = function (...a) { P.listeners += d; return f.apply(this, a); }; }
  const seen = new WeakSet(), gc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (t, ...a) { if (window.__noGL && /webgl/.test(t)) return null; const c = gc.call(this, t, ...a); if (c && /webgl/.test(t) && !seen.has(c)) { seen.add(c); P.gl++; } return c; };
  const raf = window.requestAnimationFrame; window.requestAnimationFrame = f => { P.raf++; return raf.call(window, f); };
};

const wait = (p, fn, arg, ms) => p.waitForFunction(fn, arg, { timeout: ms || 15000 });
const at = (p, [x, y]) => p.evaluate(([x, y]) => { const b = document.getElementById('stage').getBoundingClientRect(), s = Math.min(b.width / 1280, b.height / 720); return [b.left + b.width / 2 + (x - 640) * s, b.top + b.height / 2 + (y - 360) * s]; }, [x, y]);
const lane = (p, id, k, n) => p.evaluate(([id, k, n]) => T_.lane(RG.game, id, k, n), [id, k === undefined ? 1 : k, n || 3]);
const sideways = (p, id) => p.evaluate(id => T_.sideways(RG.game, id), id);
async function drag(p, a, b, up, steps) {
  await p.mouse.move(...await at(p, a)); await p.waitForTimeout(110); await p.mouse.down();
  await p.mouse.move(...await at(p, b), { steps: steps || 14 });
  await p.waitForTimeout(90); if (up !== false) await p.mouse.up();
}
const smooth = async (p, id, up) => drag(p, ...await lane(p, id), up);
const go = async p => { await p.click('#go'); await wait(p, () => RG.game.state === 'play'); };
const shot = (p, n) => p.screenshot({ path: path.join(out, 'page-' + n + '.png') });
const treat = async (p, k) => { if (await p.evaluate(() => RG.game.hand.mode !== 'treat')) await p.keyboard.press('Space'); await p.keyboard.down(k); };

const T = {
  async '开局、刷毛、左手、静音、重开'(p) {
    await shot(p, 'menu'); await go(p);
    assert.equal(await p.evaluate(() => RG.game.audio.ctx.state), 'running');
    await smooth(p, 'right'); await wait(p, () => RG.game.stats.pops === 1);
    await p.keyboard.down('d'); await p.waitForTimeout(300);
    assert(await p.locator('[data-key="D"].on').count());
    await p.keyboard.press('Space'); await wait(p, () => RG.game.cat.telegraphing); await p.waitForTimeout(250); await shot(p, 'telegraph');
    await wait(p, () => RG.game.cat.facing === 1);
    assert.equal(await p.getAttribute('#hand-mode', 'data-mode'), 'treat');
    await p.keyboard.up('d'); await wait(p, () => RG.game.cat.facing === -1);
    await p.keyboard.press('m'); assert.equal(await p.getAttribute('#mute', 'aria-pressed'), 'true');
    await p.keyboard.press('m'); assert.equal(await p.getAttribute('#mute', 'aria-pressed'), 'false');
    assert.equal(await p.evaluate(() => scrollY + document.documentElement.scrollHeight - innerHeight), 0);
    await p.keyboard.press('r'); await wait(p, () => RG.game.stats.time < 1 && RG.game.stats.pops === 0);
  },
  async '移出、取消、失焦都按抬手结算，不卡键'(p) {
    await go(p); await smooth(p, 'right', false); assert(await p.evaluate(() => RG.game.comb.down));
    await p.evaluate(() => dispatchEvent(new PointerEvent('pointermove', { clientX: -5, clientY: 300, buttons: 1, isPrimary: true })));
    await wait(p, () => !RG.game.comb.down && RG.game.stats.pops === 1); await p.mouse.up();
    await smooth(p, 'right', false); await p.evaluate(() => dispatchEvent(new PointerEvent('pointercancel'))); await wait(p, () => !RG.game.comb.down); await p.mouse.up();
    await p.keyboard.down('a'); await smooth(p, 'right', false); await p.evaluate(() => dispatchEvent(new Event('blur')));
    await wait(p, () => !RG.game.comb.down && !RG.game.input.dirs.length); await p.mouse.up(); await p.keyboard.up('a');
  },
  async '相机、网格与拾取三方一致'(p) {
    await go(p); await p.waitForTimeout(300);
    const r = await p.evaluate(() => {
      const v = RG.view, R = RG.Rig, V3 = THREE.Vector3; RG.game.update = () => {}; let worst = 0;
      v.render(RG.game, 0);
      // 1) THREE 相机的真实投影 vs 逻辑投影
      for (let i = 0; i < 300; i++) {
        const w = [Math.random() * 8 - 4, Math.random() * 4, Math.random() * 5 - 2], q = new V3(...w).project(v.camera), s = v.scale, a = R.project(w);
        const x = ((q.x + 1) / 2 * innerWidth - innerWidth / 2) / s + 640, y = ((1 - q.y) / 2 * innerHeight - innerHeight / 2) / s + 360;
        worst = Math.max(worst, Math.hypot(x - a[0], y - a[1]));
      }
      // 2) 实际渲染出来的躯干 / 头网格轮廓 vs 拾取结果，逐点比对
      const out = { worst }, cat = v.cat, gl = v.gl.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, keep = [];
      const hide = o => { keep.push([o, o.visible]); o.visible = false; };
      // 躯干涂红，其余一切实体（头、耳、尾芯、腿、爪）涂蓝；只隐藏绒毛和贴在脸上的小件
      hide(v.room); hide(v.props.root); hide(cat.tailFur.mesh); cat.torso.children.slice(1).forEach(hide);
      cat.head.children.slice(1).forEach(o => { if (!cat.ears.includes(o)) hide(o); });
      const red = new THREE.MeshBasicMaterial({ color: '#ff0000' }), blue = new THREE.MeshBasicMaterial({ color: '#0000ff' }), swap = [[cat.torso.children[0], red], [cat.head.children[0], blue], [cat.ears[0], blue], [cat.ears[1], blue], [cat.tailCore, blue], [cat.legs, blue], [cat.paws, blue]].map(([o, m]) => { const was = o.material; o.material = m; return [o, was]; });
      const px = new Uint8Array(W * H * 4), look = v.look(RG.game.cat);
      const C = { side: {}, up: { up: 1 }, crouch: { crouch: 1, ears: 1 }, angry: { ears: 2 }, belly: { bellyT: 1 }, midbelly: { bellyT: 0.5 }, midturn: { mid: 1 }, stand: { stand: 1, walk: 1 } };
      for (const [name, c] of Object.entries(C)) for (const turn of c.mid ? [0.1] : [-1, 1]) {
        const rig = R.solvePose(Object.assign({}, R.REST, { yaw: { x: turn * 0.44 }, turn }, c)); cat.apply(rig, look); hide(cat.hat);
        v.gl.render(v.scene, v.camera); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const seen = (x, y) => { const s = v.scale * v.dpr, X = Math.round(W / 2 + (x - 640) * s), Y = Math.round(H / 2 - (y - 360) * s), i = (Y * W + X) * 4; return px[i] > 200 && px[i + 2] < 60 ? 'torso' : px[i + 2] > 200 && px[i] < 60 ? 'solid' : null; };
        let n = 0, through = 0, blocked = 0; const E = [[-4, 0], [4, 0], [0, -4], [0, 4]];
        for (let x = 100; x < 1180; x += 5) for (let y = 40; y < 700; y += 5) {
          const a = seen(x, y); if (!a || E.some(d => seen(x + d[0], y + d[1]) !== a)) continue; // 只看离轮廓 4px 以上的点
          const h = R.pick(rig, x, y), t = h && h.part === 'torso'; n++;
          if (a === 'solid' && t) through++; if (a === 'torso' && !t) blocked++;
        }
        out[name + turn] = [through, blocked, n];
      }
      swap.forEach(([o, m]) => (o.material = m)); red.dispose(); blue.dispose(); keep.forEach(([o, s]) => (o.visible = s)); return out;
    });
    console.log('     ', JSON.stringify(r));
    assert(r.worst < 0.5); delete r.worst; for (const k in r) assert(r[k][2] > 1500 && r[k][0] / r[k][2] < 0.002 && r[k][1] / r[k][2] < 0.01, `${k} 穿透/误挡/总数 ${r[k]}`);
  },
  async '梳齿、指针、压毛点重合'(p) {
    await go(p); const [a, b] = await lane(p, 'right'), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    await p.mouse.move(...await at(p, a)); await p.waitForTimeout(150); await p.mouse.down(); await p.mouse.move(...await at(p, m), { steps: 10 }); await p.waitForTimeout(600);
    const r = await p.evaluate(m => {
      const g = RG.game, t = new THREE.Vector3().setFromMatrixPosition(RG.view.props.comb.matrix), s = RG.Rig.project([t.x, t.y, t.z]);
      let best = null; for (const z of g.cat.activeZones()) for (const f of z.tufts) if (!best || f.press > best.press) best = f; const q = T_.onScreen(g, best);
      return { comb: Math.hypot(s[0] - m[0], s[1] - m[1]), press: Math.hypot(q[0] - m[0], q[1] - m[1]), v: best.press };
    }, m);
    await p.mouse.up(); assert(r.comb < 6 && r.press < 30 && r.v > 0.6, JSON.stringify(r));
  },
  async '输：发型照、HUD 与结算一致、按 R 重开'(p) {
    await go(p);
    await p.evaluate(() => { RG.game.cat.zones.right.tufts.forEach(t => (t.g = t.p[0] < 0.4 ? 1 : 0)); RG.game.cat.patience = 0.01; });
    await wait(p, () => RG.game.comb.gone); await p.waitForTimeout(150); await shot(p, 'slap');
    // 逐个 rAF 统计整帧（所有相机、含阴影）的绘制量，直到结算卡亮出来
    await p.evaluate(() => {
      const v = RG.view, i = v.gl.info.render, rd = v.gl.render, F = window.__frames = []; let cur = [0, 0, 0];
      v.gl.render = function (...a) { const c = i.calls, t = i.triangles; rd.apply(this, a); cur[0]++; cur[1] += i.calls - c; cur[2] += i.triangles - t; };
      requestAnimationFrame(function k() { F.push(cur); cur = [0, 0, 0]; if (F.length < 2000) requestAnimationFrame(k); });
    });
    await p.waitForSelector('#result:not([hidden])'); await p.waitForTimeout(500); await shot(p, 'lose');
    const F = await p.evaluate(() => __frames), ph = F.filter(f => f[0] > 1); console.log('      拍照帧 [渲染次数, calls, tris]', JSON.stringify(ph));
    assert.equal(ph.length, 2, '两张照分两帧'); assert(F.every(f => f[0] <= 2 && f[1] <= 60 && f[2] <= 5e5), '单帧预算');
    assert.equal(await p.textContent('#r-stats dd'), await p.textContent('#total'));
    // 两张照片都有内容，且右照与左照的水平镜像明显不同：证明不是一张图翻转
    const [n1, n2, diff] = await p.evaluate(() => {
      const [x, y] = ['photo-r', 'photo-l'].map(id => { const c = document.getElementById(id), k = document.createElement('canvas'); k.width = c.width; k.height = c.height; const q = k.getContext('2d', { willReadFrequently: true }); q.drawImage(c, 0, 0); return q.getImageData(0, 0, k.width, k.height); });
      const kinds = d => { const s = new Set(); for (let i = 0; i < d.length; i += 44) s.add(d[i] >> 4 << 8 | d[i + 1] >> 4 << 4 | d[i + 2] >> 4); return s.size; }, W = x.width, H = x.height; let n = 0;
      for (let j = 0; j < H; j += 2) for (let i = 0; i < W; i += 2) { const p = (j * W + i) * 4, q = (j * W + W - 1 - i) * 4; if (Math.abs(x.data[p] - y.data[q]) + Math.abs(x.data[p + 1] - y.data[q + 1]) + Math.abs(x.data[p + 2] - y.data[q + 2]) > 60) n++; }
      return [kinds(x.data), kinds(y.data), n / (W * H / 4)];
    });
    assert(n1 > 60 && n2 > 60, '照片不是空白 ' + n1 + ' ' + n2);
    assert(diff > 0.05, 'diff ' + diff);
    await p.keyboard.press('r'); await wait(p, () => RG.game.state === 'play'); assert(await p.locator('#result').isHidden());
    // 只拍了一张就重开：不残留，下一局照常拍满两张
    const n = await p.evaluate(async () => {
      const f = () => new Promise(r => requestAnimationFrame(r)), g = RG.game, el = document.getElementById('result'), v = RG.view, po = v.portrait; let n = 0; v.portrait = function (...a) { n++; return po.apply(this, a); };
      const lose = async () => { g.cat.patience = 0.001; for (let i = 0; i < 9 && g.state !== 'lose'; i++) await f(); g.stateT = 3.8; };
      await lose(); for (let i = 0; i < 9 && !n; i++) await f(); const one = n; document.getElementById('restart').click(); await f(); await f(); const clean = el.hidden && !el.classList.contains('prep') && g.state === 'play' && n === one;
      await lose(); for (let i = 0; i < 9 && !(!el.hidden && !el.classList.contains('prep')); i++) await f(); v.portrait = po; return [one, clean, n];
    });
    assert.deepEqual(n, [1, true, 3]);
  },
  async '手感模式：转身保持、弄乱、刷完自动复乱'(p) {
    await p.click('#mode-feel'); await wait(p, () => RG.game.mode === 'feel' && RG.game.state === 'play');
    await p.click('#turn'); await wait(p, () => RG.game.cat.facing === 1 && !RG.game.cat.tr);
    await smooth(p, 'left'); await wait(p, () => RG.game.stats.pops === 1); await shot(p, 'feel');
    for (let i = 0; i < 40 && !await p.evaluate(() => !!RG.game.remess); i++) await drag(p, ...await lane(p, 'left', i % 6, 6), true, 8);
    await wait(p, () => RG.game.cat.zones.left.done); await wait(p, () => !RG.game.cat.zones.left.done && RG.zoneClean(RG.game.cat.zones.left) < 0.1);
    assert(await p.evaluate(() => RG.game.cat.facing === 1 && RG.game.cat.patience === 100));
    await smooth(p, 'left'); await p.click('#mess'); assert(await p.evaluate(() => RG.zoneClean(RG.game.cat.zones.left) === 0));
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
  async 'WebGL 不可用：有说明、可重试'(p, o) {
    await p.addInitScript(() => { window.__noGL = true; }); await p.reload();
    await p.waitForSelector('#veil:not([hidden])'); assert(/WebGL/.test(await p.textContent('#veil-text'))); await shot(p, 'nogl');
    await p.click('#veil-retry'); assert(await p.isVisible('#veil'));
    await p.evaluate(() => { window.__noGL = false; }); await p.click('#veil-retry'); await wait(p, () => document.getElementById('veil').hidden); await p.evaluate(laneInit, laneSrc);
    await go(p); await smooth(p, 'right'); await wait(p, () => RG.game.stats.pops === 1); o.errs.length = 0;
  },
  async '上下文丢失：暂停、恢复、救不回来时重试，进度不丢'(p, o) {
    await go(p); await smooth(p, 'right'); await wait(p, () => RG.game.stats.pops === 1);
    const before = await p.evaluate(() => RG.game.cat.progress());
    await p.evaluate(() => { window.__ext = RG.view.gl.getContext().getExtension('WEBGL_lose_context'); __ext.loseContext(); });
    await p.waitForSelector('#veil:not([hidden])'); const t0 = await p.evaluate(() => RG.game.stats.time); await p.waitForTimeout(400);
    assert.equal(await p.evaluate(() => RG.game.stats.time), t0); assert(await p.isHidden('#veil-retry'));
    // 没有画面期间：任何按键、底层按钮都动不了本局
    for (const k of ['Space', 'd', 'r', 'm', 'Enter']) await p.keyboard.press(k); await p.keyboard.down('a');
    await p.evaluate(() => { for (const id of ['restart', 'mode-feel', 'mute']) document.getElementById(id).click(); });
    assert.deepEqual(await p.evaluate(() => [RG.game.stats.time, RG.game.cat.progress(), RG.game.mode, RG.game.hand.mode, RG.game.input.dirs.length, RG.game.audio.muted, RG.game.audio.ctx.state]), [t0, before, 'full', 'scratch', 0, false, 'suspended']);
    await p.evaluate(() => __ext.restoreContext()); await wait(p, () => document.getElementById('veil').hidden); await p.keyboard.up('a'); await p.waitForTimeout(300); await shot(p, 'restored'); assert.equal(await p.evaluate(() => RG.game.audio.ctx.state), 'running');
    assert(await colours(p) > 200, '恢复后有画面'); assert.equal(await p.evaluate(() => RG.game.cat.progress()), before);
    // 拖刷途中、静音状态下再丢一次：持续音立刻归零，静音设置保留
    await p.keyboard.press('m'); const [q0, q1] = await lane(p, 'right', 2, 6); await p.mouse.move(...await at(p, q0)); await p.waitForTimeout(80); await p.mouse.down(); await p.mouse.move(...await at(p, q1), { steps: 10 });
    await p.evaluate(() => { window.__old = RG.view; RG.view.gl.getContext().getExtension('WEBGL_lose_context').loseContext(); });
    await p.waitForSelector('#veil:not([hidden])'); await p.waitForTimeout(500); await p.mouse.up();
    assert.deepEqual(await p.evaluate(() => { const a = RG.game.audio; return [a.ctx.state, RG.game.comb.down, a.muted]; }), ['suspended', false, true]);
    const pops = await p.evaluate(() => RG.game.stats.pops);
    await p.waitForSelector('#veil-retry:not([hidden])', { timeout: 9000 }); await p.click('#veil-retry'); await wait(p, () => document.getElementById('veil').hidden);
    const raf = await p.evaluate(() => new Promise(f => { const a = __probe.raf; let n = 0; (function k() { if (++n > 30) f((__probe.raf - a) / 30); else requestAnimationFrame(k); })(); }));
    assert(raf < 2.2, '只有一个主循环，实际 ' + raf);
    assert(await p.evaluate(() => __old !== RG.view && __old.dead) && await colours(p) > 200); await smooth(p, 'right'); await wait(p, n => RG.game.stats.pops > n, pops);
    await p.waitForTimeout(400); // 抬手后刷声自然收尾；呼噜由心情决定，不在此断言
    const au = await p.evaluate(() => { const a = RG.game.audio; return { state: a.ctx.state, muted: a.muted, brush: Math.max(a.shG.gain.value, a.shG2.gain.value, a.raG.gain.value) }; });
    assert(au.state === 'running' && au.muted && au.brush < 0.01, JSON.stringify(au));
    assert(await p.evaluate(() => RG.game.cat.progress()) > before); o.errs = o.errs.filter(e => !/context/i.test(e));
  },
  async '20 轮重开 / 切模式 / 拍照：资源不增长'(p) {
    await go(p); await p.waitForTimeout(300);
    const read = () => p.evaluate(() => { const i = RG.view.gl.info; return { geo: i.memory.geometries, tex: i.memory.textures, prog: i.programs.length, listeners: __probe.listeners, gl: __probe.gl, nodes: document.querySelectorAll('*').length }; });
    const round = () => p.evaluate(async () => {
      const f = () => new Promise(r => requestAnimationFrame(r)), g = RG.game, $ = id => document.getElementById(id);
      $('mode-feel').click(); await f(); $('turn').click(); await f(); $('mode-full').click(); await f(); $('restart').click(); await f();
      g.fx.text('唔…', 400, 300, '#fff', 30); g.fx.text('嘶——！', 400, 300, '#fff', 30); g.fx.text('啪！', 400, 300, '#fff', 30); g.fx.spark(500, 300, 10, 200); g.fx.heart(500, 300); g.fx.popBurst(500, 300, 1); await f();
      for (const m of ['smile', 'bliss', 'flat', 'frown', 'hiss', 'lick']) { RG.view.cat.mouth.geometry = RG.view.cat.mouths[m]; RG.view.gl.render(RG.view.scene, RG.view.camera); }
      g.cat.patience = 0.001; await f(); await f(); g.stateT = 3.8; for (let i = 0; i < 6 && !$('result').checkVisibility({ visibilityProperty: true }); i++) await f(); if ($('result').hidden || $('result').classList.contains('prep')) throw new Error('no result'); $('again').click(); await f();
    });
    await round(); await round(); const a = await read(); for (let i = 0; i < 20; i++) await round(); const b = await read();
    console.log('     ', JSON.stringify(b)); assert.deepEqual(b, a); assert.equal(b.gl, 1);
  }
};

const laneInit = src => { window.T_ = (0, eval)('(' + src + ')')(RG); };
// 截图里的颜色种类：判断画面是不是真的画出来了
async function colours(p) {
  const b64 = (await p.screenshot()).toString('base64');
  return p.evaluate(async b => { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data, s = new Set(); for (let k = 0; k < d.length; k += 28) s.add(d[k] >> 3 << 10 | d[k + 1] >> 3 << 5 | d[k + 2] >> 3); return s.size; }, b64);
}

for (const [face, side] of [['a', 'right'], ['d', 'left']]) T['顺逆横矩阵 · 头朝' + (face === 'a' ? '左' : '右')] = async p => {
  await go(p);
  for (const [id, k] of [[side, null], ['ruff', 'w'], ['belly', 's']]) for (const how of ['smooth', 'reverse', 'side']) {
    await p.keyboard.press('r'); await wait(p, () => RG.game.stats.time < 0.5); await p.evaluate(() => { RG.game.cat.wantT = 99; });
    await treat(p, face); await wait(p, f => RG.game.cat.facing === f && !RG.game.cat.tr, face === 'a' ? -1 : 1); if (k) { await p.keyboard.up(face); await p.keyboard.down(k); }
    await wait(p, id => RG.game.cat.activeZones()[0].id === id && !RG.game.cat.tr, id); await p.waitForTimeout(350);
    await p.evaluate(() => { const g = RG.game, f = g.slideStep; window.__k = {}; g.slideStep = function (...a) { f.apply(this, a); __k[this.kind] = (__k[this.kind] || 0) + 1; }; });
    let [a, b] = how === 'side' ? await sideways(p, id) : await lane(p, id); if (how === 'reverse') [a, b] = [b, a];
    await drag(p, a, b); const n = await p.evaluate(() => { delete RG.game.slideStep; return __k; }); await p.keyboard.up(face); if (k) await p.keyboard.up(k);
    const other = how === 'smooth' ? n.reverse : how === 'reverse' ? n.smooth : (n.smooth || 0) + (n.reverse || 0);
    assert((n[how] || 0) >= 4 && !other, [face, id, how, JSON.stringify(n)].join(' '));
  }
};

// 只用真实鼠标键盘打完整局；只读状态，不写入
T['完整一局 · 胜（纯鼠键，不注入）'] = async p => {
  await go(p); const N = { right: 6, left: 6, ruff: 4, belly: 5 }; let row = 0, held = null, soothe = false;
  const hold = async (mode, k) => { const s = await p.evaluate(() => RG.game.hand.mode); if (s !== mode) await p.keyboard.press('Space'); if (held !== k) { if (held) await p.keyboard.up(held); await p.keyboard.down(k); held = k; } };
  for (let i = 0; i < 200; i++) {
    const s = await p.evaluate(() => { const g = RG.game, z = g.cat.zones; return { st: g.state, p: g.cat.patience, want: g.cat.want.toLowerCase(), pend: g.winPending, tr: !!g.cat.tr, done: Object.fromEntries(RG.ZONES.map(i => [i, z[i].done])), on: g.cat.activeZones().map(z => z.id) }; });
    if (s.st !== 'play') break; if (s.pend) { await p.waitForTimeout(80); continue; }
    if (s.p < 48) soothe = true; else if (s.p > 82) soothe = false;
    const goal = !s.done.right ? null : !s.done.left ? 'd' : !s.done.ruff ? 'w' : 's';
    if (goal && !soothe) await hold('treat', goal); else await hold('scratch', s.want);
    const id = s.on.find(i => !s.done[i]); if (!id || s.tr) { await p.waitForTimeout(90); continue; }
    if (goal && !soothe && id === 'right') continue;
    const [a, b] = await lane(p, id, row++ % N[id], N[id]);
    await p.mouse.move(...await at(p, a)); await p.waitForTimeout(70); await p.mouse.down(); await p.mouse.move(...await at(p, b), { steps: 12 }); await p.waitForTimeout(60); await p.mouse.up();
  }
  if (held) await p.keyboard.up(held);
  await wait(p, () => RG.game.state === 'win'); await p.waitForSelector('#result:not([hidden])'); await p.waitForTimeout(500); await shot(p, 'win');
  const r = await p.evaluate(() => ({ hat: RG.game.cat.hat, total: document.getElementById('total').textContent, t: RG.game.stats.time, pops: RG.game.stats.pops })); console.log('     ', JSON.stringify(r));
  assert(r.hat > 0.9 && r.total === '100%'); assert.equal(await p.locator('#r-stats dd').count(), 3);
  await p.click('#again'); await wait(p, () => RG.game.state === 'play' && RG.game.cat.cloud === 0 && RG.game.cat.hat === 0);
};
T['完整一局 · 负（纯鼠键，不注入）'] = async p => {
  await go(p); await smooth(p, 'right'); await smooth(p, 'right');
  for (let i = 0; i < 60 && await p.evaluate(() => RG.game.state === 'play'); i++) { const [a, b] = await lane(p, 'right', i % 3, 3); await drag(p, b, a); }
  await p.waitForSelector('#result:not([hidden])'); await p.waitForTimeout(400); await shot(p, 'lose-real');
  assert.equal(await p.textContent('#r-stats dd'), await p.textContent('#total')); assert(await p.evaluate(() => RG.game.stats.slips > 0 && !RG.game.result.win));
};
for (const [w, h] of [[1920, 1080], [1280, 720], [1024, 768], [1366, 620]]) for (const dpr of [1, 1.5, 2]) {
  const fn = T[`窗口 ${w}x${h} @${dpr}`] = async p => {
    const box = await p.locator('#start').boundingBox(); assert(box.x >= 0 && box.y >= 0 && box.y + box.height <= h, JSON.stringify(box));
    await go(p); await p.waitForTimeout(250); assert.deepEqual(await p.evaluate(() => [RG.view.cv.width, RG.view.cv.height].map(v => Math.round(v / RG.view.dpr))), [w, h]);
    const [a, b] = await lane(p, 'right'), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; await p.mouse.move(...await at(p, m)); await p.waitForTimeout(80);
    const q = await p.evaluate(() => [RG.game.input.x, RG.game.input.y]); assert(Math.hypot(q[0] - m[0], q[1] - m[1]) < 1.5, '指针换算 ' + q);
    await smooth(p, 'right'); await wait(p, () => RG.game.stats.pops === 1); await shot(p, `${w}@${dpr}`); assert(await colours(p) > 200);
  };
  fn.ctx = { viewport: { width: w, height: h }, deviceScaleFactor: dpr };
}
T['file:// 双击打开，断网冷启'] = async p => {
  await p.goto(pathToFileURL(path.join(root, 'index.html')).href); await p.evaluate(laneInit, laneSrc); await go(p); await smooth(p, 'right'); await wait(p, () => RG.game.stats.pops === 1); assert(await colours(p) > 200);
};
T['file:// 双击打开，断网冷启'].ctx = { offline: true };

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port, b = await launch();
  let bad = 0; const list = Object.entries(T).filter(([n]) => !process.argv[2] || n.includes(process.argv[2]));
  const queue = list.sort(([a], [c]) => /完整|矩阵/.test(c) - /完整|矩阵/.test(a)); // 长的先跑
  const worker = async () => {
    for (let job; (job = queue.shift());) {
      const [name, fn] = job, c = await b.newContext(Object.assign({ viewport: { width: 1280, height: 720 } }, fn.ctx)), p = await c.newPage(), o = { errs: [] }, t0 = Date.now();
      p.on('console', m => /error|warning/.test(m.type()) && !/GPU stall due to ReadPixels/.test(m.text()) && o.errs.push(m.text().slice(0, 400))); p.on('pageerror', e => o.errs.push(e.stack));
      p.on('request', q => { if (!/^(data|file):/.test(q.url()) && !q.url().startsWith(origin + BASE)) o.errs.push('外部请求 ' + q.url()); });
      p.on('response', r => r.status() >= 400 && o.errs.push(r.status() + ' ' + r.url()));
      try { await p.addInitScript(probe); if (!(fn.ctx && fn.ctx.offline)) { await p.goto(origin + BASE); await p.evaluate(laneInit, laneSrc); } await fn(p, o); assert.deepEqual(o.errs, []); console.log(`ok   ${name}  ${((Date.now() - t0) / 1000).toFixed(1)}s`); }
      catch (e) { bad++; console.log('FAIL ' + name + '\n     ' + (e.stack || e).split('\n').slice(0, 6).join('\n     ') + '\n     ' + o.errs.join('\n     ')); await shot(p, 'FAIL').catch(() => {}); }
      await c.close();
    }
  };
  await Promise.all(Array.from({ length: +process.env.RG_JOBS || 4 }, worker)); // 默认 4 路并行，不压垮机器
  await b.close(); server.close(); console.log(bad ? bad + ' 项失败' : '全部通过'); process.exit(bad ? 1 : 0);
})();
