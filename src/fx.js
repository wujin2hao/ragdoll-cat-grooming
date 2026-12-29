/* 粒子与飞行毛团。只管数据推进，绘制在 props3d.js。
 * 位置 = 设计坐标 (x, y) + 视深 z，由视图换算成世界坐标。 */
(function (RG) {
  'use strict';
  const U = RG.U, FRONT = RG.Rig.cam.dist - 2.6; // 默认视深：在猫的前面

  RG.FX = class {
    constructor() { this.clear(); }
    clear() { this.parts = []; this.balls = []; this.texts = []; this.shake = 0; this.flash = 0; this.z = FRONT; }

    // 之后产生的特效贴着哪个视深；不传则回到默认
    at(z) { this.z = z === undefined ? FRONT : z; return this; }

    add(p) { if (this.parts.length < 420) this.parts.push(Object.assign({ t: 0, z: this.z, rot: 0, vr: 0, g: 0, drag: 1 }, p)); }

    // 滑动时飘起的细毛
    hair(x, y, dx, dy) {
      this.add({
        kind: 'hair', x: x + U.rand(-26, 26), y: y + U.rand(-26, 26), life: U.rand(0.5, 1),
        vx: dx * 60 + U.rand(-40, 40), vy: dy * 40 - U.rand(30, 110), g: 90, drag: 2.2,
        rot: U.rand(0, 6), vr: U.rand(-5, 5), s: U.rand(9, 17), c: U.pick(['#FFF6E6', '#EBD6BA', '#D8BC98'])
      });
    }

    // 抬手“啵”的瞬间：圆环 + 四散小绒
    popBurst(x, y, size) {
      this.add({ kind: 'ring', x, y, life: 0.3, vx: 0, vy: 0, s: 34 + size * 46 });
      const n = 7 + (size * 9 | 0);
      for (let i = 0; i < n; i++) {
        const a = i / n * U.TAU + U.rand(-0.2, 0.2), v = U.rand(150, 300) * (0.7 + size * 0.5);
        this.add({
          kind: 'puff', x, y, life: U.rand(0.35, 0.7), vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
          g: 200, drag: 4, s: U.rand(4, 9) * (0.8 + size * 0.5), c: '#FFF8EC'
        });
      }
    }

    spark(x, y, n, spread) {
      for (let i = 0; i < n; i++) {
        const a = U.rand(0, U.TAU), v = U.rand(0.3, 1) * spread;
        this.add({
          kind: 'star', x: x + Math.cos(a) * 14, y: y + Math.sin(a) * 14, life: U.rand(0.5, 1.1),
          vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 3, s: U.rand(5, 12), rot: U.rand(0, 6), vr: U.rand(-3, 3),
          c: U.pick(['#FFE28A', '#FFF6D6', '#FFC9B8'])
        });
      }
    }

    heart(x, y) {
      this.add({
        kind: 'heart', x: x + U.rand(-14, 14), y, life: 1.1, vx: U.rand(-22, 22), vy: -U.rand(50, 80),
        drag: 0.6, s: U.rand(7, 11), rot: U.rand(-0.3, 0.3), c: '#FF9AA2'
      });
    }

    text(str, x, y, color, size) { this.texts.push({ str, x, y, color, size: size || 30, t: 0, life: 0.85, rot: U.rand(-0.16, 0.16) }); }

    // 毛团抛物线入篮
    throwBall(x, y, tx, ty, size, onLand, tz) {
      this.balls.push({
        x0: x, y0: y, x1: tx, y1: ty, x, y, z0: this.z, z1: tz || FRONT, z: this.z, size, t: 0,
        dur: 0.46 + Math.abs(tx - x) / 3600, arc: 150 + Math.abs(tx - x) * 0.16,
        rot: 0, seed: (Math.random() * 40) | 0, onLand
      });
    }

    update(dt) {
      this.shake = Math.max(0, this.shake - dt * 2.6);
      this.flash = Math.max(0, this.flash - dt * 2.2);
      for (const p of this.parts) {
        p.t += dt;
        const d = Math.exp(-p.drag * dt);
        p.vx *= d; p.vy = p.vy * d + p.g * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      }
      this.parts = this.parts.filter(p => p.t < p.life);
      for (const t of this.texts) t.t += dt;
      this.texts = this.texts.filter(t => t.t < t.life);
      const landed = [];
      for (const b of this.balls) {
        b.t += dt;
        const k = U.clamp01(b.t / b.dur);
        b.x = U.lerp(b.x0, b.x1, k);
        b.y = U.lerp(b.y0, b.y1, k * k * 0.6 + k * 0.4) - Math.sin(k * Math.PI) * b.arc;
        b.z = U.lerp(b.z0, b.z1, k);
        b.rot += dt * 9;
        if (k >= 1) landed.push(b);
      }
      this.balls = this.balls.filter(b => b.t < b.dur);
      for (const b of landed) b.onLand(b);
    }
  };
})(globalThis.RG = globalThis.RG || {});
