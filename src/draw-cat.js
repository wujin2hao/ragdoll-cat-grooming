/* 布偶猫绘制。canonical 坐标：猫头朝左；转身靠水平翻折，头部单独画以便“先转头”。 */
(function (RG) {
  'use strict';
  const U = RG.U, G = RG.GEOM, TAU = U.TAU;
  const P = {
    cream: '#FFF7EA', cream2: '#F3E1C8', shade: '#DDBF9B', line: '#7A5644',
    seal: '#5B4038', seal2: '#7D5B4C', sealD: '#432E29', pink: '#F5A9A0', paw: '#6B4C41'
  };
  RG.PAL = P;

  // 毛色查表：tone(-1 雪白 .. 1 背部浅棕) × 梳顺程度
  const LUT = {};
  function furColor(tone, g, part) {
    const a = Math.round((tone + 1) * 6), b = Math.round(g * 10), key = part + a * 16 + b * 1000;
    if (LUT[key]) return LUT[key];
    const k = U.clamp01(a / 6 - 1);
    const hex = c => '#' + c.match(/\d+/g).map(v => (+v).toString(16).padStart(2, '0')).join('');
    const sleek = hex(U.mix('#FFFAF0', '#EBD3B4', k)), mess = hex(U.mix('#EBD8BC', '#C6A47F', k));
    const sl = hex(U.mix('#F3E4CE', '#DDC19E', k)), ml = hex(U.mix('#BC9C7A', '#9A7759', k));
    return (LUT[key] = part ? U.mix(ml, sl, b / 10) : U.mix(mess, sleek, b / 10));
  }

  function lock(ctx, x, y, a, len, w, curl) {
    const c = Math.cos(a), s = Math.sin(a), tx = x + Math.cos(a + curl * 0.55) * len, ty = y + Math.sin(a + curl * 0.55) * len;
    const mx = x + c * len * 0.5, my = y + s * len * 0.5;
    ctx.moveTo(x - s * w * 0.6, y + c * w * 0.6);
    ctx.quadraticCurveTo(mx - s * w, my + c * w, tx, ty);
    ctx.quadraticCurveTo(mx + s * w, my - c * w, x + s * w * 0.6, y - c * w * 0.6);
    ctx.quadraticCurveTo(x - c * w * 0.7, y - s * w * 0.7, x - s * w * 0.6, y + c * w * 0.6);
  }

  function drawTuft(ctx, t, x, y, time, force) {
    const g = force == null ? t.g : force;
    const e = U.smooth(g), br = t.br, pr = t.press;
    // 乱 -> 顺：角度归位、毛束收拢、长度变长、卷度消失
    let ang = t.fa + U.angDiff(t.fa, t.ma) * (1 - e) * (1 - pr * 0.75);
    const back = t.fa - (t.fy > 0.6 ? 1.2 : 1) * 1.75;
    ang += U.angDiff(ang, back) * br * 0.85;
    ang += Math.sin(time * 1.6 + t.seed) * 0.035 * (1 + (1 - e) * 1.5) + Math.sin(time * 46 + t.seed) * 0.09 * br;
    const n = g > 0.6 ? t.n : t.n + 3, spread = U.lerp(2.5, 0.30, e) * (1 - pr * 0.6) + br * 0.55;
    const len = t.len * (U.lerp(0.84, 1.42, e) + br * 0.2) * (1 - pr * 0.16);
    const w = t.wid * U.lerp(0.72, 1.25, e), curl = t.curl * (1 - e) * 1.7;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const k = n > 1 ? i / (n - 1) - 0.5 : 0, h = U.hash(t.seed + i * 3.7);
      lock(ctx, x + t.fy * k * -15 * e, y + t.fx * k * 15 * e, ang + k * spread, len * (0.76 + 0.3 * h), w, curl * (h - 0.25) * 1.6);
    }
    // 先描边再填充：同一簇的毛束融成一个剪影，只留外轮廓
    ctx.lineJoin = 'round'; ctx.strokeStyle = furColor(t.tone, g, 1); ctx.lineWidth = U.lerp(3.2, 1.8, e); ctx.stroke();
    ctx.fillStyle = furColor(t.tone, g, 0); ctx.fill();
  }

  // 梳顺后的光泽：每簇一小段高光，连起来就是一道缎面光带；刚梳过时有流光扫过
  function drawSheen(ctx, t, x, y, band) {
    const a = U.clamp01(U.smooth(U.clamp01(t.g * 1.6 - 0.6)) * band + t.shine * 0.75) * (1 - t.br);
    if (a < 0.04) return;
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.moveTo(x + t.fx * 2, y + t.fy * 2);
    ctx.lineTo(x + t.fx * t.len * 1.12, y + t.fy * t.len * 1.12);
    ctx.stroke();
  }

  function sheenPass(ctx, tufts, pos, band) {
    ctx.save();
    ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
    for (const t of tufts) { const p = pos(t); drawSheen(ctx, t, p[0], p[1], band(t)); }
    ctx.restore();
  }

  function blob(ctx, pts) {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
  }

  function paw(ctx, x, y, w, h, rot, up) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot);
    ctx.beginPath(); ctx.ellipse(0, 0, w, h, 0, 0, TAU);
    ctx.fillStyle = P.paw; ctx.fill(); ctx.strokeStyle = P.sealD; ctx.lineWidth = 2.5; ctx.stroke();
    if (up) { // 肉垫
      ctx.fillStyle = P.pink;
      ctx.beginPath(); ctx.ellipse(0, h * 0.22, w * 0.42, h * 0.34, 0, 0, TAU); ctx.fill();
      for (const k of [-1, 0, 1]) { ctx.beginPath(); ctx.arc(k * w * 0.46, -h * 0.34 - (k ? 0 : h * 0.14), w * 0.17, 0, TAU); ctx.fill(); }
    } else {
      ctx.beginPath();
      for (const k of [-0.33, 0.33]) { ctx.moveTo(k * w, h * 0.25); ctx.lineTo(k * w, h * 0.85); }
      ctx.lineWidth = 2; ctx.stroke();
    }
    ctx.restore();
  }

  function tail(ctx, cat) {
    const n = 15, belly = cat.bellyT, puff = cat.puff, pts = [];
    let x = 206, y = U.lerp(-62, -40, belly), a = U.lerp(-0.25, 0.05, belly) - cat.stand * 0.75;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      pts.push([x, y, a]);
      a += (-0.135 + Math.sin(cat.tailPhase - k * 2.2) * cat.tailAmp * (1 + k)) * (1 - puff * 0.55);
      x += Math.cos(a) * 17; y += Math.sin(a) * 17;
    }
    const seg = (r0, col, line, spike) => {
      ctx.fillStyle = col; ctx.strokeStyle = line; ctx.lineWidth = 2;
      ctx.beginPath();
      const L = [], R = [];
      pts.forEach((p, i) => {
        const k = i / (n - 1), r = r0 * (0.55 + Math.sin(k * Math.PI * 0.86) * 0.72) * (1 + puff * 0.55);
        const j = 1 + (i % 2 ? spike : -spike * 0.4) * (1 + puff * 2.2);
        L.push([p[0] + Math.sin(p[2]) * r * j, p[1] - Math.cos(p[2]) * r * j]);
        R.unshift([p[0] - Math.sin(p[2]) * r * j, p[1] + Math.cos(p[2]) * r * j]);
      });
      const e = pts[n - 1];
      const all = L.concat([[e[0] + Math.cos(e[2]) * r0 * 0.9, e[1] + Math.sin(e[2]) * r0 * 0.9]], R);
      ctx.moveTo(all[0][0], all[0][1]);
      for (let i = 1; i < all.length - 1; i++)
        ctx.quadraticCurveTo(all[i][0], all[i][1], (all[i][0] + all[i + 1][0]) / 2, (all[i][1] + all[i + 1][1]) / 2);
      ctx.closePath(); ctx.fill(); if (line) ctx.stroke();
    };
    seg(27, P.seal, P.sealD, 0.10);
    ctx.globalAlpha = 0.55; seg(14, P.seal2, null, 0.12); ctx.globalAlpha = 1;
  }

  // 转身预兆：身上浮起一排箭头，指向转身之后的顺毛方向
  function flowHint(ctx, cat) {
    if (!cat.telegraphing || cat.tr.to.facing === cat.facing) return;
    const k = U.clamp01(cat.tr.t / cat.tr.dur), a = Math.min(1, k * 5);
    ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
    for (let i = 0; i < 4; i++) {
      const x = 165 - i * 68 - k * 46, y = -122 - Math.sin((i + 0.5) / 4 * Math.PI) * 16;
      ctx.globalAlpha = a * (0.55 + 0.45 * Math.sin(k * 14 - i * 1.3));
      ctx.beginPath(); ctx.moveTo(x + 13, y - 21); ctx.lineTo(x - 11, y); ctx.lineTo(x + 13, y + 21);
      ctx.strokeStyle = '#A8442F'; ctx.lineWidth = 15; ctx.stroke(); ctx.strokeStyle = '#FFF6E0'; ctx.lineWidth = 8; ctx.stroke();
    }
    ctx.restore();
  }

  function sideBody(ctx, cat) {
    const st = cat.stand, zone = cat.turn < 0 ? cat.zones.right : cat.zones.left, w = cat.walk;
    if (st > 0.02) { // 四条腿：只有走掉时才站起来
      const legs = [[-120, 0], [-70, Math.PI], [140, Math.PI], [190, 0]];
      for (const [lx, ph] of legs) {
        const sw = Math.sin(w + ph), lift = Math.max(0, Math.cos(w + ph)) * 13, fx = lx + sw * 24;
        ctx.beginPath(); ctx.moveTo(lx - 25, -50); ctx.lineTo(fx - 17, 50 * st - lift); ctx.lineTo(fx + 15, 50 * st - lift); ctx.lineTo(lx + 27, -50); ctx.closePath();
        ctx.fillStyle = ph ? P.cream2 : P.cream; ctx.fill(); ctx.strokeStyle = P.shade; ctx.lineWidth = 2; ctx.stroke();
        paw(ctx, fx - 4, 50 * st - lift, 23, 14, 0);
      }
    }
    blob(ctx, G.body);
    const gr = ctx.createLinearGradient(0, -246, 0, 0);
    gr.addColorStop(0, '#E6CBA9'); gr.addColorStop(0.5, '#F6E5CD'); gr.addColorStop(1, '#EAD2B3');
    ctx.fillStyle = gr; ctx.fill();
    ctx.strokeStyle = '#C5A37F'; ctx.lineWidth = 2.5; ctx.stroke();

    for (const t of zone.tufts) drawTuft(ctx, t, t.x, t.y, cat.time);
    sheenPass(ctx, zone.tufts, t => [t.x, t.y], t => {
      const by = -188 + 0.0011 * (t.x - 30) ** 2; // 沿背部弧线的光带
      return 0.85 * Math.exp(-(((t.y - by) / 24) ** 2));
    });
    if (st < 0.98) {
      ctx.globalAlpha = 1 - st;
      paw(ctx, -186, -12, 34, 17, 0.02); paw(ctx, -118, -9, 34, 17, 0); paw(ctx, 172, -9, 42, 17, 0);
      ctx.globalAlpha = 1;
    }
  }

  function ruff(ctx, cat) {
    const e = G.ruff, k = 0.80 + 0.22 * cat.up;
    ctx.beginPath(); ctx.ellipse(e.x, e.y - 26 * cat.up, e.rx * k, e.ry * k, 0, 0, TAU);
    ctx.fillStyle = '#F7E9D4'; ctx.fill();
    const pos = t => cat.ruffXY(t);
    for (const t of cat.zones.ruff.tufts) { const p = pos(t); drawTuft(ctx, t, p[0], p[1], cat.time); }
    sheenPass(ctx, cat.zones.ruff.tufts, pos, t => 0.75 * Math.exp(-(((t.y - e.y + 12) / 24) ** 2)));
  }

  function bellyBody(ctx, cat) {
    const b = G.bellyBody, t = cat.time, k = Math.sin(t * 3.1) * 5;
    // 四脚朝天
    const limbs = [[-150, -168, -176, -226 + k, -0.35], [-88, -186, -74, -240 - k, 0.15], [150, -176, 132, -228 - k, -0.2], [206, -150, 236, -196 + k, 0.45]];
    for (const [x0, y0, x1, y1] of limbs) {
      ctx.lineCap = 'round'; ctx.strokeStyle = '#D2B28D'; ctx.lineWidth = 55; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      ctx.strokeStyle = P.cream; ctx.lineWidth = 50; ctx.stroke();
    }
    for (const [, , x1, y1, r] of limbs) paw(ctx, x1, y1 - 8, 28, 25, r, true);
    ctx.beginPath(); ctx.ellipse(b.x, b.y, b.rx, b.ry, 0, 0, TAU);
    const gr = ctx.createRadialGradient(b.x, b.y - 20, 30, b.x, b.y, b.rx);
    gr.addColorStop(0, '#FFFBF3'); gr.addColorStop(0.62, '#FBEEDB'); gr.addColorStop(1, '#DFC29D');
    ctx.fillStyle = gr; ctx.fill(); ctx.strokeStyle = '#C5A37F'; ctx.lineWidth = 2.5; ctx.stroke();
    const z = cat.zones.belly;
    for (const f of z.tufts) drawTuft(ctx, f, f.x, f.y, cat.time);
    sheenPass(ctx, z.tufts, f => [f.x, f.y], f => 0.8 * Math.exp(-(((f.y + 122) / 22) ** 2)));
  }

  function cloudBody(ctx, cat) {
    const k = cat.cloud, t = cat.time;
    const R = 188 * (0.55 + 0.45 * k), cy = -190;
    const glow = ctx.createRadialGradient(0, cy, R * 0.6, 0, cy, R * 2);
    glow.addColorStop(0, 'rgba(255,246,205,0.95)'); glow.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = glow; ctx.globalAlpha = U.clamp01(k) * (0.85 + Math.sin(t * 2.4) * 0.12);
    ctx.fillRect(-R * 2, cy - R * 2, R * 4, R * 4); ctx.globalAlpha = 1;
    const n = 15;
    const ring = (r, s, col, line) => {
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU + 0.1, q = r + Math.sin(t * 2 + i * 1.9) * 3, x = Math.cos(a) * q * 1.08, y = cy + Math.sin(a) * q * 0.94;
        ctx.moveTo(x + s, y); ctx.arc(x, y, s, 0, TAU);
      }
      if (line) { ctx.strokeStyle = line; ctx.lineWidth = 5; ctx.stroke(); }
      ctx.fillStyle = col; ctx.fill();
    };
    ring(R * 0.88, R * 0.27, '#FFF3DF', '#DDBF98');
    const g = ctx.createRadialGradient(-50, cy - 70, 20, 0, cy, R * 1.12);
    g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.7, '#FFF8EB'); g.addColorStop(1, '#F6E3C6');
    ctx.beginPath(); ctx.ellipse(0, cy, R * 1.04, R * 0.92, 0, 0, TAU); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(221,191,152,0.6)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 15; i++) { // 蓬松的小卷
      const a = i * 2.4, r = R * (0.42 + 0.48 * U.hash(i)), x = Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.86;
      ctx.beginPath(); ctx.arc(x, y, 15, a, a + 2.1); ctx.stroke();
    }
    paw(ctx, -58, -12, 34, 18, 0); paw(ctx, 58, -12, 34, 18, 0);
  }

  // ── 头 ───────────────────────────────────────────
  function ear(ctx, s, cat, yaw) {
    const e = cat.ears, tw = cat.earTwitch > 0 ? Math.sin(cat.earTwitch * 34) * 0.16 * cat.earTwitch : 0;
    const a = (e < 1 ? U.lerp(0.30, 1.12, e) : U.lerp(1.12, 1.72, e - 1)) + tw, len = U.lerp(88, 66, U.clamp01(e / 2));
    ctx.save();
    ctx.translate(s * 62 + yaw * 9, -54 + U.clamp01(e / 2) * 12); ctx.rotate(s * a);
    ctx.scale(1 - 0.16 * yaw * s, 1);
    ctx.beginPath(); ctx.moveTo(-35, 14); ctx.quadraticCurveTo(-27, -len * 0.62, -5, -len); ctx.quadraticCurveTo(0, -len - 7, 6, -len);
    ctx.quadraticCurveTo(29, -len * 0.6, 35, 16); ctx.closePath();
    ctx.fillStyle = P.seal; ctx.fill(); ctx.strokeStyle = P.sealD; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-19, 8); ctx.quadraticCurveTo(-14, -len * 0.45, 1, -len * 0.74); ctx.quadraticCurveTo(16, -len * 0.42, 20, 8); ctx.closePath();
    ctx.fillStyle = '#D99A8E'; ctx.fill();
    ctx.beginPath(); // 耳内长绒
    for (const k of [-1, 0, 1]) lock(ctx, k * 11 - s * 4, 14, -Math.PI / 2 + k * 0.28 + s * 0.15, 44, 6, 0.1);
    ctx.fillStyle = '#FFF1DE'; ctx.fill();
    ctx.restore();
  }

  function eye(ctx, s, f, yaw) {
    const x = s * 41 * (1 - 0.13 * yaw * s), rx = 22.5 * (1 - 0.15 * Math.max(0, yaw * s)), ry = 24.5;
    ctx.save(); ctx.translate(x, -2);
    ctx.strokeStyle = P.sealD; ctx.lineCap = 'round';
    if (f.happy > 0.5) { // 幸福眯眼
      ctx.lineWidth = 6; ctx.strokeStyle = '#2E1E1B'; ctx.beginPath(); ctx.arc(0, 9, 19, Math.PI * 1.13, Math.PI * 1.87); ctx.stroke();
      ctx.restore(); return;
    }
    const o = f.open * (1 - f.happy);
    if (o < 0.2) { ctx.lineWidth = 5.5; ctx.beginPath(); ctx.moveTo(-19, 3); ctx.quadraticCurveTo(0, 9, 19, 3); ctx.stroke(); ctx.restore(); return; }
    ctx.scale(1, o);
    ctx.save();
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU); ctx.fillStyle = '#fff'; ctx.fill(); ctx.clip();
    const ix = f.lx * 8.5, iy = f.ly * 7.5, ir = 20.5;
    const g = ctx.createRadialGradient(ix, iy + 6, 2, ix, iy, ir);
    g.addColorStop(0, '#A9E6FF'); g.addColorStop(0.55, '#4AA8EE'); g.addColorStop(1, '#1F63B8');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(ix, iy, ir, 0, TAU); ctx.fill();
    ctx.fillStyle = '#14202F'; ctx.beginPath(); ctx.ellipse(ix, iy, 4 + 12 * f.pupil, 13.5 + 2.5 * f.pupil, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ix - 7, iy - 8.5, 5.6, 0, TAU); ctx.arc(ix + 7, iy + 8, 2.6, 0, TAU); ctx.fill();
    // 上眼皮：平 = 嫌弃，内低外高 = 生气
    const lid = -ry + f.lid * ry * 1.7, tilt = f.angry * 15;
    if (f.lid > 0.03 || f.angry > 0.05) {
      ctx.fillStyle = P.seal; ctx.beginPath();
      ctx.moveTo(-32, -34); ctx.lineTo(32, -34);
      ctx.lineTo(28, lid + (s > 0 ? -tilt * 0.4 : tilt * 1.5)); ctx.lineTo(-28, lid + (s > 0 ? tilt * 1.5 : -tilt * 0.4)); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#2E1E1B'; ctx.lineWidth = 4; ctx.beginPath();
      ctx.moveTo(28, lid + (s > 0 ? -tilt * 0.4 : tilt * 1.5)); ctx.lineTo(-28, lid + (s > 0 ? tilt * 1.5 : -tilt * 0.4)); ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, TAU); ctx.lineWidth = 4; ctx.strokeStyle = '#2E1E1B'; ctx.stroke();
    ctx.restore();
  }

  function mouth(ctx, kind, time) {
    ctx.strokeStyle = '#5B3A33'; ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.fillStyle = '#EE8D88'; ctx.beginPath(); ctx.moveTo(-9, 22); ctx.quadraticCurveTo(0, 18, 9, 22); ctx.quadraticCurveTo(6, 31, 0, 32); ctx.quadraticCurveTo(-6, 31, -9, 22); ctx.fill();
    ctx.beginPath();
    if (kind === 'hiss') {
      ctx.moveTo(-19, 42); ctx.quadraticCurveTo(0, 31, 19, 42); ctx.quadraticCurveTo(15, 68, 0, 69); ctx.quadraticCurveTo(-15, 68, -19, 42);
      ctx.fillStyle = '#8E2F35'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fff';
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 13, 39); ctx.lineTo(s * 9, 51); ctx.lineTo(s * 5, 37); ctx.fill(); }
      ctx.fillStyle = '#F08E92'; ctx.beginPath(); ctx.ellipse(0, 62, 8, 5, 0, 0, TAU); ctx.fill();
      return;
    }
    ctx.moveTo(0, 32); ctx.lineTo(0, 38);
    if (kind === 'frown') { ctx.moveTo(-14, 48); ctx.quadraticCurveTo(0, 34, 14, 48); }
    else if (kind === 'flat') { ctx.moveTo(-13, 43); ctx.quadraticCurveTo(-4, 38, 3, 43); ctx.quadraticCurveTo(8, 46, 14, 41); }
    else { const w = kind === 'bliss' ? 19 : 15; ctx.moveTo(-w, 37); ctx.quadraticCurveTo(-w * 0.5, 50, 0, 38); ctx.quadraticCurveTo(w * 0.5, 50, w, 37); }
    ctx.stroke();
    if (kind === 'lick' || kind === 'bliss') {
      const h = kind === 'lick' ? 13 + Math.sin(time * 13) * 5 : 8;
      ctx.fillStyle = '#F58F95'; ctx.beginPath(); ctx.moveTo(-7, 43); ctx.quadraticCurveTo(-8, 43 + h, 0, 44 + h); ctx.quadraticCurveTo(8, 43 + h, 7, 43); ctx.quadraticCurveTo(0, 40, -7, 43); ctx.fill();
      ctx.lineWidth = 2; ctx.stroke();
    }
  }

  function head(ctx, cat) {
    const f = cat.face, yaw = U.clamp(cat.yaw.x, -1.15, 1.15), pitch = cat.pitch.x, puff = cat.puff;
    ear(ctx, -1, cat, yaw); ear(ctx, 1, cat, yaw);
    // 头型：脸颊长毛
    ctx.beginPath();
    const n = 44;
    for (let i = 0; i <= n; i++) {
      const a = i / n * TAU - Math.PI / 2, c = Math.cos(a), s = Math.sin(a), side = Math.abs(c) * U.clamp01(s + 0.55);
      const j = (i % 2 ? 1 : -0.35) * (2 + side * 11) * (1 + puff * 0.9);
      const x = c * (104 + side * 14 + j), y = s * (87 + (s > 0 ? 3 : 0) + j * 0.55) + side * 7;
      i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.closePath(); ctx.lineJoin = 'round';
    const g = ctx.createRadialGradient(-20, -30, 20, 0, 0, 125);
    g.addColorStop(0, '#FFFDF8'); g.addColorStop(0.7, '#FFF5E6'); g.addColorStop(1, '#EED7B8');
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = '#B08E6E'; ctx.lineWidth = 3; ctx.stroke();

    ctx.save();
    ctx.beginPath(); ctx.ellipse(0, 0, 103, 86, 0, 0, TAU); ctx.clip();
    ctx.translate(yaw * 25, pitch * 19);
    // 海豹色面罩 + 倒 V 白鼻梁
    for (const s of [-1, 1]) {
      const m = ctx.createRadialGradient(s * 44, -14, 14, s * 50, -22, 82);
      m.addColorStop(0, P.seal); m.addColorStop(0.62, P.seal2); m.addColorStop(1, 'rgba(160,122,98,0.1)');
      ctx.fillStyle = m; ctx.beginPath();
      ctx.moveTo(s * 7, -110); ctx.quadraticCurveTo(s * 6, -40, s * 15, -8); ctx.quadraticCurveTo(s * 22, 28, s * 52, 33);
      ctx.quadraticCurveTo(s * 92, 28, s * 108, -22); ctx.lineTo(s * 100, -120); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,253,248,0.96)'; ctx.beginPath(); ctx.ellipse(0, 40, 41, 28, 0, 0, TAU); ctx.fill();
    // 腮红
    const bl = 0.32 + cat.bliss * 0.6;
    for (const s of [-1, 1]) {
      const b = ctx.createRadialGradient(s * 66, 36, 1, s * 66, 36, 25);
      b.addColorStop(0, 'rgba(255,132,128,' + bl + ')'); b.addColorStop(1, 'rgba(255,132,128,0)');
      ctx.fillStyle = b; ctx.fillRect(s * 66 - 26, 10, 52, 52);
    }
    eye(ctx, -1, f, yaw); eye(ctx, 1, f, yaw);
    mouth(ctx, f.mouth, cat.time);
    ctx.restore();

    ctx.save(); ctx.translate(yaw * 25, pitch * 19); // 胡须
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(90,60,45,0.55)'; ctx.shadowBlur = 2;
    ctx.beginPath();
    for (const s of [-1, 1]) for (const k of [-1, 0, 1]) {
      const d = cat.ears * 6 - cat.bliss * 7;
      ctx.moveTo(s * 34, 37 + k * 6); ctx.quadraticCurveTo(s * 80, 31 + k * 11 + d, s * 124, 38 + k * 17 + d + Math.sin(cat.time * 2 + k) * 2);
    }
    ctx.stroke(); ctx.restore();

    ctx.beginPath(); // 额前呆毛
    for (const k of [-1, 0, 1]) lock(ctx, k * 10 + yaw * 14, -78 + pitch * 6, -Math.PI / 2 + k * 0.5 + yaw * 0.25, 27, 6, 0.4 * k);
    ctx.lineJoin = 'round'; ctx.strokeStyle = '#C9A882'; ctx.lineWidth = 3.6; ctx.stroke(); ctx.fillStyle = '#FFF7EA'; ctx.fill();
    if (cat.hat > 0.01) RG.Props.hat(ctx, yaw * 8, -70, cat.hat);
  }

  // 头要往上拱 / 下巴、左右腮要蹭时的极简暗示：几道小弧线 + 发光
  function wantHint(ctx, cat) {
    const a = cat.lean * (1 - cat.bliss) * 0.9;
    if (a < 0.05) return;
    const d = RG.DIR[cat.want], base = Math.atan2(d[1], d[0]), pulse = (cat.time * 1.5) % 1;
    ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) {
      const k = (pulse + i * 0.5) % 1, r = 110 + k * 26;
      ctx.globalAlpha = a * Math.sin(k * Math.PI) * 0.9; ctx.strokeStyle = '#FF9C93'; ctx.lineWidth = 6 - k * 2;
      ctx.beginPath(); ctx.ellipse(0, 0, r, r * (d[1] < 0 ? 1.1 : 0.92), 0, base - 0.42, base + 0.42); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  RG.drawCat = function (ctx, cat, opt) {
    const still = opt && opt.portrait;
    const lift = -46 * cat.stand + (cat.stand > 0.1 ? -Math.abs(Math.sin(cat.walk)) * 5 : 0);
    const cloud = cat.cloud > 0.03, sq = still ? 0 : U.clamp(cat.sq.x, -0.3, 0.3);
    ctx.save(); ctx.translate(cat.x, cat.y);
    ctx.fillStyle = 'rgba(94,52,36,0.24)'; // 影子
    ctx.beginPath(); ctx.ellipse(0, 4, (cloud ? 215 : 262) * (1 - sq * 0.3), 25, 0, 0, TAU); ctx.fill();

    ctx.save();
    ctx.scale(1 - sq * 0.55, 1 + sq);
    if (cat.stand > 0.1) ctx.rotate(Math.sin(cat.walk) * 0.022); // 骄傲地扭
    ctx.translate(0, lift);
    let sx = -cat.turn; if (Math.abs(sx) < 0.16) sx = sx < 0 ? -0.16 : 0.16;
    ctx.save(); ctx.scale(sx, 1 + (1 - Math.abs(sx)) * 0.07);
    if (!cloud) {
      tail(ctx, cat);
      const b = cat.bellyT;
      if (b < 0.5) {
        ctx.scale(1, (1 - b * 0.9) * (1 - cat.crouch * 0.24));
        sideBody(ctx, cat); ruff(ctx, cat); flowHint(ctx, cat);
      } else { ctx.scale(1, 0.45 + b * 0.55); bellyBody(ctx, cat); }
    }
    ctx.restore();
    if (cloud) cloudBody(ctx, cat);

    if (cat.swipe) { // 拍飞梳子的一巴掌
      const s = cat.swipe, f = cat.facing;
      ctx.lineCap = 'round'; ctx.strokeStyle = '#C5A37F'; ctx.lineWidth = 60;
      const x1 = f * (s < 0 ? 215 + s * 40 : 215 + s * 150), y1 = s < 0 ? -110 + s * 170 : -170 + s * 30;
      ctx.beginPath(); ctx.moveTo(f * 165, -70); ctx.quadraticCurveTo(f * 230, -90, x1, y1); ctx.stroke();
      ctx.strokeStyle = P.cream; ctx.lineWidth = 54; ctx.stroke();
      paw(ctx, x1, y1, 38, 34, f * 1.2, true);
    }
    let hx = cat.hx.x, hy = cat.hy.x, roll = cat.roll.x;
    if (cloud) { const k = U.clamp01(cat.cloud); hx = U.lerp(hx, 0, k); hy = U.lerp(hy, -218, k) + Math.sin(cat.time * 2.2) * 3; roll = Math.sin(cat.time * 1.6) * 0.05; }
    ctx.translate(hx, hy); ctx.rotate(roll);
    if (!still) wantHint(ctx, cat);
    head(ctx, cat);
    ctx.restore(); ctx.restore();
  };
  RG.drawPaw = paw; RG.lockPath = lock;
})(globalThis.RG = globalThis.RG || {});
