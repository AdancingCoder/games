# 喵喵冲冲冲 · 微信小游戏移植说明

微信 `1.2.7` 和抖音 `1.2.7` 共用新版五关、糖潮试炼、技能卡、装扮、音效和存档逻辑。新存档从「薄荷草地」开始，通关后依次解锁「焦糖沙丘」「草莓雪原」「巧克力森林」和「彩虹糖城堡」，首次通关第五关后开放试炼。抖音侧边栏复访和对应奖励由抖音入口提供。

从微信 `1.0.0` 升级时沿用本地金币、强化、灵敏度和已解锁关卡。旧档只能记录第五关已解锁，曾通关的玩家需要在新版再打一次第五关来开放试炼。

## 构建

在 `meow-rush/` 下用 Node.js 20 或更新版本运行，无需安装 npm 依赖。

```powershell
node tools/build-wechat.cjs
```

构建会生成 `dist/wechat/`，其中包括 `game.js`、`game.json`、`project.config.json`、共享 JS、8 张本地 PNG 和 10 段 MP3。默认项目配置使用小游戏游客模式，可在开发者工具内检查。修改后重新构建并在开发者工具里重新编译。微信平台适配改 `wechat/game.js`，共享战斗逻辑改 `prototypes/meow-rush/run.js`，数值改同目录下的 `config.js`。

## 导入和模拟器验收

1. 打开微信开发者工具，选择「导入项目」，目录选 `meow-rush/dist/wechat`。如果界面要求选择开发模式，选「小游戏」。使用构建附带的游客配置即可做本地验收。
2. 点击「编译」，确认顶部显示「小游戏模式」。如果出现找不到 `app.json` 的提示，重新构建后用「小游戏」模式导入同一目录。
3. 确认竖屏标题为「橘猫冲出糖果潮」，画面出现薄荷草地和橘猫，状态显示「素材 8/8」。如果有素材加载失败，控制台会给出对应文件路径。
4. 点击「点击开始」，在草地按住拖动，确认橘猫随拖动方向移动，松手后立即停下。换一个落点再拖，确认摇杆以本次落点为中心。

## 真机预览

1. 用有该小游戏开发权限的微信账号登录开发者工具。在 `meow-rush/` 下重新构建，将示例值替换为自己的小游戏 AppID。每次构建预览包时带上 `--appid`。

   ```powershell
   node tools/build-wechat.cjs --appid wx0123456789abcdef
   ```

2. 用开发者工具打开 `dist/wechat/`，在「详情」确认 AppID 与小游戏账号一致，重新编译后点击顶部「预览」。用有预览权限的手机微信扫码。
3. 在手机确认素材 `8/8`，开始后检查移速、攻击音效、拖动与停手、经验拾取和升级。拖动时切到后台，返回应停在暂停界面，点击继续后可重新拖动。
4. 从第一关开始，检查胜负结算、金币、重玩和下一关解锁。打完第五关确认可以进入「糖潮试炼」。清完一轮试炼 Boss 后退出并重开，核对已保存的金币和试炼纪录。购买一项永久强化并开启静音后重开，确认强化及设置保留。

## CLI 预览和上传

用实际 AppID 构建后，可以在 `meow-rush/` 下使用已登录的微信开发者工具 CLI。将 `cli.bat` 换成安装目录下的完整路径。若 IDE 服务未启动，CLI 可能启动开发者工具。

```powershell
cli.bat preview --project (Resolve-Path dist/wechat).Path --qr-format image --qr-output "$env:TEMP\meow-rush-wechat-preview.png"
cli.bat upload --project (Resolve-Path dist/wechat).Path --version 1.2.8 --desc "优化首页与糖潮试炼入口，调整五关大魔王和升级节奏"
```

上传后在微信公众平台的「版本管理」找到开发版本，提交审核。审核通过后可在同一页发布。

## 激励视频开发包

