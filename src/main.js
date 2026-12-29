/* 启动、输入绑定、HUD。唯一接触 DOM 的文件。 */
(function (RG) {
  'use strict';
  const $ = id => document.getElementById(id), body = document.body, C = RG.CFG;
  const audio = new RG.Audio(), game = new RG.Game(audio);
  RG.game = game; // 方便在控制台调参：RG.CFG / RG.game

  // ── WebGL 生命周期 ────────────────────────────
  // paused：没有可用画面时逻辑与计时都停住。旧 renderer 丢弃后，它的监听与回调全部失效
  let view = null, paused = true, giveUp = 0;
  // 停：结算抬手、清按键、掐断持续音并挂起音频，底层界面不可操作。续：页面可见才恢复声音，静音设置不变
  function pause(on) {
    if (on && !paused) { game.releaseAll(); keyEls.Space.classList.remove('on'); audio.hush(); }
    paused = on;
    for (const el of document.querySelectorAll('.top, .keys, #start, #result')) el.inert = on;
    audio.sleep(on || document.hidden);
  }
  function veil(title, text, retry) {
    $('veil').hidden = !title; if (!title) return;
    $('veil-title').textContent = title; $('veil-text').textContent = text; $('veil-retry').hidden = !retry; if (retry) $('veil-retry').focus();
  }
  function boot() {
    clearTimeout(giveUp);
    if (view) { // 上下文救不回来时换一块新画布；本局进度在 game 里，不受影响
      const old = view; old.dispose();
      const cv = document.createElement('canvas'); cv.id = 'stage'; cv.setAttribute('aria-label', old.cv.getAttribute('aria-label')); old.cv.replaceWith(cv); view = null;
    }
    try {
      view = RG.view = new RG.Renderer($('stage'), {
        lost() { pause(true); veil('画面恢复中…', '显卡暂时断开了，本局进度已保留', false); clearTimeout(giveUp); giveUp = setTimeout(() => veil('画面没能自动恢复', '点一下重新连接，本局进度还在', true), 5000); },
        restored() { clearTimeout(giveUp); pause(false); veil(); }
      });
      view.cv.addEventListener('pointerdown', down); view.cv.addEventListener('contextmenu', e => e.preventDefault());
      fit(); view.warmup(); pause(false); veil();
    } catch (e) {
      pause(true);
      veil('这里没能打开 3D 画面', '游戏需要 WebGL 2。请在浏览器设置里开启“硬件加速”，或换用新版 Chrome / Edge / Firefox，然后重试', true);
    }
  }
  const fit = () => view && view.resize(innerWidth, innerHeight, devicePixelRatio);

  // ── HUD 节点 ──────────────────────────────────
  const zoneEls = {};
  for (const id of RG.ZONES) {
    const el = document.createElement('div');
    el.className = 'zone' + (id === 'ruff' || id === 'belly' ? ' full-only' : '');
    el.innerHTML = '<span></span><div><i></i></div>';
    el.firstChild.textContent = RG.ZONE_NAMES[id];
    $('zones').append(el);
    zoneEls[id] = { el, fill: el.querySelector('i') };
  }
  const keyEls = {};
  document.querySelectorAll('[data-key]').forEach(e => (keyEls[e.dataset.key] = e));

  // ── 流程 ──────────────────────────────────────
  let shown = false, shots = 0; // shots：失败后已拍好的发型照张数
  function begin() { audio.unlock(); $('start').hidden = true; hideResult(); game.start(); }
  function hideResult() { $('result').hidden = true; $('result').classList.remove('prep'); shown = false; shots = 0; }
  function setMode(m) {
    audio.unlock();
    if (game.mode === m && game.state !== 'menu') return;
    $('start').hidden = true; hideResult();
    game.setMode(m); body.dataset.mode = m;
    $('mode-full').setAttribute('aria-pressed', m === 'full');
    $('mode-feel').setAttribute('aria-pressed', m === 'feel');
  }
  function toggleMute() {
    audio.unlock(); audio.setMuted(!audio.muted);
    $('mute').setAttribute('aria-pressed', audio.muted);
    $('mute-label').textContent = audio.muted ? '已静音' : '音效开';
  }

  function onClick(id, fn) {
    $(id).addEventListener('click', e => { e.currentTarget.blur(); if (!paused || id === 'veil-retry') fn(); }); // 失焦，避免 Space 误触按钮
  }
  onClick('go', begin); onClick('again', begin); onClick('restart', begin);
  onClick('mute', toggleMute);
  onClick('mode-full', () => setMode('full')); onClick('mode-feel', () => setMode('feel'));
  onClick('turn', () => game.turnCat()); onClick('mess', () => game.messAll());

  // ── 鼠标 ──────────────────────────────────────
  const move = e => { if (view) game.pointer(...view.toWorld(e.clientX, e.clientY)); };
  function down(e) {
    if (paused) return;
    audio.unlock();
    if (e.button !== 0 || !e.isPrimary) return;
    e.preventDefault(); move(e); game.press();
  }
  addEventListener('pointermove', e => {
    if (!e.isPrimary) return;
    move(e);
    if (!game.comb.down) return;
    // 移出画布 / 在窗外松了键：立即按抬手结算，不会“粘住”
    const out = e.clientX < 0 || e.clientY < 0 || e.clientX >= innerWidth || e.clientY >= innerHeight;
    if (out || !(e.buttons & 1)) game.release();
  });
  addEventListener('pointerup', e => { if (e.isPrimary && e.button === 0) { move(e); game.release(); } });
  addEventListener('pointercancel', () => game.release());
  document.documentElement.addEventListener('mouseleave', () => game.release());
  onClick('veil-retry', boot);

  // ── 键盘：用 e.code，中文输入法开着也能玩 ───────
  const DIRKEY = { KeyW: 'W', KeyA: 'A', KeyS: 'S', KeyD: 'D' };
  addEventListener('keydown', e => {
    if (paused || e.ctrlKey || e.metaKey || e.altKey) return; // 没有画面时只有“重试”按钮可用
    const onButton = e.target.tagName === 'BUTTON';
    if (e.code === 'Space') {
      if (onButton && game.state !== 'play') return; // 键盘用户仍可用空格点按钮
      e.preventDefault();
      if (e.repeat) return;
      audio.unlock(); keyEls.Space.classList.add('on');
      if (game.state === 'menu') begin(); else game.toggleHand();
    } else if (DIRKEY[e.code]) {
      e.preventDefault(); audio.unlock();
      if (!e.repeat) game.key(DIRKEY[e.code], true);
    } else if (e.repeat) return;
    else if (e.code === 'KeyR') begin();
    else if (e.code === 'KeyM') toggleMute();
    else if (e.code === 'Enter' && !onButton && (game.state === 'menu' || shown)) begin();
  });
  addEventListener('keyup', e => {
    if (e.code === 'Space') { if (game.state === 'play') e.preventDefault(); keyEls.Space.classList.remove('on'); }
    else if (DIRKEY[e.code]) game.key(DIRKEY[e.code], false);
  });
  addEventListener('blur', () => { game.releaseAll(); keyEls.Space.classList.remove('on'); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) game.releaseAll(); audio.sleep(document.hidden || paused); });

  // ── 新手提示：只在卡住时说一句，不剧透该挠哪边 ──
  const seen = {};
  let coachT = 0, telling = '';
  function coach(dt) {
    const el = $('coach'), cat = game.cat, z = cat.zones;
    coachT -= dt;
    if (telling === 'brush' && game.stats.pops > 0) coachT = Math.min(coachT, 0); // 学会了就立刻收起
    if (game.state !== 'play') { el.classList.remove('show'); coachT = 0; return; }
    if (coachT > 0) return;
    el.classList.remove('show'); telling = '';
    const say = (k, t, sec) => { seen[k] = true; telling = k; el.textContent = t; el.classList.add('show'); coachT = sec || 4.5; };
    if (!seen.brush && game.stats.pops === 0 && game.stats.time > 1.2) return say('brush', '按住左键，从猫头往尾巴刷，然后抬手！', 4);
    if (!seen.rev && game.stats.slips > 0) return say('rev', '刷反了！记住：从头往尾才是顺毛', 3.5);
    if (game.mode !== 'full') return;
    if (!seen.treat && z.right.done && cat.isHome && game.hand.mode === 'scratch') return say('treat', '这边梳好了！按 Space 换猫条，按住 D 勾它转身');
    if (!seen.scratch && cat.patience < 50) return say('scratch', game.hand.mode === 'treat' ? '它快没耐心了，按 Space 换回挠痒' : '看它把头往哪边拱，按住那个方向挠');
    if (!seen.front && z.right.done && z.left.done && !(z.ruff.done && z.belly.done)) return say('front', '还剩围脖和肚皮：猫条按 W 举高，耐心过线时按 S 压低', 5.5);
  }

  function hud() {
    const cat = game.cat, p = cat.patience / C.patience.max;
    body.dataset.state = game.state;
    const tr = cat.tr; body.dataset.pose = tr && tr.phase === 'move' ? tr.to.pose : cat.pose; // 抬头时 HUD 收窄，让出耳朵
    $('patience-fill').style.transform = 'scaleX(' + p.toFixed(3) + ')';
    $('patience').className = 'patience' + (p < 0.28 ? ' low' : p < 0.55 ? ' mid' : '');
    const total = game.total();
    $('total-fill').style.transform = 'scaleX(' + total.toFixed(3) + ')';
    $('total').textContent = Math.floor(total * 100) + '%';
    const on = cat.activeZones();
    for (const id of RG.ZONES) {
      const z = cat.zones[id], e = zoneEls[id];
      e.fill.style.transform = 'scaleX(' + Math.min(1, RG.zoneClean(z) / C.brush.zoneSnap).toFixed(3) + ')';
      e.el.classList.toggle('done', z.done); e.el.classList.toggle('on', on.includes(z));
    }
    for (const k of 'WASD') keyEls[k].classList.toggle('on', game.input.dirs.includes(k));
    $('hand-mode').dataset.mode = game.hand.mode;
    $('mouse-left').classList.toggle('on', game.comb.down);
  }

  const time = s => { const t = Math.floor(s * 10) / 10; return t < 60 ? t.toFixed(1) + ' 秒' : Math.floor(t / 60) + ' 分 ' + Math.floor(t % 60) + ' 秒'; };
  function loseLine(r) {
    if (r.progress > 0.85) return '就差最后几下……它顶着这个发型走了';
    const [a, b] = r.zones;
    if (Math.abs(a - b) > 0.5) return '一边丝滑，一边爆炸。它决定就这样出门';
    return r.progress < 0.25 ? '几乎没梳，但它的尊严已经用完了' : '新发型：狂野半成品。它看起来很骄傲';
  }
  function showResult() {
    shown = true;
    const r = game.result, el = $('result');
    el.className = 'card result ' + (r.win ? 'win' : 'lose');
    $('r-title').textContent = r.win ? '完美云朵大毛球！' : '猫不干了！';
    $('r-line').textContent = r.win ? '梳下来的毛，刚好织成一顶小帽' : loseLine(r);
    const rows = r.win
      ? [['用时', time(r.time)], ['逆毛失误', r.slips + ' 次'], ['啵', r.pops + ' 下']]
      : [['已梳顺', Math.floor(r.progress * 100) + '%'], ['逆毛失误', r.slips + ' 次'], ['坚持了', time(r.time)]];
    $('r-stats').replaceChildren(...rows.map(([k, v]) => {
      const d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = k; dd.textContent = v; d.append(dt, dd); return d;
    }));
    el.hidden = false;
  }
  // 两张照片分两帧拍，结算卡先隐身排版（照片要按真实尺寸拍），拍齐了再一起亮出来
  function shoot() {
    const el = $('result');
    if (!shots) { el.className = 'card result lose prep'; el.hidden = false; }
    view.portrait(game, $(shots ? 'photo-l' : 'photo-r'), shots ? 1 : -1); shots++;
  }

  // ── 主循环 ────────────────────────────────────
  addEventListener('resize', fit); boot();
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
    requestAnimationFrame(frame);
    if (paused) return;
    const n = Math.ceil(dt / 0.0175); // 掉帧时拆小步，手感不变
    for (let i = 0; i < n; i++) game.update(dt / n);
    const due = game.resultReady && !shown, photo = due && !game.result.win && shots < 2;
    if (photo) shoot();
    view.render(game, dt, photo); hud(); coach(dt);
    if (due && (game.result.win || shots === 2)) showResult();
  }
  requestAnimationFrame(frame);
})(globalThis.RG);
