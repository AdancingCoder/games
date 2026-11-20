# Game Brief: 喵喵冲冲冲 (Meow Rush)

## In your words
> 游戏你定吧，我的想法是，让人上瘾，不那么动脑子，和刷短视频的感觉似得，不想停下来，不知不觉玩几个小时
>
> 目标平台：微信小程序、抖音小程序、浏览器；可以设计关卡，可长期迭代。

1. 局外成长：你定 · 2. 手感：你定 · 3. 难度：你定 · 4. 画面：你定 · 5. 范围：你定

After play: 初始血条提升到1.5倍，初始攻速提升一倍，初始移速速提升一倍，初始攻击力提升至少1倍，保证一次攻击至少能打死一个怪。小怪死了掉落的那些吃了能干嘛。 现在全局5分钟，缩减到3分钟，升级时间看下是否需要等比例缩减。 大boss怎么杀，需要一下一下打？有些子弹从怪物身体穿过了，对怪物没造成伤害，看下怎么优化下

After play: 现在杀完大怪后是怎么处理的，我怎么又开了一关。新关卡和上一关卡区别是啥

After play: 相当于现在只有一个关卡，无限重玩是吧

After play: 加关卡章节（选择）

After play: 什么时候会有流星雨 穿透猫爪方向随机吗，怎么抓不到人

**Pitch:** 拖着一只橘猫在糖果怪潮里乱走，攻击全自动，3 分钟里从被追着跑变成满屏清场。*(inferred (strong))*

**Genre:** survivors-like（割草肉鸽），swarm 变体 *(provisional)*

**Controls:** 手机按住屏幕任意位置拖动（虚拟摇杆跟随手指）；电脑 WASD/方向键，或按住鼠标拖动；升级时点击选卡（键盘 1/2/3）。*(inferred (strong))*

**Question:** 只靠"走位 + 三选一"，能不能让人一局接一局停不下来？*(inferred (strong))*

**Hooks:** 每 20~30 秒一次三选一，每次升级都看得见变强（多一颗星、环更大、炸得更响）；满屏糖果怪被一扫而空的爆裂感。*(inferred (strong))*

**Intent:** payoff builds *(you said: 不想停下来)*

## Look and references
- Look: 明亮扁平卡通，粗黑描边，Q 版比例；地面薄荷绿草地点缀小花和糖果碎屑；主角橘猫、糖果怪、蛋糕 Boss、星星经验糖全部用 `references/` 里的 igp 原创素材；自己的子弹和特效浅色半透明，敌人更饱和，满屏时危险仍然清楚；signature：怪物爆开时炸出彩色糖粒。every figure drawn, no emoji, no plain circles. *(provisional)*
- References: Vampire Survivors（只走位、自动攻击、三选一构筑、进化）*(inferred (strong))*；references/hero.png、enemy_jelly.png、enemy_lollipop.png、enemy_mint.png、boss_cake.png、exp_blue.png、exp_purple.png、exp_gold.png（use）
- View: 2D · Camera: topdown，竖屏，跟随主角，场地无限滚动 *(provisional)*

## First minute
开场主角站在草地中央，提示"按住拖动"，星星魔法棒自动朝最近的敌人发射星星。前 15 秒只有零星软糖怪，一碰就碎，掉出蓝色经验糖，靠近自动吸附。约 20 秒第一次升级：时间暂停，弹出三张卡（环绕鱼干 / 星星 +1 / 加速），点一张后立刻看到效果。25 秒棒棒糖怪冲过来，明显更快；第一次吃到经验糖时提示"经验条满了就升级"。40 秒怪群开始从四周合围，第一次体会到"我变强了、它们也变多了"。*(provisional)*

## Challenge
每 40 秒一次怪群四面合围，需要绕圈走位；1:30 出现皮厚的薄荷糖怪，1:50 一波精英怪潮；2:00 后需要认真找空隙；2:30 蛋糕大魔王登场（一下一下打掉它的血条，约半分钟），体型大、血厚，周期性冲撞并召唤小怪。死亡结束本局，按存活时间和击杀数结算金币，马上可以再来一局。*(provisional)*

## Core loop
- 拖动走位 → 武器自动攻击，糖果怪爆开 → 吸取经验糖
- 升级 → 三选一新武器或强化 → 清怪更快，怪也更多
- 死亡或击败 Boss → 结算金币 → 买永久强化 → 马上再来一局

## Goal & fail state
- 赢：坚持到 2:30 并击败蛋糕大魔王，一局约 3 分钟。*(provisional)*
- 输：血量归零，本局结束，结算金币。

## Features
- [x] 一局完整流程：约 3 分钟、怪群逐渐变密、2:30 Boss；剩余时间、等级、血量始终在屏幕上
- [ ] 跟手拖动（触屏 + 键鼠），只走位，攻击全自动
- [x] 4 种敌人，各有一个看得见的区别：软糖怪（最弱量大）、棒棒糖怪（快）、薄荷糖怪（皮厚）、蛋糕大魔王（Boss，冲撞 + 召唤）
- [x] 经验糖蓝/紫/金三档，靠近自动吸附
- [x] 升级三选一，6 种武器/被动：星星弹幕、环绕鱼干、冲击波、穿透猫爪、毛线球炸弹、加速靴，外加加血；每级效果看得见
- [x] 进化：星星弹幕满级 + 加速靴 → 流星雨（配方写在卡片上）(thin stand-in)
- [x] 结算金币 + 局外永久强化（血量 / 移速 / 拾取范围），存 localStorage (thin stand-in)
- [x] 关卡章节：5 关（薄荷草地、焦糖沙丘、草莓雪原、巧克力森林、彩虹糖城堡），通关解锁下一关，之后无限加难；每关换地面颜色、怪物出场时间、薄荷糖/精英/Boss 血量、Boss 冲撞与召唤频率、金币倍率；标题页选关；结算页「下一关 / 重玩本关」，1 秒防误触；每局不同随机种子

## Your systems
- 升级三选一技能 · in the slice
- 同类技能叠满进化 · thin stand-in *(guessed)*
- 局外金币永久强化 · thin stand-in *(guessed)*
- 关卡/章节长期迭代 · in the slice

## Keep
-

## Avoid
- 需要动脑的复杂操作或决策 *(you said: 不那么动脑子)*
- 长时间等待、打断节奏的弹窗或文字教程 *(inferred (strong))*

## Out of scope
- 多角色: grow it
- 进化图鉴与解锁收集: grow it
- 宝箱转盘一次多奖励: change it after play
- 每日种子与在线排行榜: needs a server
- Platform: phone: it runs in a phone's browser, with no touch kit yet: touch controls are built from your words, and no check plays them. 微信/抖音小游戏版本在原型通过后迁移。

## Build order
1. 一局完整的 3 分钟：拖动走位、自动攻击、4 种敌人逐步加压、经验与三选一升级、第 5 分钟 Boss、死亡或胜利结算
2. 进化配方与局外强化
3. 打磨手感与特效（爆糖粒、屏幕微震、数值调优）

---
**Kill condition:** 调了两轮数值后，自己还是不想再开一局。*(guessed)*

**Who it's for / what they feel:** 碎片时间刷手机的人，想要不用动脑的解压爽感。*(inferred (strong))*

**Games you love / don't:** —