默认构建关闭激励视频。流量主开通并创建激励视频广告位后，将下面两个环境变量设为实际的小游戏 AppID 和广告位 ID，再生成真机预览包。

```powershell
node tools/build-wechat.cjs --appid $env:MEOW_WECHAT_APPID --rewarded-ad-unit $env:MEOW_WECHAT_REWARDED_AD_UNIT
node --test tests/run.test.cjs tests/wechat-ads.test.cjs
```

真机检查主线结算加奖、主线阵亡和试炼首轮 Boss 后的阵亡。分别测试完整观看、提前关闭和直接结算。复活后点「继续战斗」，检查保护时间、Boss 当前血量、试炼记录与已到账金币。 [广告接入设计](../design/wechat-ads-plan.md)

## 界面、音效和电脑微信

- 首页把章节、开始闯关和糖潮试炼放在主区，玩法、强化、装扮放在底部。暂停、设置、强化、装扮、试炼和结算共用面板及按钮样式。设置可调摇杆灵敏度、音效音量或静音，重新进入后读取本机设置。
- 音效支持轻、标准、响三档。战斗和升级等八段音效用 `python tools/asset-pipeline/make-sfx.py` 原创合成，需要 FFmpeg。开局和通关的两段猫叫沿用已记录的 CC0 素材。 [音效来源](../prototypes/meow-rush/assets/provenance.yaml)
- 在电脑微信中先点击游戏窗口，再用方向键或 WASD 走位。支持鼠标拖动及点击，数字键 1–3 选卡，P 或 Esc 暂停。验证宽窗中战场保持竖屏、松开鼠标立即停手、切到其他窗口后返回无需重新按键释放。
- 微信启动时开启右上角的系统转发菜单，默认用游戏名称和当前游戏截图。手机与电脑分别用普通账号尝试转发，并从收到的卡片打开游戏，确认账号分享能力也已可用。 [转发菜单 API](https://developers.weixin.qq.com/minigame/dev/api/share/wx.showShareMenu.html) · [PC 键盘 API](https://developers.weixin.qq.com/minigame/dev/api/device/keyboard/wx.onKeyDown.html)

## H5 回归入口

```powershell
python -m http.server 8000 --bind 0.0.0.0 --directory prototypes/meow-rush
```

打开 `http://127.0.0.1:8000/?seed=1`，点开始后通过方向键或拖动走位。浏览器入口为 `prototypes/meow-rush/index.html`。

## 验证记录

- 初版走位场景已在微信真机确认启动、8 张素材加载和单指拖动。试玩反馈是橘猫移速偏快。
- 完整首关包在微信开发者工具 Stable `2.01.2510290`、基础库 `3.15.2` 中验证了启动、素材 `8/8`、拖动、自动攻击和升级。
- H5 和用 `wx` API 模拟运行的微信构建包通过浏览器回归。固定种子用手动步进覆盖移速、Boss、胜负结算、重开和重新进入后读取强化。H5 另验证了进入下一关，微信另验证了额外触点、触控取消和切后台暂停。
- 五关版已生成微信真机预览码。使用模拟平台 API 和固定种子确认了五关解锁、第五关结算、返回选关及旧存档读取。2026-11-27 用户确认五关版微信真机测试通过。
- 2026-12-10 微信 `1.2.7` 已通过 CLI 编译、生成真机预览码并上传。两端构建包的 24 个共享文件哈希一致，32 项自动回归通过，两端构建包均通过模拟触控、旧档迁移、第五关结算和音效调用验证。
- 2026-12-11 微信 `1.2.8` 已通过 CLI 编译、上传并生成真机预览码。上传与预览包均为 781,283 字节。42 项自动回归、H5 首页交互和微信手机及电脑模拟验证通过。公众平台 12:39:58 提交审核，15:07:12 正式发布。

微信项目配置和竖屏入口可参考 [微信小游戏官方示例](https://github.com/wechat-miniprogram/minigame-demo)。
