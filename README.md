# 布偶猫梳毛 · Ragdoll Cat Grooming

> **右手鼠标从头往尾顺毛刷，左手用 `WASD` 挠痒哄猫、按 `Space` 换猫条勾它转身；猫一转，顺逆毛就反过来——在它翻脸之前把毛梳完！**

🎮 **在线试玩（GitHub Pages）**：https://wujin2hao.github.io/ragdoll-cat-grooming/

## 操控方式

- **右手（鼠标左键按住拖动）**：从头往尾顺毛刷，抬手飞出蓬松毛团（“唰—啵”三段手感）；刷反了变逆毛会炸毛掉耐心。
- **左手（`WASD` 按住）**：控制猫头旁的弹性左手，方向永远以屏幕为准。
- **左手（`Space` 空格键）**：切换 **「挠痒手势」↔「拿猫条」**
  - **挠痒手势**：看猫把头往哪边拱，按住对应 `W/A/S/D` 挠它回耐心。
  - **拿猫条**：`A/D` 勾猫左右转身露毛、`W` 勾抬头露大围脖、`S` 压低诱猫（耐心高时翻倒露肚皮）。
- **`R` 键**：一键秒重开。

- **`M` 键**：静音 / 恢复。

## 本地运行

双击 `index.html` 就能玩：不需要构建、不需要服务器、断网也行。需要支持 WebGL 2 的浏览器（近几年的 Chrome / Edge / Firefox，并开启硬件加速）。

## 结构

真 3D：猫在空间里真实转身、抬头、翻肚皮，两侧侧腹是两组独立的毛。游戏逻辑不依赖 DOM 和 three.js，可以直接在 node 里跑。

| 文件 | 职责 |
|---|---|
| `src/config.js` | **全部手感与平衡参数**，调手感只改这里 |
| `src/rig.js` | 猫的解析形体、姿态、固定相机与射线拾取。**逻辑和画面共用的唯一几何真相** |
| `src/fur.js` | 四个梳毛区的毛簇与毛流方向 |
| `src/cat.js` | 猫的状态机（先转头再转身）、情绪与表情 |
| `src/game.js` | 刷毛判定、左手、耐心、胜负 |
| `src/audio.js` | Web Audio 程序化音效 |
| `src/fx.js` | 粒子与飞行毛团的数据 |
| `src/fur3d.js` | 实例化绒毛与着色器 |
| `src/cat3d.js` / `src/props3d.js` | 猫、房间、梳子、左手、篮子、粒子的模型 |
| `src/view3d.js` | 渲染器、灯光、双面发型照、画质自适应、上下文恢复 |
| `src/main.js` | 输入绑定、HUD 与主循环 |
| `vendor/three.iife.js` | three.js 0.188.0（MIT），只含用到的部分 |

**顺逆毛怎么判**：从指针发一条射线，取最近的可见表面（头挡住就是挡住，刷不到背后）；把笔画方向和“从头到尾”的毛流投到同一个切平面里比较。距离按 1280×720 的设计像素累计，与窗口大小、DPR、帧率无关。

## 开发

```bash
npm i                        # 只装开发工具，游戏本体不需要
node tests/logic.test.js     # 逻辑、几何与平衡，几秒，不需要 npm i
node tests/page.test.js      # 真实浏览器端到端，约 1 分钟，用系统 Chrome
node tests/perf.js           # 1080p 性能分段实测，约 40 秒，请单独跑；每次结果追加到 node_modules/.shots/perf-log.jsonl
node tests/shots.js          # 各状态实帧出图到 node_modules/.shots/
npm run vendor               # 重建 vendor/three.iife.js（版本锁在 package-lock.json）
```

`RG_CHANNEL=msedge` 换浏览器，`RG_SOFT=1` 用软件渲染（只看功能，不看性能）。

## 设计文档归档（`docs/`）

- [00_布偶猫梳毛_核心设计案（收敛版）.md](./docs/00_布偶猫梳毛_核心设计案（收敛版）.md)
- [01_决策演变记录_从想法到收敛.md](./docs/01_决策演变记录_从想法到收敛.md)
- [02_讨论记录_与Claude创意设计负责人（Opus 5.6 high）.md](./docs/02_讨论记录_与Claude创意设计负责人（Opus 5.6 high）.md)
- [03_历史讨论归档_前期与Codex碰撞记录.md](./docs/03_历史讨论归档_前期与Codex碰撞记录.md)
