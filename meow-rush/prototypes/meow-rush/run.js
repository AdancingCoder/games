'use strict';

function createMeowRun({
  CONFIG, CHAPTERS, W, H, storage, tone, playEffect, redesign, campaignOnly = false, fixedSeed, initialScene = 'title',
}) {
  const tune = new Proxy({}, { get: (_, key) => CONFIG[key].value });
  const maxChapter = campaignOnly ? CHAPTERS.length - 1 : Infinity;
  const arsenal = redesign?.weapons;
  const bootsBonus = arsenal ? 0.05 : tune.boots_bonus;

  let seed;
  function rng() { // mulberry32; every gameplay random call reads this, never Math.random
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const events = [];

  const WEAPON_IDS = ['star', 'fish', 'wave', 'claw', 'yarn', 'boots'];
  const MAX_LV = 5;

  const lvStar = l => ({ count: 1 + (l >= 2) + (l >= 4), dmg: tune.star_dmg * (1 + 0.25 * (l - 1)), cd: tune.star_cd * (l >= 3 ? 0.8 : 1) * (l >= 5 ? 0.8 : 1) });

  let popBudget = 0; // keeps a screen of pops from becoming noise
  function cue(name, freq, duration, type, volume) {
    if (playEffect) playEffect(name);
    else tone(freq, duration, type, volume);
  }
  const sfx = {
    pop() { if (popBudget > 0) return; popBudget = 0.05; cue('pop', 520 + rng() * 240, 0.07, 'triangle', 0.12); },
    gem() { if (popBudget > 0) return; popBudget = 0.04; cue('gem', 980 + rng() * 300, 0.06, 'sine', 0.08); },
    hurt() { cue('hurt', 160, 0.18, 'sawtooth', 0.25); },
    level() {
      if (playEffect) playEffect('upgrade');
      else [660, 880, 1100, 1320].forEach((f, i) => tone(f, 0.12, 'triangle', 0.2, i * 0.06));
    },
    boom() { cue('burst', 90, 0.25, 'square', 0.25); },
    boss() { cue('boss', 110, 0.6, 'sawtooth', 0.3); },
  };

  // ---- Saved between runs: gold, three small upgrades, chapters unlocked ----------------------
  // unlocked: the highest chapter index reached; cur: the one the next run plays; runs: seeds each run
  const META_KEY = 'meow-rush-meta';
  const META_DEFAULT = { gold: 0, hp: 0, speed: 0, magnet: 0, best: 0, unlocked: 0, cur: 0, runs: 0, sensitivity: 3, sidebarRewardClaimed: 0 };

  function loadMeta() {
    try {
      const saved = JSON.parse(storage.read(META_KEY) || '{}') || {};
      const progress = Object.assign({}, META_DEFAULT);
      for (const key of Object.keys(progress)) {
        if (Number.isSafeInteger(saved[key]) && saved[key] >= 0) progress[key] = saved[key];
      }
      progress.unlocked = Math.min(maxChapter, progress.unlocked);
      progress.cur = Math.min(progress.cur, progress.unlocked);
      progress.sensitivity = Math.max(1, Math.min(5, progress.sensitivity));
      if (redesign) {
        const finished = Number.isSafeInteger(saved.completed) ? saved.completed : progress.unlocked;
        progress.completed = Math.max(0, Math.min(CHAPTERS.length, finished));
        const skin = Number.isSafeInteger(saved.skin) ? redesign.cosmetics.skins[saved.skin] : null;
        progress.skin = skin && progress.completed >= skin.chapter ? saved.skin : 0;
        const oldHat = saved.hat === undefined && saved.skin === 3;
        progress.hat = progress.completed >= redesign.cosmetics.hat.chapter && (saved.hat === 1 || oldHat) ? 1 : 0;
        for (const { key, chapter } of redesign.cosmetics.effects) {
          progress[key] = progress.completed >= chapter && saved[key] === 1 ? 1 : 0;
        }
        progress.version = 2;
      }
      return progress;
    } catch (error) {
      return redesign ? { ...META_DEFAULT, completed: 0, skin: 0, hat: 0, effect: 0, clawEffect: 0, waveEffect: 0, version: 2 } : { ...META_DEFAULT };
    }
  }
  function saveMeta() {
    try { storage.write(META_KEY, JSON.stringify(meta)); } catch (error) { /* Progress still lasts this session. */ }
  }
  const meta = loadMeta();

  function missionAt(i) { return redesign?.chapters[Math.min(i, redesign.chapters.length - 1)]; }
  function bossArrival() { return missionAt(state.chapter)?.arrival ?? tune.boss_time; }
  function nextExperience(lvl) {
    if (!redesign) return tune.xp_base + tune.xp_growth * (lvl - 1);
    const costs = redesign.experienceCosts;
    return costs[lvl - 1] ?? costs[costs.length - 1] + (lvl - costs.length) * 30;
  }

  /** Chapter i (0-based) from CHAPTERS; past the last row, the last one again and harder each time. */
  function chapterAt(i) {
    const last = CHAPTERS.length - 1;
    if (i <= last) return CHAPTERS[i];
    const k = i - last, m = 1 + tune.beyond_last_step * k, c = CHAPTERS[last];
    return Object.assign({}, c, { name: `${c.name} +${k}`, hp: c.hp * m, boss: c.boss * m, gold: c.gold * m });
  }
  const SHOP = [
    { key: 'hp', name: '更多血量', statName: '生命上限', unit: '点', desc: () => `最大生命 +${tune.meta_hp_step}` },
    { key: 'speed', name: '更快脚步', statName: '基础移速', unit: '像素/秒', desc: () => `移速 +${Math.round(tune.meta_speed_step * 100)}%` },
    { key: 'magnet', name: '更大吸力', statName: '拾取范围', unit: '像素', desc: () => `拾取范围 +${Math.round(tune.meta_magnet_step * 100)}%` },
  ];
  const baseStats = {
    hp: level => tune.player_hp + level * tune.meta_hp_step,
    speed: level => tune.player_speed * (1 + level * tune.meta_speed_step),
    magnet: level => tune.magnet_radius * (1 + level * tune.meta_magnet_step),
  };
  const baseStat = (key, level = meta[key]) => baseStats[key](level);
  const shopCost = k => Math.round(tune.meta_cost_base * (1 + meta[k]) * (1 + meta[k] * 0.5));

  // ---- Enemies --------------------------------------------------------------------------
  const KINDS = {
    jelly: { img: 'enemy_jelly', h: 54, r: 26, colors: ['#ff8fb8', '#ffc2d9', '#ff5c93'], gem: 'blue' },
    lollipop: { img: 'enemy_lollipop', h: 66, r: 28, colors: ['#4fa8ff', '#ffffff', '#9fd3ff'], gem: 'blue' },
    mint: { img: 'enemy_mint', h: 58, r: 38, colors: ['#5fd68a', '#c9f7d9', '#2fae63'], gem: 'purple' },
    boss: { img: 'boss_cake', h: 230, r: 100, colors: ['#ffd1e3', '#ff4d6d', '#fff3c4', '#7ec8ff'], gem: 'gold' },
  };
  const GEM = { blue: { v: 1, h: 22, img: 'exp_blue' }, purple: { v: 5, h: 28, img: 'exp_purple' }, gold: { v: 25, h: 34, img: 'exp_gold' } };
  const MAX_GEMS = 350;
  const GEM_RANGE = 1800;
  let nextId = 1;
  function makeEnemy(kind, x, y, elite = false) {
    const minute = state.t / 60, grow = 1 + tune.enemy_hp_growth * minute;
    const base = { jelly: [tune.jelly_hp, tune.jelly_speed, tune.jelly_dmg], lollipop: [tune.lollipop_hp, tune.lollipop_speed, tune.lollipop_dmg], mint: [tune.mint_hp, tune.mint_speed, tune.mint_dmg], boss: [tune.boss_hp, tune.boss_speed, tune.boss_dmg] }[kind];
    const k = KINDS[kind], scale = elite ? 1.6 : 1;
    // A chapter toughens mints, elites and the boss; jellies and lollipops stay one star hit
    const ch = chapterAt(state.chapter), toughen = kind === 'mint' || elite ? ch.hp : 1;
    const mission = missionAt(state.chapter);
    const hp = kind === 'boss' ? (redesign?.bossHealth ?? base[0]) * (mission?.boss ?? ch.boss) : base[0] * grow * toughen * (elite ? tune.elite_hp_mult : 1);
    return { id: nextId++, kind, x, y, hp, maxHp: hp, speed: base[1], dmg: base[2] * (elite ? 1.5 : 1), r: k.r * scale, h: k.h * scale, elite,
      kx: 0, ky: 0, flash: 0, fishCd: 0, wob: rng() * 6.28, dead: false, face: 1, ai: { mode: 'walk', t: 0, dx: 0, dy: 0, summon: 0 } };
  }
  function spawnAround(kind, dist, angle, elite = false) {
    const p = state.player; state.enemies.push(makeEnemy(kind, p.x + Math.cos(angle) * dist, p.y + Math.sin(angle) * dist, elite));
  }
  const offscreen = () => Math.hypot(W / 2, H / 2) + 60;
  function pickKind() {
    const t = state.t, ch = chapterAt(state.chapter), w = [['jelly', 1], ['lollipop', t >= ch.lollipop_from ? 0.6 : 0], ['mint', t >= ch.mint_from ? 0.35 : 0]];
    let s = w.reduce((a, b) => a + b[1], 0) * rng();
    for (const [k, v] of w) { s -= v; if (s <= 0) return k; } return 'jelly';
  }

  // ---- Spatial grid for crowds -------------------------------------------------------------
  const CELL = 80;
  const grid = new Map(), freeBuckets = [];
  function buildGrid() {
    for (const bucket of grid.values()) {
      bucket.length = 0;
      freeBuckets.push(bucket);
    }
    grid.clear();
    // Math.floor, as near() uses: `| 0` rounds toward zero and filed every enemy left of or above
    // the start in the wrong cell, so shots flew through them
    for (const e of state.enemies) {
      if (e.dead) continue;
      const key = Math.floor(e.x / CELL) * 73856093 ^ Math.floor(e.y / CELL) * 19349663;
      let bucket = grid.get(key);
      if (!bucket) {
        bucket = freeBuckets.pop() || [];
        grid.set(key, bucket);
      }
      bucket.push(e);
    }
  }
  const MAX_R = 160; // the biggest enemy's radius (an elite or the boss) plus margin: an enemy is filed by its centre
  function near(x, y, r, fn) {
    r += MAX_R;
    const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL), y0 = Math.floor((y - r) / CELL), y1 = Math.floor((y + r) / CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++) { const a = grid.get(cx * 73856093 ^ cy * 19349663); if (a) for (const e of a) if (!e.dead) fn(e); }
  }
  function nearest(x, y, maxD, excluded) {
    let best = null, bd = maxD * maxD;
    for (const e of state.enemies) { if (e.dead || e === excluded) continue; const d = (e.x - x) ** 2 + (e.y - y) ** 2; if (d < bd) { bd = d; best = e; } }
    return best;
  }

  function retain(list, keep) {
    let end = 0;
    for (const item of list) {
      if (keep(item)) list[end++] = item;
    }
    list.length = end;
  }

  // ---- Run state ----------------------------------------------------------------------------
  let scene, state;
  function reset() {
    seed = fixedSeed || CONFIG.seed + meta.runs; // a new seed each run: no two runs alike
    const maxHp = baseStat('hp');
    state = {
      t: 0, score: 0, gained: '', kills: 0, won: false, goldEarned: 0,
      player: { x: 0, y: 0, hp: maxHp, maxHp, iframe: 0, face: 1, moving: 0, dirX: 1, dirY: 0, lvl: 1, xp: 0, need: nextExperience(1) },
      weapons: { star: 1 }, evolved: false, timers: { star: 0.4, wave: 1, claw: 0.6, yarn: 1 }, fishAngle: 0,
      enemies: [], shots: [], gems: [], parts: [], rings: [], slashes: [], bombs: [], texts: [],
      heart: null, nextHeartAt: 0,
      spawnAcc: 0, nextSurround: tune.surround_every, eliteDone: false, boss: null, bossSpawned: false,
      bossStartedAt: 0, bossEndsAt: 0, killsAtBoss: 0,
      pendingLv: 0, nextLevelAt: 0, cards: null, sel: 0, shake: 0, endT: 0, chapter: meta.cur,
      banner: { text: meta.runs ? `第 ${meta.cur + 1} 关 · ${chapterAt(meta.cur).name}` : '按住屏幕拖动，攻击全自动', t: 3.5 },
    };
    if (redesign) Object.assign(state, { waveIndex: 0, forecast: null, cache: null, clawEvolved: false,
      meteorAt: 0, clawWind: null, damage: {}, bossDamage: {},
    });
  }
  function addBanner(s, t = 2.5) { state.banner = { text: s, t }; }

  // ---- Damage, deaths, drops ---------------------------------------------------------------
  function hurtEnemy(e, dmg, kx = 0, ky = 0, source) {
    if (e.dead) return;
    if (redesign && source) {
      if (e.kind === 'boss' && e.ai.mode === 'rest') dmg *= 1.25;
      state.damage[source] = (state.damage[source] || 0) + Math.min(e.hp, dmg);
      if (e.kind === 'boss') state.bossDamage[source] = (state.bossDamage[source] || 0) + Math.min(e.hp, dmg);
    }
    e.hp -= dmg; e.flash = 0.08;
    if (e.kind !== 'boss') { e.kx += kx; e.ky += ky; }
    if (e.hp <= 0) killEnemy(e);
  }
  function burst(x, y, colors, n, speed = 260, size = 7) {
    for (let i = 0; i < n && state.parts.length < 500; i++) {
      const a = rng() * 6.283, v = speed * (0.4 + rng() * 0.8);
      state.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5 + rng() * 0.3, max: 0.8, c: colors[(rng() * colors.length) | 0], rot: rng() * 6, s: size * (0.6 + rng() * 0.8) });
    }
  }
  function dropGem(x, y, kind) {
    const gems = state.gems;
    if (gems.length >= MAX_GEMS) {
      const oldestBlue = gems.findIndex(gem => gem.kind === 'blue' && !gem.pull);
      if (oldestBlue >= 0) gems.splice(oldestBlue, 1);
      else if (kind === 'blue') return;
      else gems.shift();
    }
    gems.push({ x, y, kind, pull: false, v: 0 });
  }
  function killEnemy(e) {
    e.dead = true; state.kills++; sfx.pop();
    const k = KINDS[e.kind];
    burst(e.x, e.y, k.colors, e.kind === 'boss' ? 120 : e.elite ? 30 : 9, e.kind === 'boss' ? 520 : 260);
    dropGem(e.x, e.y, e.elite ? 'gold' : k.gem);
    const p = state.player;
    if (e.kind !== 'boss' && !state.heart && state.t >= state.nextHeartAt && p.hp <= p.maxHp * tune.heal_drop_threshold && rng() < tune.heal_drop_chance) {
      state.heart = { x: e.x, y: e.y, pull: false, v: 0, life: tune.heal_drop_lifetime };
      state.nextHeartAt = state.t + tune.heal_drop_cooldown;
    }
    events.push({ type: 'kill', kind: e.kind });
    if (e.kind === 'boss') { state.shake = 1; endRun(true); }
  }

  // ---- Weapons each step -----------------------------------------------------------------------
  function fireWeapons(dt) {
    const p = state.player, W_ = state.weapons, T = state.timers;
    // Star volley at the nearest enemy; evolved: a meteor shower all around.
    T.star -= dt;
    if (T.star <= 0) {
      const s = lvStar(W_.star), target = preferredBoss(arsenal ? 570 : 0) || nearest(p.x, p.y, 700);
      if (arsenal) {
        const level = W_.star;
        const cd = arsenal.star.cooldown * (1 - 0.045 * (level - 1));
        const dmg = arsenal.star.damage * (1 + 0.21 * (level - 1));
        if (target && state.evolved && state.t >= state.meteorAt) {
          const hitCounts = new Map(), angle = Math.atan2(target.y - p.y, target.x - p.x);
          for (let i = 0; i < 6; i++) shoot(angle + i * Math.PI / 3, dmg * 1.15, 1, 21, true, hitCounts, 2, 0.56);
          state.meteorAt = state.t + arsenal.star.meteorCooldown;
        } else if (target) {
          const angle = Math.atan2(target.y - p.y, target.x - p.x);
          const count = level >= 3 ? 2 : 1;
          const hitCounts = new Map();
          for (let i = 0; i < count; i++) shoot(angle + (i - (count - 1) / 2) * 0.18, dmg, target.kind === 'boss' ? 1 : 0, 15, false, hitCounts, 1);
        }
        T.star = target ? cd : 0.1;
      } else if (state.evolved) {
        const n = 10, base = target ? Math.atan2(target.y - p.y, target.x - p.x) : state.t * 2;
        for (let i = 0; i < n; i++) shoot(base + i * 6.283 / n, s.dmg * 1.6, 2, 26, true);
        T.star = s.cd * 0.85;
      } else if (target) {
        const a = Math.atan2(target.y - p.y, target.x - p.x);
        for (let i = 0; i < s.count; i++) shoot(a + (i - (s.count - 1) / 2) * 0.14, s.dmg, 0, 15);
        T.star = s.cd;
      } else T.star = 0.1;
    }
    // Orbiting fish.
    if (W_.fish) {
      state.fishAngle += (arsenal?.fish.spin ?? tune.fish_spin) * dt;
      const dmg = (arsenal?.fish.damage ?? tune.fish_dmg) * (1 + (arsenal ? 0.23 : 0.2) * (W_.fish - 1));
      for (const { x, y } of fishPositions()) {
        near(x, y, 60, e => {
          if (e.fishCd > 0 || Math.hypot(e.x - x, e.y - y) >= e.r + (arsenal ? 30 : 20)) return;
          e.fishCd = arsenal ? 0.44 : 0.4;
          const d = Math.hypot(e.x - p.x, e.y - p.y) || 1;
          const push = arsenal ? 220 : 120;
          hurtEnemy(e, dmg, (e.x - p.x) / d * push, (e.y - p.y) / d * push, 'fish');
        });
      }
    }
    // Shockwave ring.
    if (W_.wave) {
      T.wave -= dt;
      if (T.wave <= 0) {
        const l = W_.wave;
        const radius = tune.wave_radius * (1 + 0.2 * (l - 1));
        if (arsenal && !nearest(p.x, p.y, radius + 40)) T.wave = arsenal.wave.warning;
        else {
          T.wave = arsenal ? arsenal.wave.cooldown - arsenal.wave.cooldownStep * (l - 1) : tune.wave_cd * (1 - 0.1 * (l - 1));
          state.rings.push({ x: p.x, y: p.y, r: 10, max: radius, dmg: (arsenal?.wave.damage ?? tune.wave_dmg) * (1 + 0.3 * (l - 1)), hit: new Set() });
          cue('wave', 300, 0.15, 'sine', 0.15);
        }
      }
    }
    // Piercing claw swipes, forward (and back from level 3).
    if (W_.claw) {
      T.claw -= dt;
      if (arsenal) updateClaw(dt);
      else if (T.claw <= 0) {
        const l = W_.claw; T.claw = tune.claw_cd * (1 - 0.08 * (l - 1));
        const len = tune.claw_len * (1 + 0.15 * (l - 1)), dmg = tune.claw_dmg * (1 + 0.3 * (l - 1));
        // Aimed at the nearest enemy in reach (fleeing faces away from the crowd); none near: where you walk
        const tgt = nearest(p.x, p.y, len * 1.2), aim = tgt ? Math.atan2(tgt.y - p.y, tgt.x - p.x) : Math.atan2(p.dirY, p.dirX);
        const dirs = [aim]; if (l >= 3) dirs.push(aim + Math.PI);
        for (const a of dirs) slash(a, len, dmg);
        tone(700, 0.08, 'sawtooth', 0.1);
      }
    }
    // Yarn bombs cover the closest threats first.
    if (W_.yarn) {
      T.yarn -= dt;
      if (T.yarn <= 0) {
        const l = W_.yarn, target = nearest(p.x, p.y, 450);
        if (arsenal && target) {
          T.yarn = arsenal.yarn.cooldown * (1 - 0.055 * (l - 1));
          const first = yarnTarget(p, null) || target;
          tossYarn(first, l);
          const second = l >= 4 && yarnTarget(p, first);
          if (second) tossYarn(second, l);
          return;
        }
        T.yarn = target ? tune.yarn_cd * (1 - 0.06 * (l - 1)) : 0.15;
        const targets = target ? [target] : [];
        if (target && l >= 4) targets.push(nearest(p.x, p.y, 450, target) || target);
        for (const tgt of targets) {
          state.bombs.push({ x0: p.x, y0: p.y, tx: tgt.x, ty: tgt.y, t: 0, dur: 0.55, r: tune.yarn_radius * (1 + 0.15 * (l - 1)), dmg: tune.yarn_dmg * (1 + 0.3 * (l - 1)) });
        }
      }
    }
  }
  function preferredBoss(range) {
    const b = state.boss, p = state.player;
    return range > 0 && b && !b.dead && Math.hypot(b.x - p.x, b.y - p.y) <= range ? b : null;
  }
  function fishPositions() {
    const p = state.player, level = state.weapons.fish || 0;
    const count = arsenal ? Math.min(5, 1 + level) : level;
    const radius = arsenal ? arsenal.fish.radius + 9 * Math.min(2, level - 1) : tune.fish_radius + 12 * (level - 1);
    return Array.from({ length: count }, (_, i) => {
      const angle = state.fishAngle + i * 2 * Math.PI / count;
      return { x: p.x + Math.cos(angle) * radius, y: p.y + Math.sin(angle) * radius, angle };
    });
  }
  function updateClaw(dt) {
    const p = state.player, level = state.weapons.claw, spec = arsenal.claw;
    const len = spec.length * (1 + (level - 1) * 0.12);
    const dmg = spec.damage * (1 + (level - 1) * 0.28);
    const wind = state.clawWind;
    if (wind) {
      wind.left -= dt;
      if (wind.left > 0) return;
      state.clawWind = null;
      slash(wind.angle, len, wind.follow ? dmg * 0.58 : dmg, true);
      if (!wind.follow && level >= 3) state.clawWind = { angle: wind.angle + (state.clawEvolved ? Math.PI : 0.38), left: spec.windup, follow: true };
      cue('claw', 675, 0.07, 'sawtooth', 0.09);
      return;
    }
    if (state.timers.claw > 0) return;
    let front = null, distance = Infinity;
    near(p.x, p.y, len, e => {
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy);
      if (d <= len + e.r && d < distance && dx * p.dirX + dy * p.dirY > d * 0.22) { front = e; distance = d; }
    });
    const target = preferredBoss(len + 25) || front || nearest(p.x, p.y, len + 40);
    if (!target) return;
    state.timers.claw = spec.cooldown * (1 - 0.07 * (level - 1));
    state.clawWind = { angle: Math.atan2(target.y - p.y, target.x - p.x), left: spec.windup, follow: false };
  }
  function yarnTarget(p, exclude) {
    const b = preferredBoss(440);
    if (!exclude && b?.ai.mode === 'rest') return b;
    const candidates = [], buckets = new Map();
    const cell = 115;
    near(p.x, p.y, 450, candidate => {
      const d = Math.hypot(candidate.x - p.x, candidate.y - p.y);
      if (d > 450) return;
      const key = Math.floor(candidate.x / cell) + ':' + Math.floor(candidate.y / cell);
      candidates.push({ candidate, key, d });
      buckets.set(key, (buckets.get(key) || 0) + 1);
    });
    let best = null, score = -Infinity;
    for (const { candidate, key, d } of candidates) {
      if (exclude && Math.hypot(candidate.x - exclude.x, candidate.y - exclude.y) < 150) continue;
      const value = Math.min(8, buckets.get(key)) * 70 - d + (candidate.kind === 'boss' ? 180 : 0);
      if (value > score) { score = value; best = candidate; }
    }
    return best;
  }
  function tossYarn(target, level) {
    const p = state.player, spec = arsenal.yarn;
    const dx = p.x - target.x, dy = p.y - target.y, d = Math.hypot(dx, dy) || 1;
    const lead = target.ai.mode === 'dash' ? 0 : Math.min(52, target.speed * spec.fuse);
    state.bombs.push({ x0: p.x, y0: p.y, tx: target.x + dx / d * lead, ty: target.y + dy / d * lead,
      t: 0, dur: spec.fuse, r: spec.radius * (1 + 0.125 * (level - 1)), dmg: spec.damage * (1 + 0.28 * (level - 1)) });
  }
  function shoot(a, dmg, pierce, size, followsPlayer = false, hitCounts, hitLimit, life = 1.4) {
    const p = state.player;
    state.shots.push({ x: p.x, y: p.y, vx: Math.cos(a) * tune.star_speed, vy: Math.sin(a) * tune.star_speed, dmg, pierce, life, hit: new Set(), size, rot: 0, followsPlayer, hitCounts, hitLimit });
  }
  function slash(a, len, dmg, fan = false) {
    const p = state.player, cx = Math.cos(a), cy = Math.sin(a);
    state.slashes.push({ x: p.x, y: p.y, a, len, life: 0.22, fan });
    near(p.x + cx * len / 2, p.y + cy * len / 2, len / 2 + 40, e => {
      const rx = e.x - p.x, ry = e.y - p.y, along = rx * cx + ry * cy, side = Math.abs(rx * cy - ry * cx);
      const hit = fan ? along >= 0 && Math.hypot(rx, ry) < len + e.r && side < along * 0.67 + e.r
        : along > -10 && along < len && side < e.r + 34;
      if (hit) hurtEnemy(e, dmg, cx * 160, cy * 160, 'claw');
    });
  }

  // ---- Level-up cards ------------------------------------------------------------------------
  function buildCards() {
    const W_ = state.weapons, pool = [];
    if (!state.evolved && W_.star >= (arsenal?.star.evolutionLevel ?? MAX_LV) && W_.boots) pool.push({ id: 'meteor', w: 5 });
    if (arsenal && !state.clawEvolved && W_.claw >= arsenal.claw.evolutionLevel && W_.fish) pool.push({ id: 'claw-burst', w: 5 });
    for (const id of WEAPON_IDS) {
      if (arsenal && state.player.lvl <= 3 && id === 'boots') continue;
      const l = W_[id] || 0;
      if (l < MAX_LV) pool.push({ id, w: l ? 1.3 : 1 });
    }
    const out = [];
    if (arsenal && state.player.lvl <= 3) {
      for (const owned of [false, true]) {
        const allowed = pool.filter(({ id }) => Boolean(W_[id]) === owned);
        if (allowed.length === 0) continue;
        const pick = allowed[Math.floor(rng() * allowed.length)];
        out.push(pick.id);
        pool.splice(pool.indexOf(pick), 1);
      }
    } else if (arsenal && pool.length && pool[0].w === 5) {
      out.push(pool.shift().id);
    }
    while (out.length < 3 && pool.length) {
      let s = pool.reduce((a, b) => a + b.w, 0) * rng(), i = 0;
      for (; i < pool.length - 1; i++) { s -= pool[i].w; if (s <= 0) break; }
      out.push(pool.splice(i, 1)[0].id);
    }
    if (out.length < 3) out.push(arsenal && state.bossSpawned ? 'restock' : 'gold');
    if (arsenal && out.length < 3 && !out.includes('restock')) out.push('restock');
    return out;
  }

  function pickCard(i) {
    const id = state.cards?.[i], p = state.player;
    if (!id) return;
    if (id === 'meteor') { state.evolved = true; state.timers.star = 0; }
    else if (id === 'claw-burst') { state.clawEvolved = true; state.timers.claw = 0; }
    else if (id === 'gold') state.goldEarned += 10;
    else if (id === 'restock') p.hp = Math.min(p.maxHp, p.hp + 30);
    else {
      if (arsenal && !state.weapons[id] && id in state.timers) state.timers[id] = id === 'wave' ? arsenal.wave.warning : 0;
      state.weapons[id] = (state.weapons[id] || 0) + 1;
    }
    events.push({ type: 'pick', id, lvl: p.lvl });
    state.cards = null; state.pendingLv--;
    burst(p.x, p.y, ['#ffe25a', '#ffffff', '#ff8fb8'], 26, 320);
    if (state.pendingLv > 0) openCards(); else scene = 'play';
  }
  function openCards() { state.cards = buildCards(); state.sel = Math.min(1, state.cards.length - 1); scene = 'levelup'; sfx.level(); }

  // ---- One step of play -------------------------------------------------------------------
  function updatePlay(dt, movement) {
    const p = state.player;
    state.t += dt; popBudget -= dt; state.shake = Math.max(0, state.shake - dt * 2.5);
    if (state.banner.t > 0) state.banner.t -= dt;
    // Move.
    const m = movement, spd = baseStat('speed') * (1 + (state.weapons.boots || 0) * bootsBonus);
    const stepX = m.x * spd * dt, stepY = m.y * spd * dt;
    p.x += stepX; p.y += stepY;
    p.moving = Math.hypot(m.x, m.y);
    if (p.moving > 0.1) { p.dirX = m.x / p.moving; p.dirY = m.y / p.moving; if (Math.abs(m.x) > 0.05) p.face = m.x > 0 ? 1 : -1; }
    p.iframe -= dt;
    // Spawn: the horde thickens by the minute; surround rings; the elite wave; the boss.
    spawnHorde(dt);
    // Enemies chase, push apart, hit.
    buildGrid();
    for (const e of state.enemies) {
      if (e.dead) continue;
      e.flash -= dt; e.fishCd -= dt; e.wob += dt * 8;
      if (e.kind === 'boss') bossThink(e, dt);
      else { const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1; e.x += dx / d * e.speed * dt; e.y += dy / d * e.speed * dt; e.face = dx > 0 ? 1 : -1; }
      e.x += e.kx * dt; e.y += e.ky * dt; e.kx *= 0.88; e.ky *= 0.88;
      if (e.kind !== 'boss') near(e.x, e.y, e.r * 2, o => { // soft push so the crowd spreads into a swarm
        if (o === e || o.kind === 'boss') return;
        const dx = e.x - o.x, dy = e.y - o.y, min = (e.r + o.r) * 0.8;
        if (Math.abs(dx) >= min || Math.abs(dy) >= min) return;
        const d = Math.hypot(dx, dy);
        if (d > 0 && d < min) { const push = (min - d) * 0.25; e.x += dx / d * push; e.y += dy / d * push; }
      });
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < e.r + 20 && p.iframe <= 0) {
        p.hp -= e.dmg; p.iframe = tune.player_iframes; state.shake = Math.min(1, state.shake + 0.35); sfx.hurt();
        events.push({ type: 'hurt', hp: p.hp });
        if (p.hp <= 0) { p.hp = 0; endRun(false); return; }
      }
      if (d > 1600 && e.kind !== 'boss') { e.dead = true; } // left far behind: recycled
    }
    buildGrid(); // enemies moved: weapons test against where they are now
    const existingShots = state.shots.length;
    fireWeapons(dt);
    // Evolved stars move with the cat as they spread. New stars already start at the new position.
    for (let i = 0; i < state.shots.length; i++) {
      const s = state.shots[i];
      if (s.followsPlayer && i < existingShots) { s.x += stepX; s.y += stepY; }
      s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt; s.rot += dt * 10;
      near(s.x, s.y, 40, e => {
        if (s.life <= 0 || s.hit.has(e.id) || Math.hypot(e.x - s.x, e.y - s.y) >= e.r + s.size * 0.6) return;
        const hits = s.hitCounts?.get(e.id) || 0;
        if (s.hitCounts && hits >= s.hitLimit) return;
        s.hitCounts?.set(e.id, hits + 1);
        s.hit.add(e.id);
        hurtEnemy(e, s.dmg, s.vx * 0.12, s.vy * 0.12, 'star');
        if (s.pierce-- <= 0) s.life = 0;
      });
    }
    // Shockwaves expand.
    for (const r of state.rings) {
      r.r += 650 * dt;
      if (!r.blast) near(r.x, r.y, r.r + 40, e => { const d = Math.hypot(e.x - r.x, e.y - r.y); if (!r.hit.has(e.id) && Math.abs(d - r.r) < e.r + 16) { r.hit.add(e.id); hurtEnemy(e, r.dmg, (e.x - r.x) / (d || 1) * 420, (e.y - r.y) / (d || 1) * 420, 'wave'); } });
    }
    // Yarn bombs land.
    for (const b of state.bombs) {
      b.t += dt;
      if (b.t >= b.dur && !b.done) {
        b.done = true; sfx.boom(); state.shake = Math.min(1, state.shake + 0.15);
        burst(b.tx, b.ty, ['#ff8fb8', '#ffd1e3', '#ffffff'], 18, 300);
        state.rings.push({ x: b.tx, y: b.ty, r: b.r, max: b.r, dmg: 0, hit: new Set(), fade: 0.25, blast: true });
        near(b.tx, b.ty, b.r + 40, e => { const d = Math.hypot(e.x - b.tx, e.y - b.ty); if (d < b.r + e.r) hurtEnemy(e, b.dmg, (e.x - b.tx) / (d || 1) * 300, (e.y - b.ty) / (d || 1) * 300, 'yarn'); });
      }
    }
    // Candies fly to the cat.
    const magnet = baseStat('magnet');
    for (const g of state.gems) {
      const reach = redesign && state.chapter === 0 && p.lvl === 1 && g.kind === 'blue' ? Math.max(magnet, redesign.openingMagnet) : magnet;
      if (pullPickup(g, reach, dt)) { g.got = true; p.xp += GEM[g.kind].v; sfx.gem(); if (!state.gemHint) { state.gemHint = true; events.push({ type: 'first-pickup', time: state.t }); addBanner('吃经验糖 → 顶部经验条满了就升级！', 2); } }
    }
    if (state.heart && scene === 'play') {
      const heart = state.heart;
      heart.life -= dt;
      if (heart.life <= 0) state.heart = null;
      else if (pullPickup(heart, magnet, dt)) {
        const restored = Math.min(tune.heal_amount, p.maxHp - p.hp);
        p.hp += restored;
        state.heart = null;
        cue('gem', 760, 0.12, 'sine', 0.17);
        events.push({ type: 'heal', amount: restored });
        addBanner(`爱心回血 +${restored}`, 1.2);
      }
    }
    if (state.cache && scene === 'play') {
      state.cache.life -= dt;
      if (state.cache.life <= 0) state.cache = null;
      else if (pullPickup(state.cache, 45, dt)) {
        p.xp += 20;
        state.cache = null;
        sfx.gem();
        events.push({ type: 'cache', time: state.t });
        addBanner('大颗经验糖 +20', 1.4);
      }
    }
    for (const q of state.parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.92; q.vy *= 0.92; q.life -= dt; q.rot += dt * 6; }
    for (const s of state.slashes) s.life -= dt;
    retain(state.enemies, e => !e.dead);
    retain(state.shots, shot => shot.life > 0);
    retain(state.rings, ring => ring.blast ? (ring.fade -= dt) > 0 : ring.r < ring.max);
    retain(state.bombs, bomb => !bomb.done);
    const gemRangeSquared = Math.max(GEM_RANGE, magnet) ** 2;
    retain(state.gems, g => !g.got && (g.x - p.x) ** 2 + (g.y - p.y) ** 2 <= gemRangeSquared);
    retain(state.parts, particle => particle.life > 0);
    retain(state.slashes, slash => slash.life > 0);
    state.score = state.kills;
    if (scene === 'play' && state.bossSpawned && state.t >= state.bossEndsAt) endRun(false, '超时未击败大魔王');
    if (scene === 'play') tryLevelUp();
  }
  function pullPickup(item, magnet, dt) {
    const p = state.player, dx = p.x - item.x, dy = p.y - item.y, d = Math.hypot(dx, dy);
    if (d < 26) return true;
    if (d < magnet) item.pull = true;
    if (item.pull) {
      item.v = Math.min(900, item.v + 1800 * dt);
      const travel = Math.min(d, item.v * dt) / d;
      item.x += dx * travel; item.y += dy * travel;
    }
    return false;
  }
  function tryLevelUp() {
    const p = state.player;
    if (p.xp >= p.need && state.t >= state.nextLevelAt) {
      p.xp -= p.need;
      p.lvl++;
      p.need = nextExperience(p.lvl);
      state.nextLevelAt = state.t + tune.xp_upgrade_gap;
      state.pendingLv++;
      events.push({ type: 'levelup', lvl: p.lvl });
    }
    if (state.pendingLv > 0) openCards();
  }
  function spawnHorde(dt) {
    const mission = missionAt(state.chapter), t = state.t, arrival = bossArrival();
    if (!state.opened) {
      state.opened = true;
      const count = mission ? 13 : tune.opening_jellies;
      for (let i = 0; i < count; i++) {
        const distance = mission ? 185 + rng() * 105 : 360 + rng() * 120;
        const angle = mission && i < 6 ? (i - 2.5) * 0.28 : i * 6.283 / count + rng() * 0.4;
        spawnAround('jelly', distance, angle);
      }
    }
    const frac = Math.min(1, t / arrival);
    let rate = tune.spawn_rate_start + (tune.spawn_rate_end - tune.spawn_rate_start) * Math.pow(frac, tune.spawn_ramp_power);
    rate *= chapterAt(state.chapter).spawn;
    if (mission) rate *= mission.rate;
    if (state.bossSpawned) rate *= mission ? 0.14 : 0.5;
    state.spawnAcc += rate * dt;
    while (state.spawnAcc >= 1) {
      state.spawnAcc--;
      if (state.enemies.length < (redesign?.regularEnemyLimit ?? tune.enemy_cap)) {
        const opening = mission && t < 16;
        spawnAround(pickKind(), opening ? 285 + rng() * 180 : offscreen() + rng() * 120, rng() * 6.283);
      }
    }
    if (mission && !state.bossSpawned) scriptedWave(mission);
    if (!mission && t >= state.nextSurround && !state.bossSpawned) {
      state.nextSurround += tune.surround_every; addBanner('糖果怪包围过来了！');
      const n = tune.surround_count, kind = t >= chapterAt(state.chapter).lollipop_from + 30 ? 'lollipop' : 'jelly';
      for (let i = 0; i < n; i++) spawnAround(kind, offscreen() - 60, i * 6.283 / n);
    }
    if (!mission && t >= tune.elite_wave_at && !state.eliteDone) {
      state.eliteDone = true; addBanner('精英薄荷糖来袭！');
      for (let i = 0; i < 3; i++) spawnAround('mint', offscreen(), rng() * 6.283, true);
      for (let i = 0; i < 24; i++) spawnAround('lollipop', offscreen() - 40, i * 6.283 / 24);
    }
    if (t >= arrival && !state.bossSpawned) {
      state.bossSpawned = true;
      state.bossStartedAt = t;
      state.bossEndsAt = t + (mission?.limit ?? tune.boss_timeout * Math.sqrt(chapterAt(state.chapter).boss));
      state.killsAtBoss = state.kills;
      sfx.boss(); addBanner('蛋糕大魔王来了！', 3); state.shake = 0.8;
      const boss = makeEnemy('boss', state.player.x, state.player.y - H * (mission ? 0.36 : 0.55)); state.enemies.push(boss); state.boss = boss;
      events.push({ type: 'boss' });
    }
  }
  function scriptedWave(mission) {
    const next = mission.waves[state.waveIndex], p = state.player;
    if (!state.forecast && next && state.t >= next.at) {
      const side = next.bearing === 1 ? 1 : -1;
      const facing = Math.atan2(p.dirY, p.dirX);
      const angle = next.mode === 'flank' ? (side > 0 ? 0 : Math.PI) : facing + side * 0.92;
      state.forecast = { next, angle, x: p.x, y: p.y, ends: state.t + 1.2 };
      addBanner(next.label, 2.1);
      events.push({ type: 'wave-warning', mode: next.mode, at: Math.round(state.t) });
    }
    const pending = state.forecast;
    if (!pending || state.t < pending.ends) return;
    const { next: wave, angle, x, y } = pending;
    const place = (px, py) => {
      if (state.enemies.length >= redesign.enemyLimit - 1) return;
      const dx = px - p.x, dy = py - p.y, d = Math.hypot(dx, dy);
      if (d < 150) {
        px = p.x + (d ? dx / d : Math.cos(angle)) * 150;
        py = p.y + (d ? dy / d : Math.sin(angle)) * 150;
      }
      state.enemies.push(makeEnemy(wave.kind, px, py, wave.elite));
    };
    if (wave.mode === 'cache') {
      const cx = x + 340 * Math.cos(angle), cy = y + 340 * Math.sin(angle);
      state.cache = { x: cx, y: cy, life: 13, pull: false, v: 0 };
      for (let i = 0; i < wave.count; i++) {
        const a = i * Math.PI * 2 / wave.count;
        place(cx + Math.cos(a) * 98, cy + Math.sin(a) * 98);
      }
    } else {
      for (let i = 0; i < wave.count; i++) {
        const spread = wave.mode === 'gap' ? 1.04 + 4.20 * i / Math.max(1, wave.count - 1)
          : (i - (wave.count - 1) / 2) * (wave.mode === 'cluster' ? 0.022 : 0.085);
        const r = (wave.mode === 'gap' ? 360 : 430) + rng() * 85;
        place(x + Math.cos(angle + spread) * r, y + Math.sin(angle + spread) * r);
      }
    }
    state.forecast = null;
    state.waveIndex++;
    events.push({ type: 'wave', mode: wave.mode, count: wave.count });
  }
  /** The cake boss: walks after you, winds up and charges, and calls jellies around itself. */
  function bossThink(e, dt) {
    const p = state.player, ai = e.ai, dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
    const mission = missionAt(state.chapter), secondPhase = mission && e.hp <= e.maxHp * 0.5;
    ai.t += dt; ai.summon += dt;
    if (ai.mode === 'walk') {
      e.x += dx / d * e.speed * dt; e.y += dy / d * e.speed * dt; e.face = dx > 0 ? 1 : -1;
      if (ai.t >= chapterAt(state.chapter).dash * (secondPhase ? 0.78 : 1)) { ai.mode = 'wind'; ai.t = 0; ai.dx = dx / d; ai.dy = dy / d; }
    } else if (ai.mode === 'wind') {
      if (ai.t >= 0.8) { ai.mode = 'dash'; ai.t = 0; state.shake = Math.min(1, state.shake + 0.3); cue('boss', 80, 0.3, 'sawtooth', 0.25); }
    } else if (ai.mode === 'dash') {
      e.x += ai.dx * tune.boss_dash_speed * dt; e.y += ai.dy * tune.boss_dash_speed * dt;
      if (ai.t >= 0.65) {
        if (secondPhase && state.chapter === 4 && !ai.chained) {
          ai.chained = true; ai.mode = 'wind'; ai.dx = dx / d; ai.dy = dy / d;
        } else {
          ai.chained = false; ai.mode = mission ? 'rest' : 'walk';
        }
        ai.t = 0;
      }
    } else if (ai.mode === 'rest' && ai.t >= mission.rest) {
      ai.mode = 'walk'; ai.t = 0;
    }
    if (ai.summon >= chapterAt(state.chapter).summon * (mission ? 1.4 : 1)) {
      ai.summon = 0;
      const n = mission ? Math.min(Math.ceil(tune.boss_summon_count / 2), redesign.enemyLimit - state.enemies.length)
        : tune.boss_summon_count;
      for (let i = 0; i < n; i++) { const a = i * 6.283 / n; state.enemies.push(makeEnemy('jelly', e.x + Math.cos(a) * 130, e.y + Math.sin(a) * 130)); }
      burst(e.x, e.y, KINDS.boss.colors, 20, 300);
    }
  }
  function endRun(won, lossMessage = '小猫被糖果淹没了…') {
    if (scene === 'results' || scene === 'over') return;
    const s = state; s.won = won;
    const ch = chapterAt(s.chapter);
    const rewardedTime = s.bossSpawned ? s.bossStartedAt : s.t;
    const rewardedKills = s.bossSpawned ? s.killsAtBoss : s.kills;
    const gold = Math.round((Math.floor(rewardedTime / 10) * tune.gold_per_10s + Math.floor(rewardedKills / 10) * tune.gold_per_10kills + (won ? tune.gold_boss : 0)) * ch.gold) + s.goldEarned;
    s.goldEarned = gold; meta.gold += gold; meta.best = Math.max(meta.best, Math.floor(s.t)); meta.runs++;
    if (won) meta.unlocked = Math.min(maxChapter, Math.max(meta.unlocked, s.chapter + 1));
    if (won && redesign) meta.completed = Math.min(CHAPTERS.length, Math.max(meta.completed, s.chapter + 1));
    saveMeta();
    s.gained = won ? `第 ${s.chapter + 1} 关通关！` : lossMessage;
    events.push({ type: 'end', won, gold });
    scene = won ? 'results' : 'over';
    if (won) playEffect?.('clear');
  }

  function buy(k) { const c = shopCost(k); if (meta.gold < c) { tone(140, 0.12, 'square', 0.15); return; } meta.gold -= c; meta[k]++; saveMeta(); sfx.level(); events.push({ type: 'buy', k }); }

  reset();
  scene = initialScene;

  return {
    tune, meta, KINDS, GEM, SHOP, events, fishPositions, bossArrival, bootsBonus,
    get scene() { return scene; },
    set scene(value) { scene = value; },
    get state() { return state; },
    get hasNextChapter() { return state.chapter < maxChapter; },
    reset, updatePlay, chapterAt, pickCard, baseStat, shopCost, buy, saveMeta,
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = createMeowRun;
