# 喵喵冲冲冲开发规范

本文件适用于 `meow-rush/`。共享约定见上一级 [AGENTS.md](../AGENTS.md)。

## 当前项目

- 游戏是竖屏 H5 Canvas 原型，主循环是单指走位、自动攻击、拾取经验、升级三选一和挑战 Boss。首关目标约三分钟。
- 游戏入口是 `prototypes/meow-rush/index.html`，数值和章节配置在 `prototypes/meow-rush/config.js`，素材来源记录在 `prototypes/meow-rush/assets/provenance.yaml`。玩法交互以当前代码为准，策划参考 `design/game-brief.md` 和 `prototypes/meow-rush/brief.md`。
- 从 `meow-rush/` 启动 Codex。开发入口和验证步骤以本文件为准，现有 Game Studios 文件留作工作流参考。Git 命令作用于上一级 `games` 仓库。

## 当前里程碑

- 先用现有 JS/Canvas 原型做微信小游戏的一关移植验证，保留 H5 作为回归入口。先验证包能启动、资源能加载、触控可用，再检查音频、本地存档及切后台和恢复。保留一套可重复的构建、导入和真机预览步骤。
- 第一版按免费单机、约三分钟、有一个完整胜负闭环来做。开发与主体、AppID 和提审材料核对可并行。微信链路走通后，再移植抖音并根据试玩数据优化 MVP。

## 本地运行和验证

在 `meow-rush/` 下启动本地静态服务器：

```powershell
python -m http.server 8000 --bind 0.0.0.0 --directory prototypes/meow-rush
```

打开 `http://127.0.0.1:8000/`。用鼠标拖动或键盘走位，可加 `?seed=1` 复现随机序列。当前原型为静态文件，`tools/asset-pipeline/` 的 npm 依赖用于素材处理。

- 调数值时优先改 `config.js`。涉及触控、战斗或存档时，按改动检查首次操作、升级、Boss、结算、重开和刷新后的进度。
- 修改素材时同步检查游戏实际引用及来源记录。修改发布包时从原型源文件重新生成 `dist/`。
