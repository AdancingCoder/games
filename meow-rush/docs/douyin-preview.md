# 橘猫冲出糖果潮 · 抖音小游戏真机预览

抖音和微信共用五关、战斗配置及本地 PNG 素材。新存档从薄荷草地开始，通关后依次解锁另外四关。

## 构建和导入

在 `meow-rush/` 下用 Node.js 20 或更新版本运行，将示例值替换为项目的抖音小游戏 AppID。

```powershell
node tools/build-minigame.cjs --platform douyin --appid tt0123456789abcdef01
```

输出目录为 `dist/douyin/`。打开抖音开发者工具，选择导入「小游戏」，导入该目录。真实 AppID 由构建命令写入本地输出目录。也可以在已登录的 IDE 上执行以下命令导入。

```powershell
douyinide open-project-window -c Codex --path (Resolve-Path dist/douyin).Path --type microgame
```

## 真机验收

首次扫码前，在抖音开放平台打开「开发 → 开发设置 → 测试管理 → 配置设备」，点「添加设备」。用要试玩的手机和抖音账号扫描设备绑定码。绑定后用同一个账号扫描游戏预览码。 [抖音真机调试指引](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/dev-tools/game-debug/real-machine-adjust)

1. 在 IDE 点击「预览」，用有测试权限的抖音账号扫码。标题应为「橘猫冲出糖果潮」，素材状态为 `8/8`。
2. 检查单指轻推、持续拖动、松手、灵敏度、升级和音效。战斗中切到后台再回来，应先显示暂停。
3. 从第一关开始验证胜负结算、重玩、下一关解锁和选关。第五关胜利显示「五关全部通关」。重启后确认金币、强化、灵敏度和关卡进度。
4. 在支持侧边栏的抖音客户端，从标题页进入「侧边栏奖励」，点击「去首页侧边栏」，从侧边栏点击游戏进入后领取 20 金币。再次进入游戏，确认奖励只到账一次。未上线项目可按官方技术指南在手机开发者模式为全入口指定预览版本。 [侧边栏复访技术指南](https://developer.open-douyin.com/docs/resource/zh-CN/mini-game/develop/guide/open-ability/Introduction-for-tech)

已通过 IDE 生成五关版预览码。模拟器重新编译后标题页显示素材 `8/8`。测试中的模拟平台 API 已覆盖五关结算、切后台暂停和复访金币发放。真机触控、音效及侧边栏回访待验收。
