// PROTOTYPE - NOT FOR PRODUCTION
// Question: 只靠走位加三选一，能不能让人一局接一局停不下来？
// Date: 2026-11-20
// Every tuning value lives here, each with value, min, max and step. The game reads them live
// through tune.<name> (run.js); the tweak panel, an add-on, writes them back here.
const meowConfig = {
  seed: 1, // every gameplay random call reads rng(), seeded from this (or ?seed= in the address)
  volume: { value: 0.5, min: 0, max: 1, step: 0.05 },

  // ---- The run ----
  boss_time: { value: 150, min: 30, max: 600, step: 10 }, // s: the cake boss arrives (2:30 of a 3-minute run)
  boss_timeout: { value: 50, min: 20, max: 180, step: 5 }, // s: first chapter's time to defeat the boss
  // ---- The cat ----
  player_speed: { value: 400, min: 100, max: 900, step: 10 }, // px/s
  player_hp: { value: 150, min: 20, max: 500, step: 10 }, // hit points at the start of a run
  player_iframes: { value: 0.5, min: 0.1, max: 2, step: 0.05 }, // s of safety after a hit
  magnet_radius: { value: 170, min: 30, max: 400, step: 10 }, // px: candies fly to you inside this
  joystick_radius: { value: 105, min: 30, max: 180, step: 5 }, // px: drag this far for full speed at sensitivity 3
  joystick_deadzone: { value: 14, min: 0, max: 30, step: 1 }, // px: ignore small finger movement
  joystick_curve: { value: 1.5, min: 1, max: 3, step: 0.1 }, // small drags give finer control
  // ---- Levels ----
  xp_base: { value: 12, min: 1, max: 30, step: 1 }, // xp for level 2
  xp_growth: { value: 13, min: 1, max: 30, step: 1 }, // extra xp each level after
  xp_upgrade_gap: { value: 3, min: 0, max: 10, step: 0.5 }, // active seconds between upgrade choices; excess XP is banked
  // ---- The horde ----
  spawn_rate_start: { value: 3, min: 0.2, max: 10, step: 0.1 }, // enemies/s at 0:00
  opening_jellies: { value: 12, min: 0, max: 30, step: 1 }, // jellies placed close by at 0:00
  spawn_rate_end: { value: 15, min: 1, max: 40, step: 0.5 }, // enemies/s when the boss comes
  spawn_ramp_power: { value: 1.4, min: 0.5, max: 3, step: 0.1 }, // >1: slow start, steep finish
  enemy_cap: { value: 400, min: 50, max: 600, step: 10 }, // most enemies alive at once
  enemy_hp_growth: { value: 0.25, min: 0, max: 1, step: 0.05 }, // +hp per minute, as a fraction
  surround_every: { value: 40, min: 20, max: 180, step: 5 }, // s between ring-of-jellies waves
  surround_count: { value: 18, min: 4, max: 60, step: 1 }, // jellies in each ring
  elite_wave_at: { value: 110, min: 30, max: 300, step: 5 }, // s: the elite wave
  jelly_hp: { value: 10, min: 1, max: 100, step: 1 },
  jelly_speed: { value: 70, min: 20, max: 300, step: 5 }, // px/s
  jelly_dmg: { value: 5, min: 1, max: 50, step: 1 },
  lollipop_hp: { value: 7, min: 1, max: 100, step: 1 },
  lollipop_speed: { value: 150, min: 20, max: 400, step: 5 }, // px/s
  lollipop_dmg: { value: 6, min: 1, max: 50, step: 1 },
  mint_hp: { value: 45, min: 1, max: 300, step: 1 },
  mint_speed: { value: 55, min: 20, max: 300, step: 5 }, // px/s
  mint_dmg: { value: 14, min: 1, max: 60, step: 1 },
  elite_hp_mult: { value: 5, min: 1, max: 20, step: 0.5 },
  // ---- The boss ----
  boss_hp: { value: 2600, min: 200, max: 20000, step: 100 },
  boss_speed: { value: 70, min: 20, max: 300, step: 5 }, // px/s
  boss_dmg: { value: 25, min: 1, max: 100, step: 1 },
  boss_dash_speed: { value: 560, min: 100, max: 1200, step: 20 }, // px/s
  boss_summon_count: { value: 8, min: 1, max: 30, step: 1 },
  // ---- Weapons (level 1 values; each level grows them) ----
  star_cd: { value: 0.35, min: 0.1, max: 3, step: 0.05 }, // s between volleys
  star_dmg: { value: 20, min: 1, max: 100, step: 1 },
  star_speed: { value: 560, min: 100, max: 1500, step: 20 }, // px/s
  fish_dmg: { value: 12, min: 1, max: 100, step: 1 },
  fish_radius: { value: 95, min: 40, max: 250, step: 5 }, // px from the cat
  fish_spin: { value: 3.2, min: 0.5, max: 10, step: 0.1 }, // rad/s
  wave_cd: { value: 3.2, min: 0.5, max: 10, step: 0.1 }, // s
  wave_dmg: { value: 15, min: 1, max: 200, step: 1 },
  wave_radius: { value: 150, min: 50, max: 500, step: 10 }, // px
  claw_cd: { value: 1.5, min: 0.3, max: 6, step: 0.1 }, // s
  claw_dmg: { value: 26, min: 1, max: 200, step: 1 },
  claw_len: { value: 280, min: 80, max: 800, step: 10 }, // px
  yarn_cd: { value: 2.4, min: 0.3, max: 8, step: 0.1 }, // s
  yarn_dmg: { value: 28, min: 1, max: 300, step: 1 },
  yarn_radius: { value: 95, min: 30, max: 300, step: 5 }, // px blast
  boots_bonus: { value: 0.1, min: 0, max: 0.5, step: 0.01 }, // +speed per boots level
  heal_amount: { value: 30, min: 5, max: 200, step: 5 }, // hp from a heart pickup
  heal_drop_threshold: { value: 0.5, min: 0.1, max: 1, step: 0.05 }, // fraction of max HP
  heal_drop_chance: { value: 0.15, min: 0, max: 1, step: 0.01 },
  heal_drop_cooldown: { value: 8, min: 1, max: 30, step: 1 }, // s between drops
  heal_drop_lifetime: { value: 12, min: 1, max: 30, step: 1 }, // s to collect a dropped heart
  // ---- Gold and the shop between runs ----
  gold_per_10s: { value: 1, min: 0, max: 20, step: 1 },
  gold_per_10kills: { value: 1, min: 0, max: 20, step: 1 },
  gold_boss: { value: 50, min: 0, max: 500, step: 5 },
  meta_cost_base: { value: 15, min: 1, max: 200, step: 1 }, // gold for the first level of an upgrade
  meta_hp_step: { value: 10, min: 1, max: 100, step: 1 }, // +max hp per level
  meta_speed_step: { value: 0.05, min: 0.01, max: 0.3, step: 0.01 }, // +speed per level
  meta_magnet_step: { value: 0.2, min: 0.05, max: 1, step: 0.05 }, // +pickup range per level
  end_guard: { value: 1, min: 0, max: 3, step: 0.1 }, // s the results screen ignores input, so a tap meant for play never skips it
};

