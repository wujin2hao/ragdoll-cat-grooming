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

## 本地运行与结构

双击 `index.html` 就能玩，不需要构建，也没有任何外部依赖。

| 文件 | 职责 |
|---|---|
| `src/config.js` | **全部手感与平衡参数**，调手感只改这里 |
| `src/fur.js` | 四个梳毛区的毛簇与毛流方向 |
| `src/cat.js` | 猫的姿态（先转头再转身）、情绪与表情 |
| `src/game.js` | 刷毛判定、左手、耐心、胜负，不依赖 DOM |
| `src/audio.js` | Web Audio 程序化音效 |
| `src/fx.js` | 粒子与飞行毛团 |
| `src/draw-cat.js` / `draw-props.js` / `renderer.js` | Canvas 绘制 |
| `src/main.js` | 输入绑定、HUD 与主循环 |

自检：`node tests/logic.test.js`（无需安装任何东西）。浏览器测试 `tests/page.test.js` 和出图脚本 `tests/shots.js` 需要的开发依赖写在各自文件开头。

## 设计文档归档（`docs/`）

- [00_布偶猫梳毛_核心设计案（收敛版）.md](./docs/00_布偶猫梳毛_核心设计案（收敛版）.md)
- [01_决策演变记录_从想法到收敛.md](./docs/01_决策演变记录_从想法到收敛.md)
- [02_讨论记录_与Claude创意设计负责人（Opus 5.6 high）.md](./docs/02_讨论记录_与Claude创意设计负责人（Opus 5.6 high）.md)
- [03_历史讨论归档_前期与Codex碰撞记录.md](./docs/03_历史讨论归档_前期与Codex碰撞记录.md)
