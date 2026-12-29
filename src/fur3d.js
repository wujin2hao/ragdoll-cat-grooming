/* 实例化绒毛：每一撮是一片不透明的弯曲锥形叶片，弯曲全在顶点着色器里完成。
 * 不用透明贴图，因此没有排序和叠绘问题；阴影用同一段变形代码，不会脱节。
 *
 * aState = (g 梳顺, br 炸起, press 压陷, shine 流光)，是唯一的动态状态。 */
(function (RG) {
  'use strict';
  const T = THREE;

  // 一撮毛：x 横向(-1..1)，y 沿毛长(0..1)，z 中脊隆起
  function lockGeometry() {
    const rows = [[0, 0.6], [0.25, 1], [0.55, 0.98], [0.82, 0.6], [1, 0.05]], pos = [], idx = [];
    for (const [t, w] of rows) for (const x of [-1, 0, 1]) pos.push(x * w, t, x ? 0 : 0.5 * w);
    for (let r = 0; r < rows.length - 1; r++) for (let c = 0; c < 2; c++) {
      const a = r * 3 + c, b = a + 1, d = a + 3, e = d + 1;
      idx.push(a, b, d, b, e, d);
    }
    return { pos: new Float32Array(pos), idx };
  }

  const HEAD = `
    attribute vec3 aPos, aNrm, aFlow, aMess, aCol; attribute vec4 aSeed, aState;
    uniform float uTime, uCloud;
    void furXf(vec3 q, out vec3 P, out vec3 Nn, out vec3 Tn) {
      float g = smoothstep(0., 1., aState.x), br = aState.y, pr = aState.z, t = q.y;
      vec3 d = normalize(mix(aMess, aFlow, g) + aFlow * .01);
      float lift = mix(.62 + .62 * aSeed.z, .17 + .10 * aSeed.z, g);
      lift = mix(lift, 1.4, br); lift = mix(lift, .05, pr * .92); lift = mix(lift, .85, uCloud * .8);
      float len = aSeed.x * (mix(.86, 1., g) + .42 * br) * (1. + .3 * uCloud);
      float wid = aSeed.y * mix(.82, 1.12, g) * (1. - .25 * br) * (1. + .2 * uCloud);
      vec3 s = normalize(cross(aNrm, d));
      float th = lift * (1. - mix(.15, .8, g) * t);
      vec3 along = d * cos(th) + aNrm * sin(th), up = normalize(aNrm * cos(th) - d * sin(th));
      float sway = sin(uTime * 1.7 + aSeed.w * 9. + aPos.x * 2.) * .03 * t * t;
      P = aPos - aNrm * .06 + along * (t * len) + s * (aSeed.w * (1. - g) * t * t * len * .75 + sway);
      P += s * q.x * wid + up * q.z * wid;
      Nn = normalize(up * mix(.9, .55, g) + s * q.x * mix(1.05, .5, g) + aNrm * mix(.25, 1., g));
      Tn = along;
    }
`;

  // 长在背面的毛撮整片丢掉（留出轮廓附近翘起来的）。预绘与正式绘制必须用同一段，深度才一致
  const CULL = `#include <project_vertex>
    if (dot(normalize(normalMatrix * aNrm), normalize(-mvPosition.xyz)) < -.42) gl_Position = vec4(2., 2., 2., 1.);`;

  function patch(mat, uniforms, lit, cull) {
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, uniforms);
      sh.vertexShader = 'invariant gl_Position;\n' + HEAD + (lit ? 'varying vec3 vCol; varying float vGlow;\n' : '') + sh.vertexShader;
      if (!lit) {
        sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed, fN, fT; furXf(position, transformed, fN, fT);');
        if (cull) sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', CULL);
        return;
      }
      // 毛色与高光逐顶点算好：毛片很小，和逐像素看不出差别，但叠绘时便宜得多
      sh.vertexShader = sh.vertexShader
        .replace('#include <beginnormal_vertex>', 'vec3 fP, objectNormal, fT; furXf(position, fP, objectNormal, fT);')
        .replace('#include <begin_vertex>', 'vec3 transformed = fP;')
        .replace('#include <project_vertex>', CULL + `
          vec3 fV = normalize(-mvPosition.xyz);
          float fg = smoothstep(0., 1., aState.x), ft = position.y;
          // 乱毛：发灰发干、根部发黑，一撮撮分离；顺毛：干净透亮
          vCol = mix(aCol * vec3(.90, .83, .75), aCol, fg) * mix(mix(.58, .88, fg), 1., smoothstep(0., mix(.75, .4, fg), ft));
          // 各向异性高光带：只有顺毛才有，刚刷过时更亮
          float fk = dot(normalize(normalMatrix * fT), normalize(normalize(vec3(-.25, .85, .5)) + fV));
          vGlow = pow(max(0., 1. - fk * fk), 26.) * fg * (.20 + .55 * aState.w) * smoothstep(.1, .5, ft);`);
      sh.fragmentShader = 'varying vec3 vCol; varying float vGlow;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vCol;')
        // 毛片是单层薄片：两面都按朝外的法线受光，否则背面会发黑
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1., .95, .84) * vGlow;');
    };
    mat.customProgramCacheKey = () => 'fur' + lit + !!cull;
    return mat;
  }

  // locks: [{p, n, f, m?, len, wid, col:[r,g,b] 线性}]
  RG.FurLayer = class {
    constructor(locks, uniforms, castShadow) {
      this.uniforms = uniforms;
      const N = this.count = locks.length, L = lockGeometry(), g = new T.InstancedBufferGeometry();
      g.setIndex(L.idx); g.setAttribute('position', new T.BufferAttribute(L.pos, 3));
      g.setAttribute('normal', new T.BufferAttribute(new Float32Array(L.pos.length), 3));
      g.instanceCount = N;
      const at = (name, n, fn) => {
        const a = new Float32Array(N * n); locks.forEach((k, i) => a.set(fn(k, i), i * n));
        const b = new T.InstancedBufferAttribute(a, n); g.setAttribute(name, b); return b;
      };
      this.pos = at('aPos', 3, k => k.p); this.nrm = at('aNrm', 3, k => k.n); this.flow = at('aFlow', 3, k => k.f);
      at('aMess', 3, k => k.m || k.f); at('aCol', 3, k => k.col);
      at('aSeed', 4, (k, i) => [k.len, k.wid, RG.U.hash(i + 3), RG.U.hash(i + 77) * 2 - 1]);
      this.state = at('aState', 4, k => [k.g === undefined ? 1 : k.g, 0, 0, 0]); this.state.setUsage(T.DynamicDrawUsage);
      const mat = patch(new T.MeshLambertMaterial({ side: T.DoubleSide }), uniforms, true);
      this.mesh = new T.Mesh(g, mat);
      this.mesh.frustumCulled = false; // 顶点在着色器里移动，静态包围盒不可信
      this.mesh.receiveShadow = true; this.mesh.castShadow = !!castShadow;
      // 毛撮顺序已打散，投影只画前一半：影子看不出差别，省掉一半阴影开销
      this.mesh.onBeforeShadow = () => { g.instanceCount = N >> 1; }; this.mesh.onAfterShadow = () => { g.instanceCount = N; };
      if (castShadow) this.mesh.customDepthMaterial = patch(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide }), uniforms, false);
    }
    // 只写深度的预绘：毛片叠得厚，先定下最前一层，正式绘制时每个像素只算一次光照
    prepass() {
      const mat = patch(new T.MeshDepthMaterial({ side: T.DoubleSide, colorWrite: false }), this.uniforms, false, true);
      const m = new T.Mesh(this.mesh.geometry, mat); m.frustumCulled = false; m.renderOrder = -1; return m;
    }
    dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); if (this.mesh.customDepthMaterial) this.mesh.customDepthMaterial.dispose(); }
  };
})(globalThis.RG = globalThis.RG || {});
