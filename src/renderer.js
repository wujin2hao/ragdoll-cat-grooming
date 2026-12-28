/* 画面合成：HiDPI 适配、镜头震动、层级、粒子。 */
(function (RG) {
  'use strict';
  const U = RG.U, C = RG.CFG, X = RG.Props, TAU = U.TAU;
  const FONT = '"PingFang SC","Microsoft YaHei","Hiragino Sans GB",system-ui,sans-serif';

  RG.Renderer = class {
    constructor(canvas, makeCanvas) {
      this.cv = canvas; this.ctx = canvas.getContext('2d');
      this.bg = makeCanvas();
    }

    resize(w, h, dpr) {
      this.dpr = Math.min(dpr || 1, 2); // 超过 2 倍肉眼无差，但填充开销翻倍
      this.w = w; this.h = h;
      this.scale = Math.min(w / C.stage.w, h / C.stage.h);
      this.ox = (w - C.stage.w * this.scale) / 2; this.oy = (h - C.stage.h * this.scale) / 2;
      for (const c of [this.cv, this.bg]) { c.width = Math.max(1, Math.round(w * this.dpr)); c.height = Math.max(1, Math.round(h * this.dpr)); }
      const b = this.bg.getContext('2d'), s = this.scale * this.dpr;
      b.setTransform(s, 0, 0, s, this.ox * this.dpr, this.oy * this.dpr);
      const [x0, y0] = this.toWorld(0, 0), [x1, y1] = this.toWorld(w, h);
      X.room(b, x0 - 2, y0 - 2, x1 + 2, y1 + 2);
    }

    toWorld(px, py) { return [(px - this.ox) / this.scale, (py - this.oy) / this.scale]; }

    render(game) {
      const ctx = this.ctx, fx = game.fx, s = this.scale * this.dpr, t = game.cat.time;
      const k = fx.shake * fx.shake * 24, sx = Math.sin(t * 91) * k, sy = Math.cos(t * 77) * k;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
      ctx.drawImage(this.bg, 0, 0); // 先垫一层，震屏时边缘不露底
      if (k > 0.2) ctx.drawImage(this.bg, sx * s, sy * s);
      ctx.setTransform(s, 0, 0, s, (this.ox + sx * this.scale) * this.dpr, (this.oy + sy * this.scale) * this.dpr);

      const B = C.basket;
      X.basketBack(ctx, B);
      if (!game.basket.hidden) { const r = Math.max(6, game.basket.r.x); X.fluff(ctx, B.x, B.y - 14 - r * 0.62, r, 0, 2); }
      X.basketFront(ctx, B);

      RG.drawCat(ctx, game.cat);
      if (game.state === 'play' && game.mode === 'full')
        X.hand(ctx, game.hand, game.cat, game.hand.mode === 'scratch' && game.hand.dir && game.cat.scratched);
      if (game.state === 'play' || game.comb.gone || (game.state === 'lose' && game.stateT < 1)) X.comb(ctx, game.comb, t);

      for (const b of fx.balls) X.fluff(ctx, b.x, b.y, 14 + b.size * 24, b.rot, b.seed);
      this.particles(ctx, fx);
      if (fx.flash > 0.01) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = 'rgba(255,250,232,' + Math.min(0.85, fx.flash) + ')'; ctx.fillRect(0, 0, this.cv.width, this.cv.height);
      }
    }

    particles(ctx, fx) {
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const p of fx.parts) {
        const k = p.t / p.life;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.globalAlpha = k < 0.6 ? 1 : (1 - k) / 0.4;
        if (p.kind === 'hair') { ctx.strokeStyle = p.c; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(-p.s, 0); ctx.quadraticCurveTo(0, -p.s * 0.7, p.s, 0); ctx.stroke(); }
        else if (p.kind === 'ring') { ctx.globalAlpha = 1 - k; ctx.strokeStyle = '#FFFDF6'; ctx.lineWidth = 9 * (1 - k) + 1; ctx.beginPath(); ctx.arc(0, 0, p.s * (0.35 + 0.85 * (1 - (1 - k) ** 3)), 0, TAU); ctx.stroke(); }
        else if (p.kind === 'puff') { ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(0, 0, p.s * (1 - k * 0.5), 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(198,162,123,0.7)'; ctx.lineWidth = 1.5; ctx.stroke(); }
        else if (p.kind === 'star') { ctx.fillStyle = p.c; ctx.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? p.s * 0.36 : p.s, a = i * Math.PI / 4; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); } ctx.closePath(); ctx.fill(); }
        else { const s = p.s; ctx.fillStyle = p.c; ctx.beginPath(); ctx.moveTo(0, s); ctx.bezierCurveTo(-s * 1.7, -s * 0.2, -s * 0.8, -s * 1.3, 0, -s * 0.45); ctx.bezierCurveTo(s * 0.8, -s * 1.3, s * 1.7, -s * 0.2, 0, s); ctx.fill(); }
        ctx.restore();
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const p of fx.texts) {
        const k = p.t / p.life, z = k < 0.15 ? 0.5 + k / 0.15 * 0.65 : 1.15 - Math.min(0.15, (k - 0.15) * 0.6);
        ctx.save(); ctx.translate(p.x, p.y - k * 24); ctx.rotate(p.rot); ctx.scale(z, z); ctx.globalAlpha = k < 0.7 ? 1 : (1 - k) / 0.3;
        ctx.font = '900 ' + p.size + 'px ' + FONT; ctx.lineWidth = p.size * 0.26; ctx.strokeStyle = '#FFFBF2'; ctx.strokeText(p.str, 0, 0);
        ctx.fillStyle = p.color; ctx.fillText(p.str, 0, 0); ctx.restore();
      }
    }

    // 失败后的“发型照”：真实毛簇状态，左右两面各拍一张
    portrait(canvas, cat, facing, dpr) {
      const w = canvas.clientWidth || 220, h = canvas.clientHeight || 150, d = Math.min(dpr || 1, 2), ctx = canvas.getContext('2d');
      canvas.width = w * d; canvas.height = h * d;
      const keep = { x: cat.x, y: cat.y, turn: cat.turn, stand: cat.stand, walk: cat.walk, facing: cat.facing, hx: cat.hx, hy: cat.hy, yaw: cat.yaw, roll: cat.roll, swipe: cat.swipe, puff: cat.puff };
      Object.assign(cat, { x: 0, y: 0, turn: facing, facing, stand: 0, walk: 0, swipe: 0, puff: 0, hx: { x: facing * 205 }, hy: { x: -252 }, yaw: { x: facing * 0.3 }, roll: { x: facing * -0.06 } });
      const s = Math.min(w / 830, h / 440) * d;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#F9DDBB'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#E2AE78'; ctx.fillRect(0, canvas.height * 0.78, canvas.width, canvas.height);
      ctx.setTransform(s, 0, 0, s, canvas.width / 2, canvas.height * 0.93);
      RG.drawCat(ctx, cat, { portrait: true });
      Object.assign(cat, keep);
    }
  };
})(globalThis.RG = globalThis.RG || {});
