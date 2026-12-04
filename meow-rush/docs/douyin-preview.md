# 橘猫冲出糖果潮 · 抖音小游戏真机预览

抖音首发候选版 `V1.1.0` 启用新版战斗和五关节奏。`V1.1.6` 预览版更新抖音端音效，新存档从薄荷草地开始，通关后依次解锁另外四关。H5 用 `?redesign=1` 验证新版玩法，微信 `1.0.0` 使用首版玩法。

## 构建和导入

在 `meow-rush/` 下用 Node.js 20 或更新版本运行，将示例值替换为项目的抖音小游戏 AppID。

```powershell
node tools/build-minigame.cjs --platform douyin --appid tt0123456789abcdef01
```

输出目录为 `dist/douyin/`。打开抖音开发者工具，选择导入「小游戏」，导入该目录。真实 AppID 由构建命令写入本地输出目录。也可以在已登录的 IDE 上执行以下命令导入。

```powershell
douyinide open-project-window -c Codex --path (Resolve-Path dist/douyin).Path --type microgame
```

已登录开发者工具后，可以用 CLI 生成真机预览码。

```powershell
$previewCode = Join-Path $env:TEMP 'meow-rush-douyin-v1.1.6-qr.png'
douyinide create-preview-qrcode -c Codex --path (Resolve-Path dist/douyin).Path --output $previewCode --disable-cache
```

生成普通扫码预览码后，手机可用有测试权限的抖音账号再次扫码，电脑端开发者工具可以关闭。预览码有有效期，以 IDE 提示和扫码结果为准。修改共享源码后，先重新构建 `dist/douyin/`，再生成新码。需要连续真机调试时，可在 IDE 的「真机 → 推送至设备」扫码建立连接，更新后使用「推送并预览」。 [抖音开发小游戏指引](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/guide/minigame/develop/) · [抖音开发者工具 Lite 模式](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/dev-tools/lite-mode)

## 真机验收

首次扫码前，在抖音开放平台打开「开发 → 开发设置 → 测试管理 → 配置设备」，点「添加设备」。用要试玩的手机和抖音账号扫描设备绑定码。绑定后用同一个账号扫描游戏预览码。 [抖音真机调试指引](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/dev-tools/game-debug/real-machine-adjust)

1. 在 IDE 点击「预览」，用有测试权限的抖音账号扫码。标题应为「橘猫冲出糖果潮」，素材状态为 `8/8`。
2. 检查单指轻推、持续拖动、松手、灵敏度、升级和音效。战斗中切到后台再回来，应先显示暂停。
3. 从第一关开始验证怪潮预告、Boss 方向提示、胜负结算、下一关解锁与重玩。第五关胜利显示「五关全部通关」。回到标题页验证首通解锁的围巾和星尾，重启后确认装扮、金币、强化、灵敏度和关卡进度。
4. 在支持侧边栏的抖音客户端，从标题页进入「侧边栏奖励」，点击「去首页侧边栏」，从侧边栏点击游戏进入后领取 20 金币。再次进入游戏，确认奖励只到账一次。未上线项目可按官方技术指南在手机开发者模式为全入口指定预览版本。 [侧边栏复访技术指南](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/open-ability/Introduction-for-tech)

2026-12-04 已在模拟器看到标题页素材 `8/8`，并生成 `V1.1.0` 真机预览码。固定种子的三套升级策略各完成五关。H5 触屏模拟走通五关选择、拖动与松手、后台暂停、第五关结算，以及装扮和进度重启保留。抖音真机触控、音效及侧边栏回访待验收。

`V1.1.1` 的第三关固定种子 3 在约 1:45 的同一帧，Canvas 图片绘制调用从 107 次降至 11 次，结算仍为击杀 431、耗时约 2:40。优先真机复测 1:15 的软糖怪潮和约 1:43 的侧翼快怪。糖晶星尾在装扮页可预览，实战星弹带紫色拖尾。

`V1.1.2` 的第四关固定种子 4，在相同输入策略下同时存活的怪物峰值从 320 只降至 135 只。三套升级策略各完成五关。真机优先复测约 1:42 的薄荷怪合围与 2:14 的 Boss 登场。点「点击开始」时应有提示音，右上角扬声器开关可用，切后台应停止音效。抖音包使用原生音频接口播放本地音效。 [抖音音频开发指引](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/basic-function/audio)

`V1.1.3` 复用空间网格分组与战斗列表，抖音端根据连续帧耗时降低画布倍率和装饰粒子数量，必要时按 30 FPS 绘制。战斗仍使用每秒 60 步的固定步长，单帧最多补算 4 步。模拟掉帧验证两次降档、暂停恢复和非战斗状态的画质恢复。三套策略的五关结算与 `V1.1.2` 一致，原设备实测待验证。

`V1.1.4` 从标题页和暂停页的「玩法」可查看单项技能、组合进化和永久强化。暂停时显示本局武器等级与进化条件，流星雨就绪进度显示在战斗底部的星弹图标下。结算卡片显示当前基础值和购买后的数值，购买后刷新显示并写入本地进度。

`V1.1.5` 在标题页「强化」按钮显示金币余额，可直接查看和购买永久强化，购买从下一局生效。暂停页提供属性查阅。可可探险帽独立装备，可搭配任意一种服装，旧档上的帽子会迁移到头饰。

`V1.1.6` 在开局、受击和通关使用三段经过剪辑的 CC0 猫叫。拾取与升级使用新的短铃，连杀音拉开间隔。音频为本地 44.1 kHz MP3，开局、通关、静音和切后台可用于试听。 [猫叫素材来源](https://opengameart.org/content/cat-purr-meow)
