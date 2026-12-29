/* 性能分段实测：1080p DPR1，真 GPU，单页独占。node tests/perf.js（约 40 秒，请勿与其他测试同时跑）
 * 每段记录帧间隔、CPU 提交、GPU 实测耗时、画质档变化、整机 CPU 占用；慢帧逐个列出当帧数据。
 * 每次结果（含异常的）都追加到 node_modules/.shots/perf-log.jsonl，不挑好的留。 */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { pathToFileURL } = require('url'), { launch } = require('./browser'), { helpers } = require('./shots');
(async () => {
  const b = await launch(), p = await b.newPage({ viewport: { width: 1920, height: 1080 } }), errs = [];
  p.on('pageerror', e => errs.push(e.message)); await p.goto(pathToFileURL(path.join(__dirname, '..', 'index.html')).href); await p.waitForFunction(() => RG.view);
  // 整机 CPU 占用，每 0.5 秒一个点（含本测试自身）
  const load = []; let prev = null; const tick = setInterval(() => { const c = os.cpus().reduce((a, x) => { const t = x.times; a[0] += t.idle; a[1] += t.idle + t.user + t.sys + t.irq; return a; }, [0, 0]); if (prev) load.push([Date.now(), Math.round(100 - 100 * (c[0] - prev[0]) / (c[1] - prev[1] || 1))]); prev = c; }, 500);
  const r = await p.evaluate(async src => {
    document.getElementById('go').click(); const H = (0, eval)('(' + src + ')')(), g = H.g, out = {}, gl = RG.view.gl.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'), tq = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    out.gpu = gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER); out.dpr = RG.view.dpr;
    const q = (a, k) => a.length ? +a.slice().sort((x, y) => x - y)[Math.floor(a.length * k)].toFixed(1) : null;
    // 一帧 = 相邻两次 rAF 之间的全部工作：主相机、照片相机、阴影都累加。间隔记到造成它的那一帧上
    const seg = async (name, sec, each) => {
      const v = RG.view, three = v.gl, info = three.info.render, draw = three.render, own = {}, st = v.setTier, fr = [], tiers = [[0, v.tier, v.dpr]], t0 = performance.now(), from = Date.now(), blank = () => ({ cpu: 0, gpu: 0, wait: 0, calls: 0, tris: 0, photo: 0 }); let last = 0, cur = blank(), pend = [];
      const poll = () => { pend = pend.filter(({ q: x, f }) => { if (!gl.getQueryParameter(x, gl.QUERY_RESULT_AVAILABLE)) return true; if (gl.getParameter(tq.GPU_DISJOINT_EXT)) f.gpu = NaN; else f.gpu += gl.getQueryParameter(x, gl.QUERY_RESULT) / 1e6; f.wait--; gl.deleteQuery(x); return false; }); };
      v.setTier = function (n) { st.call(this, n); tiers.push([+((performance.now() - t0) / 1000).toFixed(1), this.tier, this.dpr]); };
      three.render = function (...a) {
        const c = info.calls, t = info.triangles, x = tq && gl.createQuery(); if (x) gl.beginQuery(tq.TIME_ELAPSED_EXT, x);
        draw.apply(this, a); if (x) { gl.endQuery(tq.TIME_ELAPSED_EXT); pend.push({ q: x, f: cur }); cur.wait++; } cur.calls += info.calls - c; cur.tris += info.triangles - t;
      };
      for (const m of ['render', 'portrait']) { own[m] = v[m]; v[m] = function (...a) { const s = performance.now(); own[m].apply(this, a); cur.cpu += performance.now() - s; if (m === 'portrait') cur.photo++; }; }
      await new Promise(done => requestAnimationFrame(function k(t) { if (last) fr[fr.length - 1].iv = t - last; last = t; cur.at = (t - t0) / 1000; fr.push(cur); cur = blank(); if (tq) poll(); if (each) each((performance.now() - t0) / 1000); if (performance.now() - t0 > sec * 1000) done(); else requestAnimationFrame(k); }));
      three.render = draw; v.setTier = st; for (const m in own) delete v[m]; for (let i = 0; tq && pend.length && i < 20; i++) { await new Promise(f => setTimeout(f, 20)); poll(); }
      const all = fr.slice(1, -1), g = f => (tq && !f.wait && f.gpu === f.gpu ? f.gpu : null), iv = all.map(f => f.iv), cpu = all.map(f => f.cpu), gpu = all.map(g).filter(x => x != null), slow = all.filter(f => f.iv > 25);
      const one = f => [f.at.toFixed(1) + 's', Math.round(f.iv) + 'ms', 'cpu' + f.cpu.toFixed(1), 'gpu' + (g(f) == null ? '-' : g(f).toFixed(1))].concat(f.photo ? [f.calls + 'calls', f.tris + 'tris'] : []).join('/');
      out[name] = { frames: iv.length, p50: q(iv, 0.5), p95: q(iv, 0.95), max: +Math.max(...iv).toFixed(1), cpuP95: q(cpu, 0.95), gpuP50: q(gpu, 0.5), gpuP95: q(gpu, 0.95), calls: Math.max(...all.map(f => f.calls)), tris: Math.max(...all.map(f => f.tris)), tiers, from, to: Date.now(),
        slowN: slow.length, slowOwn: slow.filter(f => f.cpu > 12 || g(f) > 14).length, slow: slow.slice(0, 14).map(one).join(' '), photos: all.filter(f => f.photo).map(one) };
    };
    const again = () => document.getElementById('again').click(); // 走玩家真实的“再来一局”，结算卡状态才会复位
    await new Promise(f => setTimeout(f, 2500));
    // 对照：同一页面、同一循环，只是什么都不画。它若也掉帧，说明是机器上别的程序在抢 GPU
    RG.view.scene.visible = false; await seg('对照·空场景', 3); RG.view.scene.visible = true; await new Promise(f => setTimeout(f, 300));
    const [a, c] = H.span('right');
    await seg('连续刷毛', 7, t => { const k = (t * 2.2) % 1; g.cat.patience = 100; if (k < 0.75) { g.pointer(a[0] + (c[0] - a[0]) * k / 0.75, a[1] + (c[1] - a[1]) * k / 0.75); if (!g.comb.down) g.press(); } else if (g.comb.down) g.release(); });
    g.release(); await seg('转身翻肚', 7, t => { g.cat.patience = 100; H.treat('DSAW'[Math.floor(t / 1.2) % 4]); });
    g.start(); H.win(); await seg('胜利', 5); again(); H.sleek('right', p => p[0] < 0.4); g.cat.patience = 0.01; await seg('失败与双面照', 6);
    // 照片必须真的拍了、有内容、卡片真的亮着，否则这段成绩无效
    const kinds = id => { const c = document.getElementById(id), k = document.createElement('canvas'), s = new Set(); k.width = c.width; k.height = c.height; const x = k.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0); const d = x.getImageData(0, 0, k.width, k.height).data; for (let i = 0; i < d.length; i += 44) s.add(d[i] >> 4 << 8 | d[i + 1] >> 4 << 4 | d[i + 2] >> 4); return s.size; };
    out.album = { title: document.getElementById('r-title').textContent, visible: document.getElementById('result').checkVisibility({ visibilityProperty: true }), colours: [kinds('photo-r'), kinds('photo-l')] };
    RG.view.scene.visible = false; await seg('对照·空场景（尾）', 3); RG.view.scene.visible = true;
    const i = RG.view.gl.info; out.resources = { geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs.length }; return out;
  }, helpers.toString());
  clearInterval(tick); await b.close();
  for (const v of Object.values(r)) if (v.from) { const l = load.filter(x => x[0] >= v.from && x[0] <= v.to + 500).map(x => x[1]); v.sysCpu = l.length ? [Math.round(l.reduce((a, x) => a + x, 0) / l.length), Math.max(...l)] : null; delete v.from; delete v.to; }
  const dir = path.join(__dirname, '..', 'node_modules', '.shots'); fs.mkdirSync(dir, { recursive: true }); fs.appendFileSync(path.join(dir, 'perf-log.jsonl'), JSON.stringify(Object.assign({ at: new Date().toISOString() }, r)) + '\n');
  console.log(JSON.stringify(r, null, 1).replace(/\n {2,}/g, ' '));
  // slowOwn：当帧 CPU 提交 >12ms 或 GPU >14ms，算本页自己造成的慢帧；其余慢帧本页工作量不足以解释
  if (r['对照·空场景'].p95 >= 20 || r['对照·空场景（尾）'].p95 >= 20) console.log('注意：空场景也在掉帧，说明有外部负载；本次结果照记，仍按下面的门槛判定');
  const seg = Object.values(r).filter(v => v.p95), al = r.album, album = al.title === '猫不干了！' && al.visible && al.colours.every(n => n > 60) && r['失败与双面照'].photos.length === 2; if (!album) console.log('双面照没有真正拍到');
  const ok = album && !errs.length && seg.every(s => s.p95 < 33.3 && s.calls <= 60 && s.tris <= 5e5);
  console.log(errs.join('\n') + (ok ? '达标' : '未达标')); process.exit(ok ? 0 : 1);
})();