// ---- Chapters: one row per level. Winning a chapter unlocks the next; past the last row the
// last chapter repeats, harder by `beyond_last_step` each time. Add a level by adding a row.
// hp/spawn/boss/gold multiply the values above; *_from override when each enemy kind starts (s);
// dash/summon override the boss's charge and summon intervals (s); ground is the floor palette.
const meowChapters = [
  { id: 'mint-meadow', name: '薄荷草地', hp: 1.0, spawn: 1.0, boss: 1.0, gold: 1.0, lollipop_from: 25, mint_from: 90, dash: 5, summon: 8, ground: { base: '#bfe9c8', blob: '#aee0b9', tuft: '#8fd19f' } },
  { id: 'caramel-dunes', name: '焦糖沙丘', hp: 1.6, spawn: 1.2, boss: 1.8, gold: 1.4, lollipop_from: 10, mint_from: 60, dash: 4.2, summon: 7, ground: { base: '#f6dfae', blob: '#efd096', tuft: '#d9b46a' } },
  { id: 'strawberry-snow', name: '草莓雪原', hp: 2.4, spawn: 1.4, boss: 2.8, gold: 1.8, lollipop_from: 5, mint_from: 35, dash: 3.6, summon: 6, ground: { base: '#fde3ee', blob: '#f8d0e0', tuft: '#efa8c4' } },
  { id: 'chocolate-forest', name: '巧克力森林', hp: 3.4, spawn: 1.6, boss: 4.0, gold: 2.3, lollipop_from: 0, mint_from: 20, dash: 3.1, summon: 5, ground: { base: '#d9b99b', blob: '#ccaa88', tuft: '#a9805e' } },
  { id: 'rainbow-castle', name: '彩虹糖城堡', hp: 4.6, spawn: 1.8, boss: 5.5, gold: 3.0, lollipop_from: 0, mint_from: 10, dash: 2.6, summon: 4, ground: { base: '#d9d6ff', blob: '#c9c4fb', tuft: '#a39cf0' } },
];
meowConfig.beyond_last_step = { value: 0.35, min: 0, max: 2, step: 0.05 }; // each repeat of the last chapter: +35% hp, boss and gold

