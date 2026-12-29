/* WebGL 视图：唯一的渲染器、相机同步、灯光阴影、双面照、画质自适应、上下文生命周期。 */
(function (RG) {
  'use strict';
  const T = THREE, U = RG.U, V = RG.V, C = RG.CFG, R = RG.Rig, cam = R.cam;
  // 画质档：依次降像素比、阴影，绝不动逻辑毛簇
  const TIERS = [{ px: 2, shadow: true }, { px: 1.25, shadow: true }, { px: 1, shadow: true }, { px: 0.8, shadow: true }, { px: 0.7, shadow: false }];

  RG.Renderer = class {
    constructor(canvas, hooks) {
      const attrs = { antialias: true, alpha: false, powerPreference: 'high-performance' }, gl = canvas.getContext('webgl2', attrs);
      if (!gl) throw new Error('WebGL2 unavailable');
      this.cv = canvas; this.hooks = hooks || {}; this.lost = false; this.dead = false;
      this.on = { webglcontextlost: e => { e.preventDefault(); if (this.dead) return; this.lost = true; if (this.hooks.lost) this.hooks.lost(); },
        webglcontextrestored: () => { if (this.dead) return; this.lost = false; this.cat.fur.state.needsUpdate = true; this.resize(this.w, this.h, this.rawDpr); this.warmup(); if (this.hooks.restored) this.hooks.restored(); } };
      const r = this.gl = new T.WebGLRenderer(Object.assign({ canvas, context: gl }, attrs));
      for (const k in this.on) canvas.addEventListener(k, this.on[k]); // 排在 three 自己的监听之后：先由它恢复状态
      r.outputColorSpace = T.SRGBColorSpace; r.toneMapping = T.NoToneMapping; r.setClearColor('#F6D8B6');
      r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; r.info.autoReset = false;

      const s = this.scene = new T.Scene();
      s.add(this.sky = new T.HemisphereLight('#FFF6EA', '#D9A98A', 1.75));
      const sun = this.sun = new T.DirectionalLight('#FFF1DC', 2.1); sun.position.set(-4.5, 9.5, 6); sun.target.position.set(0, 0.8, 0); sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -6.6, right: 6.6, top: 5.6, bottom: -5.6, near: 1, far: 24 }); sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.06; sun.shadow.radius = 2; sun.shadow.intensity = 0.62;
      s.add(sun, sun.target);
      this.room = RG.Room(); this.cat = new RG.CatView(); this.props = new RG.PropsView();
      s.add(this.room, this.cat.root, this.props.root);
      this.camera = new T.PerspectiveCamera(cam.fov, 1, 0.5, 60); this.aim(this.camera, cam.target, cam.dist);
      this.photoCam = new T.PerspectiveCamera(20, 1, 0.5, 60);
      this.tier = 0; this.slow = 0; this.quick = 0;
    }

    aim(c, target, dist) { c.position.set(...V.add(target, cam.fwd, -dist)); c.up.set(0, 1, 0); c.lookAt(...target); c.updateMatrixWorld(); }

    resize(w, h, dpr) {
      this.w = w; this.h = h; this.rawDpr = dpr || 1;
      const t = TIERS[this.tier];
      this.dpr = this.tier ? Math.min(this.rawDpr, t.px) : Math.min(this.rawDpr, 2);
      this.scale = Math.min(w / C.stage.w, h / C.stage.h);
      this.gl.setPixelRatio(this.dpr); this.gl.setSize(w, h, false);
      // 以设计画面居中等比适配：多出来的边只是看见更多房间
      const half = Math.tan(cam.fov * Math.PI / 360);
      this.camera.fov = 2 * Math.atan(half * (h / this.scale) / C.stage.h) * 180 / Math.PI; this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    }

    // 预热：把平时藏着的东西（粒子、飘字、帽子、猫条……）都真画一帧，避免第一次“啵”或胜利时才编译着色器
    warmup() {
      const undo = [];
      this.scene.traverse(o => {
        if (!o.visible) { o.visible = true; undo.push(() => (o.visible = false)); }
        if (o.isInstancedMesh && !o.count) { o.count = 1; undo.push(() => (o.count = 0)); }
      });
      this.gl.render(this.scene, this.camera);
      const c = this.cat; for (const m of Object.values(c.mouths)) { c.mouth.geometry = m; this.gl.render(this.scene, this.camera); }
      undo.forEach(f => f());
    }

    // 页面坐标 -> 设计坐标，以画布真实 CSS 边界为准
    toWorld(cx, cy) {
      const b = this.cv.getBoundingClientRect(), s = Math.min(b.width / C.stage.w, b.height / C.stage.h) || 1;
      return [(cx - b.left - b.width / 2) / s + C.stage.w / 2, (cy - b.top - b.height / 2) / s + C.stage.h / 2];
    }

    look(cat, o) { return Object.assign({ face: cat.face, hat: cat.hat, cloud: cat.cloud, puff: cat.puff, time: cat.time }, o); }

    render(game, dt, keepStats) {
      if (this.lost || this.dead) return;
      this.adapt(dt);
      const cat = game.cat, fx = game.fx, t = cat.time, k = fx.shake * fx.shake * 24 / C.cam.ppu;
      this.cat.syncFur(cat.zones); this.cat.apply(cat.rig, this.look(cat)); this.props.update(game, dt || 0.016);
      this.camera.position.set(...V.add(V.add(cam.pos, cam.right, Math.sin(t * 91) * k), cam.up, Math.cos(t * 77) * k)); this.camera.updateMatrixWorld();
      this.sky.intensity = 1.75 + 5 * Math.min(0.85, fx.flash); // 闪白 = 场景瞬间过曝，不加全屏叠层
      if (!keepStats) this.gl.info.reset(); // 拍照那一帧连同照片一起计
      this.gl.render(this.scene, this.camera);
      this.stats = { calls: this.gl.info.render.calls, triangles: this.gl.info.render.triangles };
    }

    // 持续超时才降档；升档要等更久且只在明显富余时，避免来回跳
    adapt(dt) {
      if (!dt || RG.noAdapt) return;
      this.slow = dt > 0.024 ? this.slow + dt : Math.max(0, this.slow - dt * 2); this.quick = dt < 0.0175 ? this.quick + dt : 0;
      if (this.slow > 1.5 && this.tier < TIERS.length - 1) { this.setTier(this.tier + 1); this.cool = (this.cool || 10) * 2; }
      else if (this.tier && this.quick > (this.cool || 20)) this.setTier(this.tier - 1);
    }
    setTier(n) {
      while (n > this.tier && n < TIERS.length - 1 && TIERS[n].px >= this.rawDpr) n++; // 跳过对当前屏幕没有效果的档
      this.tier = n; this.slow = this.quick = 0; this.sun.castShadow = TIERS[n].shadow; this.resize(this.w, this.h, this.rawDpr);
    }

    /* 失败后的“发型照”：用本局真实毛簇状态，换个朝向拍一张。一帧只拍一张。
     * 借主画布渲染并同步拷走；调用者必须在同一帧随后调用 render(game, dt, true) 画回主场景，屏幕上不会出现中间画面。 */
    portrait(game, canvas, facing) {
      if (this.lost || this.dead) return;
      const cat = game.cat, r = this.gl, d = this.dpr, cam2 = this.photoCam;
      const w = canvas.clientWidth || 200, h = canvas.clientHeight || 138, W = Math.min(this.cv.width, Math.round(w * d)), H = Math.min(this.cv.height, Math.round(h * d));
      try {
        r.info.reset(); this.props.root.visible = false; this.cat.syncFur(cat.zones);
        const pose = R.solvePose(Object.assign({}, R.REST, { turn: facing, yaw: { x: facing * 0.3 }, roll: { x: facing * -0.05 }, ears: Math.min(cat.ears, 0.7) }));
        this.cat.apply(pose, this.look(cat, { hat: 0, cloud: 0, puff: 0 }));
        this.aim(cam2, [facing * -0.12, 1.45, 0], 15); cam2.aspect = W / H; cam2.fov = Math.max(17.5, 25.5 / cam2.aspect); cam2.updateProjectionMatrix();
        r.setViewport(0, 0, W / d, H / d); r.setScissor(0, 0, W / d, H / d); r.setScissorTest(true); r.render(this.scene, cam2);
        canvas.width = W; canvas.height = H; canvas.getContext('2d').drawImage(this.cv, 0, this.cv.height - H, W, H, 0, 0, W, H);
      } finally {
        this.props.root.visible = true; r.setScissorTest(false); r.setViewport(0, 0, this.w, this.h); r.setScissor(0, 0, this.w, this.h);
      }
    }

    dispose() {
      this.dead = true;
      for (const k in this.on) this.cv.removeEventListener(k, this.on[k]);
      this.cat.dispose();
      this.scene.traverse(o => { if (o.isInstancedMesh) o.dispose(); if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
      this.gl.dispose();
    }
  };
})(globalThis.RG = globalThis.RG || {});
