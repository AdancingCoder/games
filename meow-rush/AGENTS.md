# 喵喵冲冲冲开发规范

本文件适用于 `meow-rush/`。共享约定见上一级 [AGENTS.md](../AGENTS.md)。

## 当前项目

- 游戏是竖屏 H5 Canvas 原型，主循环是单指走位、自动攻击、拾取经验、升级三选一和挑战 Boss。首关目标约三分钟。
- 游戏入口是 `prototypes/meow-rush/index.html`，数值和章节配置在 `prototypes/meow-rush/config.js`，素材来源记录在 `prototypes/meow-rush/assets/provenance.yaml`。玩法交互以当前代码为准，策划参考 `design/game-brief.md` 和 `prototypes/meow-rush/brief.md`。
- 从 `meow-rush/` 启动 Codex。开发入口和验证步骤以本文件为准，现有 Game Studios 文件留作工作流参考。Git 命令作用于上一级 `games` 仓库。

## 当前里程碑

- 微信和抖音首发共用五关，按通关进度逐关解锁。保留 H5 作为回归入口。验证启动、素材、单指触控、音频、本地存档、切后台恢复和第五关结算。
- 第一版按免费单机、每关约三分钟、有完整胜负闭环来做。微信先走审核和发布，抖音并行准备软著和提审材料。

## 本地运行和验证

在 `meow-rush/` 下启动本地静态服务器：

```powershell
python -m http.server 8000 --bind 0.0.0.0 --directory prototypes/meow-rush
```

打开 `http://127.0.0.1:8000/`。用鼠标拖动或键盘走位，可加 `?seed=1` 复现随机序列。当前原型为静态文件，`tools/asset-pipeline/` 的 npm 依赖用于素材处理。

- 调数值时优先改 `config.js`。涉及触控、战斗或存档时，按改动检查首次操作、升级、Boss、结算、重开和刷新后的进度。
- 用 `node --test tests/run.test.cjs` 回归进化星弹、Boss 结算、爱心掉落和经验节奏。
- 修改素材时同步检查游戏实际引用及来源记录。修改发布包时从原型源文件重新生成 `dist/`。

## 小游戏

- 各端入口为 `wechat/game.js`、`douyin/game.js`、`prototypes/meow-rush/h5.js`。三端共用 `run.js` 战斗与关卡逻辑、`meow-game.js` Canvas 界面、`config.js` 数值配置及 PNG 素材。微信和抖音共用 `mini-game.js` 输入与生命周期适配。
- 在 `meow-rush/` 下运行 `node tools/build-wechat.cjs`，再把 `dist/wechat/` 导入微信开发者工具。构建、导入、真机预览与验收记录见 [微信小游戏移植说明](docs/wechat-preview.md)。
- 抖音使用 `node tools/build-minigame.cjs --platform douyin --appid <抖音小游戏AppID>` 生成 `dist/douyin/`。构建、导入及真机验收见 [抖音小游戏移植说明](docs/douyin-preview.md)。
- 微信和抖音的项目资料、提审待办与发布进度见 [发布计划与进度](docs/release.md)。