const meowRedesign = {
  rewardedAds: {
    dailyLimit: 3, cooldownMs: 5 * 60 * 1000,
    settlement: { minTime: 90, minGold: 20, rate: 0.5, cap: 40 },
    chapterRevive: { firstChapter: 2, minTime: 60, minBossTimeLeft: 5, health: 0.4, protection: 2 },
    trialRevive: { minRounds: 1, health: 0.5, protection: 3 },
  },
  experienceCosts: [10, 19, 34, 52, 74, 100, 128, 160],
  openingKillXpUntil: 30,
  campaignTide: { level: 4, maxHits: 3, damageRatio: 0.45 },
  campaignBossApproach: { lead: 12, enemyLimit: 27, recycleDistance: 950 },
  openingMagnet: 220,
  regularEnemyLimit: 134,
  enemyLimit: 160,
  cosmetics: {
    skins: [
      { name: '原版服装', chapter: 0 },
      { name: '薄荷围巾', chapter: 1 },
      { name: '草莓雨衣', chapter: 3 },
    ],
    hat: { key: 'hat', name: '可可探险帽', chapter: 4 },
    effects: [
      { key: 'effect', name: '糖晶星尾', chapter: 2 },
      { key: 'clawEffect', name: '莓果猫爪', chapter: 3 },
      { key: 'waveEffect', name: '薄荷波纹', chapter: 5 },
    ],
  },
  bossHealth: 1800,
  weapons: {
    star: { cooldown: 0.48, highLevelCooldown: 0.92, damage: 18, meteorCooldown: 2.4, evolutionLevel: 4 },
    fish: { radius: 75, spin: 3.8, damage: 14 },
    wave: { cooldown: 2.4, cooldownStep: 0.27, warning: 0.23, damage: 13 },
    claw: { cooldown: 1.2, length: 265, windup: 0.11, damage: 27, evolutionLevel: 4 },
    yarn: { cooldown: 1.95, fuse: 0.32, radius: 106, damage: 28 },
  },
  cards: { rerolls: 2, tacticalUnlock: 2, tacticalLevel: 4, tacticalLead: 30, frostUnlock: 3 },
  frost: { duration: 1.1, cooldown: 3, speed: 0.65 },
  boost: { lifetime: 9, duration: 8, rate: 1.35, chance: 0.03, interval: 30, eliteLifetime: 14, eliteMagnet: 150 },
  bossAttacks: {
    cake: { name: '扔蛋糕', warn: 0.88, duration: 0.22, radius: 122, damage: 44, lead: 0.5 },
    fan: { name: '奶油扇射', warn: 0.68, duration: 0.98, speed: 560, spread: 0.36, radius: 29, damage: 38, lead: 0.33 },
    slam: { name: '蛋糕砸地', warn: 0.80, duration: 0.24, radius: 188, damage: 51 },
    ring: { name: '糖霜扩环', warn: 0.78, duration: 0.77, radius: 485, start: 85, gap: 0.62, thickness: 26, damage: 42 },
    syrup: { name: '糖浆封路', warn: 0.8, duration: 1.4, length: 465, halfWidth: 59, damage: 36, lead: 0.42 },
  },
  trial: {
    chapterId: 'rainbow-castle',
    openingCount: 24, spawnStart: 4.5, spawnMax: 10, rampTime: 155, regularLimit: 96, enemyLimit: 112,
    firstElite: 28, eliteInterval: 45, eliteCount: 3, eliteRewardDelay: 14,
    arrival: 95, bossInterval: 55, boss: 1.15, bossGrowth: 0.28, bossActiveLimit: 16, bossHeal: 0.28,
    bossEntry: { warning: 0.9, grace: 0.55, spread: 0.18, distance: 415 },
    bossCombat: {
      healthScale: 2, chaseSpeed: 160, catchUpSpeed: 265, catchUpDistance: 430,
      contactDamage: 40, chargeDamage: 56, chargeSpeed: 825, chargeTime: 0.72,
      pursueTime: 1.25, farPursueTime: 0.78, warning: 0.62, frenzyWarning: 0.5,
      recovery: 0.58, frenzyRecovery: 0.48, rangedDistance: 345, rangedReach: 485,
      spacing: 176, rangedStrafe: 82, meleeStrafe: 45, meleeChargeReach: 515,
    },
    enemyGrowthPerBoss: 0.24, masteryDamage: 0.08, masteryRate: 0.07, masteryLimit: 10,
    magnet: 270, killXp: 1, upgradeGap: 1.25, experienceCap: 225,
    experienceCosts: [6, 10, 14, 20, 25, 31, 37, 44, 51, 59, 67, 76, 85, 95, 105, 115, 125, 135, 145, 155, 165, 175, 185],
    cards: {
      giant: { name: '巨猫成长', type: '体型', lines: ['Boss 轮自动变大，清完缩回', '每杀 60 只再长一档，最多 4 档'], weapon: 'claw', level: 6 },
      tiny: { name: '袖珍橘猫', type: '体型', lines: ['清小怪时变小，移速 +16%', '进入 Boss 轮时恢复大小'], weapon: 'boots', level: 6 },
      skyfall: { name: '流星天幕', type: '进阶', lines: ['每 12 秒轰击整个可见战场', '对大魔王造成较低伤害'], weapon: 'star', requires: { star: 4 }, level: 10 },
      tide: { name: '引潮鱼群', type: '联动', lines: ['冲击波把敌人拉向鱼干转圈的位置', '每波追加最多 6 次鱼干伤害'], weapon: 'fish', requires: { fish: 1, wave: 1 }, level: 6 },
      reef: { name: '双环鱼刃', type: '进阶', lines: ['鱼群多一层外圈，各自可以命中', '适合贴着怪潮边缘移动'], weapon: 'fish', requires: { fish: 3 }, level: 8 },
      fault: { name: '碎甲猫爪', type: '进阶', lines: ['猫爪对精英和大魔王伤害 +45%', '扇形攻击范围 +15%'], weapon: 'claw', requires: { claw: 3 }, level: 8 },
      bloom: { name: '糖霜炸弹', type: '进阶', lines: ['毛线球爆炸半径 +30%', '被炸中的小怪短暂减速'], weapon: 'yarn', requires: { yarn: 3 }, level: 8 },
      shield: { name: '糖壳护盾', type: '生存', lines: ['每 16 秒获得一层护盾', '抵挡下一次接触伤害'], weapon: 'wave', level: 8 },
      feast: { name: '精英盛宴', type: '生存', lines: ['击败精英回复 12% 生命', '并立即吸引附近经验糖'], weapon: 'fish', level: 8 },
      surge: { name: '疾攻热潮', type: '即时', lines: ['接下来的 14 秒武器冷却加快', '用来抢清怪或输出大魔王'], weapon: 'wave', level: 16, repeat: true },
      remedy: { name: '糖心回暖', type: '即时', lines: ['回复 35% 最大生命', '血量低于 75% 时可选'], weapon: 'boots', level: 12, repeat: true },
      'star-focus': { name: '穿云星核', type: '专精', lines: ['星系攻击对大魔王增伤', '可反复强化，增幅逐步收敛'], weapon: 'star', requires: { star: 5 }, level: 13, repeat: true },
      'fish-focus': { name: '疾旋鱼刃', type: '专精', lines: ['同一目标可更快再次被鱼干命中', '可反复强化，增幅逐步收敛'], weapon: 'fish', requires: { fish: 5 }, level: 13, repeat: true },
      'wave-focus': { name: '远潮扩波', type: '专精', lines: ['冲击波扫过的范围更大', '可反复强化，增幅逐步收敛'], weapon: 'wave', requires: { wave: 5 }, level: 13, repeat: true },
      'claw-focus': { name: '疾风连爪', type: '专精', lines: ['猫爪下一轮攻击更快就绪', '可反复强化，增幅逐步收敛'], weapon: 'claw', requires: { claw: 5 }, level: 13, repeat: true },
      'yarn-focus': { name: '重装毛线', type: '专精', lines: ['毛线球爆炸伤害提高', '可反复强化，增幅逐步收敛'], weapon: 'yarn', requires: { yarn: 5 }, level: 13, repeat: true },
    },
  },
  // at is the telegraph time, bearing is relative to the cat's direction.
  chapters: [
    { arrival: 130, limit: 55, boss: 1, rate: 0.83, eliteReward: 'boost',
      bossPattern: { opening: ['charge'], frenzy: ['charge', 'slam'], pursue: 2.2, rest: 1.2, damage: 0.67 }, waves: [
      { at: 23, kind: 'lollipop', mode: 'flank', count: 8, label: '侧面有快怪！' },
      { at: 49, kind: 'jelly', mode: 'cache', count: 7, label: '大颗经验糖 · 绕行也可以' },
      { at: 77, kind: 'jelly', mode: 'gap', count: 18, label: '糖果潮来了，找到缺口！' },
      { at: 103, kind: 'mint', mode: 'flank', count: 2, elite: true, label: '精英薄荷糖 · 掉落疾攻糖' },
    ] },
    { arrival: 132, limit: 55, boss: 1.13, rate: 0.82, eliteReward: 'boost',
      bossPattern: { opening: ['cake', 'charge'], frenzy: ['cake', 'cake', 'charge'], pursue: 1.9, rest: 1.05, damage: 0.77 }, waves: [
      { at: 15, kind: 'lollipop', mode: 'flank', count: 10, label: '左侧快怪！' },
      { at: 35, kind: 'lollipop', mode: 'flank', count: 11, bearing: 1, label: '右侧快怪！' },
      { at: 62, kind: 'jelly', mode: 'cache', count: 9, label: '绕开守怪，抢大颗糖' },
      { at: 78, kind: 'mint', mode: 'flank', count: 2, elite: true, label: '精英薄荷糖 · 掉落疾攻糖' },
      { at: 94, kind: 'lollipop', mode: 'gap', count: 20, label: '两侧夹击，走中间缺口！' },
    ] },
    { arrival: 132, limit: 55, boss: 1.24, rate: 0.81, formationLead: 35, tide: true,
      bossPattern: { opening: ['fan', 'charge'], frenzy: ['fan', 'ring', 'charge'], pursue: 1.75, rest: 1.0, damage: 0.85 }, waves: [
      { at: 20, kind: 'jelly', mode: 'cluster', count: 16, label: '软糖群正在聚拢' },
      { at: 45, kind: 'mint', mode: 'cache', count: 5, label: '大颗经验糖 · 薄荷怪守点' },
      { at: 75, kind: 'jelly', mode: 'cluster', count: 25, bearing: 1, label: '密集怪群，注意走位！' },
      { at: 82, kind: 'mint', mode: 'flank', count: 2, elite: true, formation: true, label: '精英来袭 · 击败后可选强化' },
      { at: 103, kind: 'lollipop', mode: 'flank', count: 14, label: '快怪从侧面包来' },
    ] },
    { arrival: 134, limit: 58, boss: 1.37, rate: 0.79, formationLead: 27, tide: true,
      bossPattern: { opening: ['syrup', 'slam', 'charge'], frenzy: ['syrup', 'slam', 'fan', 'charge'], pursue: 1.55, rest: 0.94, damage: 0.94 }, waves: [
      { at: 18, kind: 'mint', mode: 'flank', count: 6, label: '厚皮怪封住左边' },
      { at: 41, kind: 'lollipop', mode: 'flank', count: 13, bearing: 1, label: '快怪从另一侧赶来！' },
      { at: 68, kind: 'mint', mode: 'cache', count: 6, label: '大颗经验糖 · 找到空隙' },
      { at: 86, kind: 'mint', mode: 'flank', count: 2, elite: true, formation: true, label: '精英来袭 · 击败后可选强化' },
      { at: 102, kind: 'mint', mode: 'gap', count: 12, label: '薄荷怪合围，沿缺口穿过' },
    ] },
    { arrival: 155, rampUntil: 135, limit: 60, boss: 1.52, rate: 0.78, formationLead: 30, tide: true,
      bossPattern: { opening: ['ring', 'cake', 'charge'], frenzy: ['ring', 'syrup', 'charge', 'charge', 'fan'], pursue: 1.4, rest: 0.9, damage: 1 }, waves: [
      { at: 17, kind: 'lollipop', mode: 'flank', count: 12, label: '快怪先到，侧面来袭！' },
      { at: 41, kind: 'jelly', mode: 'cluster', count: 22, label: '大厅前方出现密集怪群' },
      { at: 64, kind: 'mint', mode: 'cache', count: 5, elite: true, label: '精英守住大颗经验糖' },
      { at: 94, kind: 'lollipop', mode: 'gap', count: 22, label: '最后一波合围，快找缺口！' },
      { at: 110, kind: 'mint', mode: 'flank', count: 3, bearing: 1, elite: true, formation: true, label: '城堡精英 · 击败后获得强化机会' },
    ] },
  ],
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CONFIG: meowConfig, CHAPTERS: meowChapters, REDESIGN: meowRedesign };
} else {
  window.CONFIG = meowConfig;
  window.CHAPTERS = meowChapters;
  window.MEOW_REDESIGN = meowRedesign;
}
