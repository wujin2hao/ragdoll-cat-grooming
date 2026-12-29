/* 全部手感 / 平衡参数集中在这里。调手感只改这个文件。 */
(function (RG) {
  'use strict';

  RG.CFG = {
    // 设计分辨率：世界坐标固定 1280x720，渲染时等比缩放
    stage: { w: 1280, h: 720 },
    cat: { x: 640, y: 590 },
    // 固定前侧 3/4 斜俯视。ppu：猫中心深度处 1 世界单位对应多少设计像素
    cam: { pitch: 35, fov: 28, ppu: 103, target: [0.1, 1.74, 0] },
    basket: { x: 1138, y: 622 },

    // ── 右手：一笔三段 ─────────────────────────────
    brush: {
      radius: 0.42,        // 梳子有效半径（世界单位，沿猫身表面）
      touch: 0.42,         // 离最近毛簇多远以内算“贴着毛”
      grazing: 0.2,        // 视线与表面法线夹角余弦低于它：掠射，不奖不罚
      jump: 0.45,          // 相邻采样视深跳变超过它：断触，重新建立基准
      followAir: 42,       // 悬空时梳子跟手速度（越大越跟手）
      followFur: 25,       // 陷进毛里的跟手速度（越小阻尼越重）
      followReverse: 11,   // 逆毛时的卡顿感
      gain: 0.0074,        // 每滑动 1px 对毛簇的梳顺量
      strokeCap: 0.42,     // 单笔对同一簇毛的梳顺上限（逼玩家抬手再来一笔）
      snap: 0.8,           // 毛簇梳到这个程度直接算顺
      zoneSnap: 0.9,       // 区域梳到这个程度，抬手时自动收尾，避免满屏找最后一根毛
      minPop: 0.5,         // 至少梳下这么多毛才会“啵”
      bellyBonus: 1.5      // 肚皮：高收益
    },

    // ── 顺逆毛判定 ────────────────────────────────
    flow: {
      dot: 0.35,           // >0.35 顺；<-0.35 逆；之间横刷不奖不罚
      grace: 45,           // 逆毛前 45px 只炸毛瞪眼，不扣耐心
      ramp: 220,           // 之后再滑 220px 扣到最狠
      rateMin: 0.02,       // 每 px 扣耐心（刚过宽限）
      rateMax: 0.085,      // 每 px 扣耐心（持续硬蹭）
      hiss: 170            // 逆毛滑到这么远，从“唔”升级成“嘶”
    },

    // ── 猫的转身节奏 ──────────────────────────────
    turn: {
      telegraph: 0.58,     // 先转头：预兆时长
      body: 0.30,          // 再转身
      upTelegraph: 0.20,
      bellyTelegraph: 0.36,
      pose: 0.28,
      homeMin: 1.8,        // 松开猫条后多久开始回正
      homeMax: 2.5
    },

    // ── 耐心 ──────────────────────────────────────
    patience: {
      max: 100,
      idle: 1.3,           // 每秒自然下降
      treat: 4.2,          // 按住猫条时每秒下降
      scratch: 9.5,        // 挠对位置每秒回升
      bellyEnter: 55,      // 肯翻肚皮的门槛
      bellyKeep: 35        // 翻着的时候低于这个值会自己爬起来
    },

    want: { min: 3.4, max: 5.4 } // 每隔几秒换一个想被挠的部位
  };

  // ── 通用小工具 ──────────────────────────────────
  const U = RG.U = {
    TAU: Math.PI * 2,
    clamp: (v, a, b) => (v < a ? a : v > b ? b : v),
    clamp01: v => (v < 0 ? 0 : v > 1 ? 1 : v),
    lerp: (a, b, t) => a + (b - a) * t,
    // 与帧率无关的指数逼近
    damp: (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt)),
    rand: (a, b) => a + Math.random() * (b - a),
    pick: arr => arr[(Math.random() * arr.length) | 0],
    smooth: t => t * t * (3 - 2 * t),
    angDiff(a, b) {
      let d = (b - a) % U.TAU;
      if (d > Math.PI) d -= U.TAU;
      if (d < -Math.PI) d += U.TAU;
      return d;
    },
    // 固定种子的伪随机，用于每帧必须一致的装饰细节
    hash(n) {
      const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
      return s - Math.floor(s);
    },
    mix(a, b, t) {
      const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
      const c = sh => Math.round(U.lerp((pa >> sh) & 255, (pb >> sh) & 255, t));
      return 'rgb(' + c(16) + ',' + c(8) + ',' + c(0) + ')';
    }
  };

  // 弹簧：所有 Q 弹感的来源
  RG.Spring = class {
    constructor(x, k, c) { this.x = x; this.v = 0; this.to = x; this.k = k; this.c = c; }
    step(dt) {
      let n = Math.max(1, Math.ceil(dt / 0.008));
      const h = dt / n;
      while (n--) {
        this.v += ((this.to - this.x) * this.k - this.v * this.c) * h;
        this.x += this.v * h;
      }
      return this.x;
    }
    set(x) { this.x = this.to = x; this.v = 0; }
  };
})(globalThis.RG = globalThis.RG || {});
