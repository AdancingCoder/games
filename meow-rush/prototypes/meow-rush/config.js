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
  { name: '薄荷草地', hp: 1.0, spawn: 1.0, boss: 1.0, gold: 1.0, lollipop_from: 25, mint_from: 90, dash: 5, summon: 8, ground: { base: '#bfe9c8', blob: '#aee0b9', tuft: '#8fd19f' } },
  { name: '焦糖沙丘', hp: 1.6, spawn: 1.2, boss: 1.8, gold: 1.4, lollipop_from: 10, mint_from: 60, dash: 4.2, summon: 7, ground: { base: '#f6dfae', blob: '#efd096', tuft: '#d9b46a' } },
  { name: '草莓雪原', hp: 2.4, spawn: 1.4, boss: 2.8, gold: 1.8, lollipop_from: 5, mint_from: 35, dash: 3.6, summon: 6, ground: { base: '#fde3ee', blob: '#f8d0e0', tuft: '#efa8c4' } },
  { name: '巧克力森林', hp: 3.4, spawn: 1.6, boss: 4.0, gold: 2.3, lollipop_from: 0, mint_from: 20, dash: 3.1, summon: 5, ground: { base: '#d9b99b', blob: '#ccaa88', tuft: '#a9805e' } },
  { name: '彩虹糖城堡', hp: 4.6, spawn: 1.8, boss: 5.5, gold: 3.0, lollipop_from: 0, mint_from: 10, dash: 2.6, summon: 4, ground: { base: '#d9d6ff', blob: '#c9c4fb', tuft: '#a39cf0' } },
];
meowConfig.beyond_last_step = { value: 0.35, min: 0, max: 2, step: 0.05 }; // each repeat of the last chapter: +35% hp, boss and gold

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CONFIG: meowConfig, CHAPTERS: meowChapters };
} else {
  window.CONFIG = meowConfig;
  window.CHAPTERS = meowChapters;
}
