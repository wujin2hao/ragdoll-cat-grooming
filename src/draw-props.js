/* 道具与场景：梳子、左手、猫条、编织篮、毛球、小帽、房间背景。 */
(function (RG) {
  'use strict';
  const U = RG.U, TAU = U.TAU, X = (RG.Props = {});

  const rr = (ctx, x, y, w, h, r) => {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  };

  X.fluff = function (ctx, x, y, r, rot, seed) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0);
    const n = Math.max(9, Math.min(20, (r / 3.4) | 0)), s = seed || 1;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, q = r * (0.80 + 0.09 * U.hash(i + s)), b = r * (0.24 + 0.09 * U.hash(i * 2 + s));
      ctx.moveTo(Math.cos(a) * q + b, Math.sin(a) * q); ctx.arc(Math.cos(a) * q, Math.sin(a) * q, b, 0, TAU);
    }
    ctx.strokeStyle = '#C6A27B'; ctx.lineWidth = Math.min(4, 1.5 + r * 0.05); ctx.stroke();
    ctx.fillStyle = '#FBEBD3'; ctx.fill();
    const g = ctx.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.75, '#FFF4E2'); g.addColorStop(1, '#F1DBBB');
    ctx.beginPath(); ctx.arc(0, 0, r * 0.92, 0, TAU); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(205,168,126,0.55)'; ctx.lineWidth = Math.max(1.2, r * 0.045); ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      const a = i * 2.2 + s, q = r * (0.15 + 0.5 * U.hash(i * 5 + s));
      ctx.beginPath(); ctx.arc(Math.cos(a) * q, Math.sin(a) * q, r * 0.24, a, a + 2.3); ctx.stroke();
    }
    ctx.restore();
  };

  X.comb = function (ctx, c, time) {
    const l = c.lift.x, press = U.clamp01(-l), hop = Math.max(0, l);
    const jx = c.jit ? Math.sin(time * 95) * 4.5 * c.jit : 0, jy = c.jit ? Math.cos(time * 83) * 3 * c.jit : 0;
    const h = c.gone ? 0 : U.lerp(24, 3, press) + hop * 26; // 离毛面的高度
    if (!c.gone) {
      ctx.fillStyle = 'rgba(80,45,30,' + U.lerp(0.13, 0.3, press) + ')';
      ctx.beginPath(); ctx.ellipse(c.x + h * 0.35, c.y + 10 + h * 0.4, 48, 14, 0, 0, TAU); ctx.fill();
    }
    ctx.save(); ctx.translate(c.x + jx, c.y - h + jy); ctx.rotate(c.tilt + (c.gone ? 0 : hop * 0.25)); ctx.scale(1 + press * 0.05, 1 - press * 0.1);
    if (c.load > 0.02) X.fluff(ctx, 0, 15, 11 + c.load * 25, c.load * 3, 5); // 随手滚起来的毛团，抬手就飞走
    ctx.strokeStyle = '#8D9AA6'; ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.beginPath();
    for (let i = -5; i <= 5; i++) { ctx.moveTo(i * 8.2, -2); ctx.lineTo(i * 8.6, 15 - press * 7); }
    ctx.stroke();
    ctx.save(); ctx.translate(22, -14); ctx.rotate(-0.62); // 手柄
    rr(ctx, 6, -13, 104, 26, 13); ctx.fillStyle = '#E8705A'; ctx.fill(); ctx.strokeStyle = '#8E3B2E'; ctx.lineWidth = 3.5; ctx.stroke();
    rr(ctx, 16, -8.5, 74, 6, 3); ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.fill();
    ctx.fillStyle = '#8E3B2E'; ctx.beginPath(); ctx.arc(96, 0, 4.5, 0, TAU); ctx.fill(); ctx.restore();
    rr(ctx, -52, -25, 104, 27, 13); ctx.fillStyle = '#F28A6F'; ctx.fill(); ctx.strokeStyle = '#8E3B2E'; ctx.lineWidth = 3.5; ctx.stroke();
    rr(ctx, -42, -21, 72, 7, 3.5); ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fill();
    ctx.restore();
  };

  const SKIN = '#FFD5B0', SKL = '#A8623F';
  function finger(ctx, x0, y0, x1, y1, w) {
    ctx.lineCap = 'round'; ctx.strokeStyle = SKL; ctx.lineWidth = w + 6; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.strokeStyle = SKIN; ctx.lineWidth = w; ctx.stroke();
  }
  function cuff(ctx) {
    rr(ctx, -84, -34, 42, 68, 15); ctx.fillStyle = '#5FA8A0'; ctx.fill(); ctx.strokeStyle = '#2F625D'; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 4; ctx.beginPath();
    for (const y of [-17, 0, 17]) { ctx.moveTo(-74, y); ctx.lineTo(-52, y); }
    ctx.stroke();
  }

  // 手的局部坐标：手指指向 +x
  X.hand = function (ctx, hand, cat, scratching) {
    const hx = cat.x + cat.hx.x, hy = cat.y + cat.hy.x, x = hand.x.x, y = hand.y.x, t = cat.time;
    let a = Math.atan2(hy - y, hx - x);
    const flip = Math.cos(a) < 0 ? -1 : 1, st = U.clamp(Math.hypot(hand.x.v, hand.y.v) / 5200, 0, 0.16);
    const pop = 1 + Math.sin(U.clamp01(hand.swap) * Math.PI) * 0.22;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale((1 + st) * pop, (1 - st) * flip * pop);
    ctx.shadowColor = 'rgba(80,40,25,0.25)'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 7;
    cuff(ctx); ctx.shadowColor = 'transparent';
    if (hand.mode === 'scratch') {
      const wig = i => (scratching ? Math.sin(t * 27 + i * 1.4) * 8 : Math.sin(t * 2.4 + i) * 1.6);
      for (let i = 0; i < 4; i++) finger(ctx, 6, -24 + i * 15, 43 + (i === 1 || i === 2 ? 7 : 0) + wig(i), -29 + i * 18.5, 14);
      finger(ctx, -18, 24, 10 + wig(5) * 0.4, 46, 15);
      ctx.beginPath(); ctx.ellipse(-12, 0, 35, 33, 0, 0, TAU); ctx.fillStyle = SKIN; ctx.fill(); ctx.strokeStyle = SKL; ctx.lineWidth = 3.5; ctx.stroke();
      ctx.fillStyle = SKIN; ctx.fillRect(4, -23, 15, 47);
    } else {
      const s = Math.sin(t * 5) * 1.5;
      ctx.save(); ctx.translate(16, 0); ctx.rotate(-0.12); // 猫条
      ctx.fillStyle = '#FFF0D0'; ctx.strokeStyle = '#C98A4B'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(68, -8); ctx.quadraticCurveTo(92 + s, -14, 94 + s, 0); ctx.quadraticCurveTo(92 + s, 13, 68, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-26, -15); ctx.lineTo(50, -15); ctx.lineTo(72, -8); ctx.lineTo(72, 8); ctx.lineTo(50, 15); ctx.lineTo(-26, 15); ctx.closePath();
      ctx.fillStyle = '#FF8FA3'; ctx.fill(); ctx.strokeStyle = '#A63A52'; ctx.lineWidth = 3.5; ctx.lineJoin = 'round'; ctx.stroke();
      ctx.fillStyle = '#FFE8A3'; ctx.fillRect(20, -13, 15, 26);
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(52, 0, 7, 5, 0, 0, TAU); ctx.moveTo(47, 0); ctx.lineTo(40, -5); ctx.lineTo(40, 5); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.beginPath(); ctx.ellipse(-16, 0, 33, 32, 0, 0, TAU); ctx.fillStyle = SKIN; ctx.fill(); ctx.strokeStyle = SKL; ctx.lineWidth = 3.5; ctx.stroke();
      for (let i = 0; i < 3; i++) finger(ctx, 4, -17 + i * 16, 17, -15 + i * 15, 12);
      finger(ctx, -10, -24, 22, -21, 13);
    }
    ctx.restore();
  };

  X.hat = function (ctx, x, y, k) {
    ctx.save(); ctx.translate(x, y); ctx.scale(0.4 + 0.6 * k, k);
    ctx.beginPath(); ctx.moveTo(-64, 4); ctx.bezierCurveTo(-62, -74, -30, -92, 0, -92); ctx.bezierCurveTo(30, -92, 62, -74, 64, 4); ctx.closePath();
    ctx.fillStyle = '#FFF1DC'; ctx.fill(); ctx.strokeStyle = '#B98B62'; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.save(); ctx.clip();
    ctx.fillStyle = '#F28A6F'; ctx.fillRect(-70, -50, 140, 15); ctx.fillStyle = '#5FA8A0'; ctx.fillRect(-70, -31, 140, 7);
    ctx.strokeStyle = 'rgba(185,139,98,0.45)'; ctx.lineWidth = 2.4; ctx.beginPath(); // 针织 V 纹
    for (let r = 0; r < 6; r++) for (let i = -6; i <= 6; i++) { const px = i * 12, py = -8 - r * 15; ctx.moveTo(px - 5, py - 6); ctx.lineTo(px, py); ctx.lineTo(px + 5, py - 6); }
    ctx.stroke(); ctx.restore();
    rr(ctx, -72, -14, 144, 27, 13); ctx.fillStyle = '#FFF9EF'; ctx.fill(); ctx.strokeStyle = '#B98B62'; ctx.lineWidth = 3.5; ctx.stroke();
    ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(185,139,98,0.5)'; ctx.beginPath();
    for (let i = -5; i <= 5; i++) { ctx.moveTo(i * 12, -8); ctx.lineTo(i * 12, 7); }
    ctx.stroke();
    X.fluff(ctx, 0, -100, 25, 0, 3);
    ctx.restore();
  };

  X.basketBack = function (ctx, b) {
    ctx.fillStyle = 'rgba(94,52,36,0.24)'; ctx.beginPath(); ctx.ellipse(b.x, b.y + 44, 104, 17, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(b.x, b.y - 28, 92, 23, 0, 0, TAU); ctx.fillStyle = '#7C4E30'; ctx.fill(); ctx.strokeStyle = '#5E3822'; ctx.lineWidth = 4; ctx.stroke();
  };
  X.basketFront = function (ctx, b) {
    ctx.save(); ctx.translate(b.x, b.y);
    const shape = () => { ctx.beginPath(); ctx.moveTo(-92, -28); ctx.quadraticCurveTo(0, 14, 92, -28); ctx.quadraticCurveTo(90, 26, 70, 44); ctx.quadraticCurveTo(0, 62, -70, 44); ctx.quadraticCurveTo(-90, 26, -92, -28); ctx.closePath(); };
    shape(); ctx.fillStyle = '#D79A5E'; ctx.fill();
    ctx.save(); ctx.clip();
    for (let r = 0; r < 6; r++) for (let i = -6; i <= 6; i++) { // 编织纹
      const x = i * 18 + (r % 2) * 9, y = -24 + r * 14 + (1 - (x / 92) ** 2) * 18;
      ctx.beginPath(); ctx.ellipse(x, y, 10, 5.6, 0, 0, TAU); ctx.fillStyle = (i + r) % 2 ? '#E9B478' : '#C98A4E'; ctx.fill(); ctx.strokeStyle = 'rgba(122,72,38,0.45)'; ctx.lineWidth = 1.6; ctx.stroke();
    }
    ctx.restore(); shape(); ctx.strokeStyle = '#7A4826'; ctx.lineWidth = 4; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-94, -28); ctx.quadraticCurveTo(0, 14, 94, -28); ctx.lineCap = 'round'; ctx.strokeStyle = '#7A4826'; ctx.lineWidth = 15; ctx.stroke(); ctx.strokeStyle = '#EDBC82'; ctx.lineWidth = 9; ctx.stroke();
    ctx.restore();
  };

  // 背景铺满 [x0,y0,x1,y1]（世界坐标），任何窗口比例都不会露黑边
  X.room = function (ctx, x0, y0, x1, y1) {
    const w = x1 - x0, fl = 446;
    let g = ctx.createLinearGradient(0, Math.min(y0, 0), 0, fl); g.addColorStop(0, '#F9DDBB'); g.addColorStop(1, '#FCEBD2');
    ctx.fillStyle = g; ctx.fillRect(x0, y0, w, fl - y0);
    ctx.fillStyle = 'rgba(240,198,154,0.28)'; // 壁纸：小爪印
    for (let r = Math.floor(y0 / 78); r * 78 < 380; r++) for (let i = Math.floor(x0 / 104); i * 104 < x1; i++) {
      const px = i * 104 + (r & 1) * 52, py = r * 78 + 34;
      ctx.beginPath(); ctx.ellipse(px, py + 5, 8, 6.5, 0, 0, TAU); ctx.fill();
      for (const k of [-1, 0, 1]) { ctx.beginPath(); ctx.arc(px + k * 8, py - 6 - (k ? 0 : 3), 3.1, 0, TAU); ctx.fill(); }
    }
    // 窗
    ctx.save(); ctx.translate(196, 232);
    rr(ctx, -132, -146, 264, 268, 26); ctx.fillStyle = '#FFF8EC'; ctx.fill(); ctx.strokeStyle = '#D9AB7C'; ctx.lineWidth = 5; ctx.stroke();
    rr(ctx, -114, -128, 228, 232, 15); g = ctx.createLinearGradient(0, -128, 0, 104); g.addColorStop(0, '#A6DCF2'); g.addColorStop(1, '#FFF1CC'); ctx.fillStyle = g; ctx.fill();
    ctx.save(); ctx.clip(); ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [cx, cy, s] of [[-52, -62, 1], [58, -20, 0.8]]) { ctx.beginPath(); ctx.arc(cx, cy, 22 * s, 0, TAU); ctx.arc(cx + 24 * s, cy + 5, 17 * s, 0, TAU); ctx.arc(cx - 24 * s, cy + 6, 15 * s, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#B7D69A'; ctx.beginPath(); ctx.ellipse(-50, 122, 120, 56, 0, 0, TAU); ctx.fill(); ctx.fillStyle = '#A0C685'; ctx.beginPath(); ctx.ellipse(80, 128, 110, 50, 0, 0, TAU); ctx.fill(); ctx.restore();
    ctx.fillStyle = '#FFF8EC'; ctx.fillRect(-6, -128, 12, 232); ctx.fillRect(-114, -18, 228, 11);
    rr(ctx, -148, 112, 296, 23, 10); ctx.fillStyle = '#EBC394'; ctx.fill(); ctx.strokeStyle = '#C9945F'; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
    // 搁板与毛线
    ctx.save(); ctx.translate(1072, 236);
    rr(ctx, -140, 0, 280, 19, 8); ctx.fillStyle = '#D9A26A'; ctx.fill(); ctx.strokeStyle = '#A9713F'; ctx.lineWidth = 3; ctx.stroke();
    for (const [bx, r, c, d] of [[-92, 33, '#F2A08A', '#C9674F'], [-30, 26, '#8CC7BD', '#4F8F85'], [24, 30, '#F6D27A', '#C99B35']]) {
      ctx.beginPath(); ctx.arc(bx, -r, r, 0, TAU); ctx.fillStyle = c; ctx.fill(); ctx.strokeStyle = d; ctx.lineWidth = 2.6; ctx.stroke();
      ctx.save(); ctx.clip(); ctx.beginPath(); for (let i = -2; i <= 2; i++) { ctx.moveTo(bx - r, -r + i * 11 + 8); ctx.quadraticCurveTo(bx, -r + i * 11 - 14, bx + r, -r + i * 11 + 8); } ctx.stroke(); ctx.restore();
    }
    rr(ctx, 74, -43, 42, 43, 9); ctx.fillStyle = '#FFF5E6'; ctx.fill(); ctx.strokeStyle = '#C9945F'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = '#7FAF6B'; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.beginPath(); for (const k of [-1, 0, 1]) { ctx.moveTo(95, -43); ctx.quadraticCurveTo(95 + k * 9, -72, 95 + k * 27, -84 - (k ? 0 : 14)); } ctx.stroke(); ctx.restore();
    // 木地板 + 踢脚线
    g = ctx.createLinearGradient(0, fl, 0, 720); g.addColorStop(0, '#E2AE78'); g.addColorStop(1, '#CE9159'); ctx.fillStyle = g; ctx.fillRect(x0, fl, w, y1 - fl);
    ctx.strokeStyle = 'rgba(145,88,46,0.32)'; ctx.lineWidth = 3;
    for (let i = 0, y = fl + 34; y < y1; i++, y += 40 + i * 7) {
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
      for (let x = Math.floor(x0 / 290) * 290 + (i % 2) * 145; x < x1; x += 290) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 5, y + 40 + i * 7); ctx.stroke(); }
    }
    ctx.fillStyle = '#FFF6E8'; ctx.fillRect(x0, fl - 21, w, 23); ctx.fillStyle = 'rgba(150,95,55,0.35)'; ctx.fillRect(x0, fl + 2, w, 5);
    // 地毯
    for (const [rx, ry, c] of [[492, 118, '#C9695A'], [478, 111, '#F3C6A5'], [446, 101, '#E88D78'], [410, 90, '#F6D3B4']]) { ctx.beginPath(); ctx.ellipse(640, 592, rx, ry, 0, 0, TAU); ctx.fillStyle = c; ctx.fill(); }
    // 窗光 + 暗角
    g = ctx.createLinearGradient(140, 150, 780, 700); g.addColorStop(0, 'rgba(255,244,200,0.5)'); g.addColorStop(1, 'rgba(255,244,200,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(110, 120); ctx.lineTo(310, 120); ctx.lineTo(960, 720); ctx.lineTo(420, 720); ctx.closePath(); ctx.fill();
    g = ctx.createRadialGradient(640, 350, 380, 640, 360, Math.max(900, w * 0.62)); g.addColorStop(0, 'rgba(120,60,30,0)'); g.addColorStop(1, 'rgba(120,60,30,0.26)'); ctx.fillStyle = g; ctx.fillRect(x0, y0, w, y1 - y0);
  };
})(globalThis.RG = globalThis.RG || {});
