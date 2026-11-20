// PROTOTYPE - NOT FOR PRODUCTION
// Question: 只靠走位加三选一，能不能让人一局接一局停不下来？
// Date: 2026-11-20
// Every tuning value lives here, each with value, min, max and step. The game reads them live
// through tune.<name> (index.html); the tweak panel, an add-on, writes them back here.
window.CONFIG = {
  seed: 1, // every gameplay random call reads rng(), seeded from this (or ?seed= in the address)
  volume: { value: 0.5, min: 0, max: 1, step: 0.05 },

  // ---- The run ----
  boss_time: { value: 150, min: 30, max: 600, step: 10 }, // s: the cake boss arrives (2:30 of a 3-minute run)
  // ---- The cat ----
  player_speed: { value: 480, min: 100, max: 900, step: 10 }, // px/s
  player_hp: { value: 150, min: 20, max: 500, step: 10 }, // hit points at the start of a run
  player_iframes: { value: 0.5, min: 0.1, max: 2, step: 0.05 }, // s of safety after a hit
  magnet_radius: { value: 170, min: 30, max: 400, step: 10 }, // px: candies fly to you inside this
  joystick_radius: { value: 70, min: 30, max: 160, step: 5 }, // px: drag this far for full speed
  // ---- Levels ----
  xp_base: { value: 4, min: 1, max: 30, step: 1 }, // xp for level 2
  xp_growth: { value: 5, min: 1, max: 30, step: 1 }, // extra xp each level after
  // ---- The horde ----
  spawn_rate_start: { value: 3, min: 0.2, max: 10, step: 0.1 }, // enemies/s at 0:00
  opening_jellies: { value: 16, min: 0, max: 30, step: 1 }, // jellies placed close by at 0:00, so the first seconds are not empty
  spawn_rate_end: { value: 18, min: 1, max: 40, step: 0.5 }, // enemies/s when the boss comes
  spawn_ramp_power: { value: 1.4, min: 0.5, max: 3, step: 0.1 }, // >1: slow start, steep finish
  enemy_cap: { value: 400, min: 50, max: 600, step: 10 }, // most enemies alive at once
  enemy_hp_growth: { value: 0.25, min: 0, max: 1, step: 0.05 }, // +hp per minute, as a fraction
  surround_every: { value: 40, min: 20, max: 180, step: 5 }, // s between ring-of-jellies waves
  surround_count: { value: 18, min: 4, max: 60, step: 1 }, // jellies in each ring
  lollipop_from: { value: 25, min: 0, max: 300, step: 5 }, // s: fast lollipops start
  mint_from: { value: 90, min: 0, max: 300, step: 5 }, // s: tough mints start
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
  boss_dash_cd: { value: 5, min: 1, max: 15, step: 0.5 }, // s between charges
  boss_dash_speed: { value: 560, min: 100, max: 1200, step: 20 }, // px/s
  boss_summon_cd: { value: 8, min: 2, max: 30, step: 1 }, // s between summons
  boss_summon_count: { value: 8, min: 1, max: 30, step: 1 },
  // ---- Weapons (level 1 values; each level grows them) ----
  star_cd: { value: 0.35, min: 0.1, max: 3, step: 0.05 }, // s between volleys
  star_dmg: { value: 20, min: 1, max: 100, step: 1 },
  star_speed: { value: 560, min: 100, max: 1500, step: 20 }, // px/s
  fish_dmg: { value: 8, min: 1, max: 100, step: 1 },
  fish_radius: { value: 95, min: 40, max: 250, step: 5 }, // px from the cat
  fish_spin: { value: 3.2, min: 0.5, max: 10, step: 0.1 }, // rad/s
  wave_cd: { value: 3.2, min: 0.5, max: 10, step: 0.1 }, // s
  wave_dmg: { value: 15, min: 1, max: 200, step: 1 },
  wave_radius: { value: 150, min: 50, max: 500, step: 10 }, // px
  claw_cd: { value: 1.7, min: 0.3, max: 6, step: 0.1 }, // s
  claw_dmg: { value: 22, min: 1, max: 200, step: 1 },
  claw_len: { value: 280, min: 80, max: 800, step: 10 }, // px
  yarn_cd: { value: 2.6, min: 0.3, max: 8, step: 0.1 }, // s
  yarn_dmg: { value: 28, min: 1, max: 300, step: 1 },
  yarn_radius: { value: 80, min: 30, max: 300, step: 5 }, // px blast
  boots_bonus: { value: 0.1, min: 0, max: 0.5, step: 0.01 }, // +speed per boots level
  heal_amount: { value: 30, min: 5, max: 200, step: 5 }, // hp from a heal card
  // ---- Gold and the shop between runs ----
  gold_per_10s: { value: 1, min: 0, max: 20, step: 1 },
  gold_per_10kills: { value: 1, min: 0, max: 20, step: 1 },
  gold_boss: { value: 50, min: 0, max: 500, step: 5 },
  meta_cost_base: { value: 15, min: 1, max: 200, step: 1 }, // gold for the first level of an upgrade
  meta_hp_step: { value: 10, min: 1, max: 100, step: 1 }, // +max hp per level
  meta_speed_step: { value: 0.05, min: 0.01, max: 0.3, step: 0.01 }, // +speed per level
  meta_magnet_step: { value: 0.2, min: 0.05, max: 1, step: 0.05 }, // +pickup range per level
};
