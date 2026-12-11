'use strict';

function createMeowRun({
  CONFIG, CHAPTERS, W, H, viewport, storage, tone, playEffect, redesign, campaignOnly = false, fixedSeed, initialScene = 'title',
  rewardedAdReady,
}) {
  const tune = new Proxy({}, { get: (_, key) => CONFIG[key].value });
  const maxChapter = campaignOnly ? CHAPTERS.length - 1 : Infinity;
  const arsenal = redesign?.weapons;
  const bootsBonus = arsenal ? 0.05 : tune.boots_bonus;
  const trial = redesign?.trial;
  const bossMoves = redesign?.bossAttacks;
  const trialChapter = CHAPTERS.findIndex(chapter => chapter.id && chapter.id === trial?.chapterId);
  const adRules = redesign?.rewardedAds;
  const view = viewport || { left: 0, top: 0, right: W, bottom: H };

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
  const META_BACKUP_KEY = `${META_KEY}-backup`;
  const META_DEFAULT = { gold: 0, hp: 0, speed: 0, magnet: 0, best: 0, unlocked: 0, cur: 0, runs: 0, sensitivity: 3, muted: 0, sidebarRewardClaimed: 0,
    rewardedAdDay: 0, rewardedAdCount: 0, rewardedAdAt: 0, sfxLevel: 2 };
  const saveSession = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  let saveSequence = 0, saveError = '', saving = false, pendingSave = null;

  function normalizeMeta(saved) {
    const progress = Object.assign({}, META_DEFAULT);
    for (const key of Object.keys(progress)) {
      if (Number.isSafeInteger(saved[key]) && saved[key] >= 0) progress[key] = saved[key];
    }
    progress.unlocked = Math.min(maxChapter, progress.unlocked);
    progress.sensitivity = Math.max(1, Math.min(5, progress.sensitivity));
    progress.muted = progress.muted === 1 ? 1 : 0;
    progress.sfxLevel = Math.max(1, Math.min(3, progress.sfxLevel));
    progress.savedOperations = Array.isArray(saved.savedOperations) ? saved.savedOperations.filter(id => typeof id === 'string').slice(-32) : [];
    if (redesign) {
      const finished = Number.isSafeInteger(saved.completed) ? saved.completed : progress.unlocked;
      progress.completed = Math.max(0, Math.min(CHAPTERS.length, finished));
      progress.unlocked = Math.min(maxChapter, Math.max(progress.unlocked, progress.completed));
      const skin = Number.isSafeInteger(saved.skin) ? redesign.cosmetics.skins[saved.skin] : null;
      progress.skin = skin && progress.completed >= skin.chapter ? saved.skin : 0;
      const oldHat = saved.hat === undefined && saved.skin === 3;
      progress.hat = progress.completed >= redesign.cosmetics.hat.chapter && (saved.hat === 1 || oldHat) ? 1 : 0;
      for (const { key, chapter } of redesign.cosmetics.effects) {
        progress[key] = progress.completed >= chapter && saved[key] === 1 ? 1 : 0;
      }
      for (const key of ['trialWave', 'trialBest', 'trialSurvival', 'trialBossRecord', 'trialRoundRecord']) {
        progress[key] = Number.isSafeInteger(saved[key]) && saved[key] > 0 ? saved[key] : 0;
      }
      progress.version = 2;
    }
    progress.cur = Math.min(progress.cur, progress.unlocked);
    return progress;
  }
  function decodeMeta(raw) {
    if (typeof raw !== 'string' || raw === '') return null;
    try {
      const saved = JSON.parse(raw);
      return saved && typeof saved === 'object' && !Array.isArray(saved) ? normalizeMeta(saved) : null;
    } catch { return null; }
  }
  function readMetaRecord() {
    const raw = storage.read(META_KEY);
    const progress = decodeMeta(raw);
    if (progress) return { progress, primary: raw };
    const backup = storage.read(META_BACKUP_KEY);
    const recovered = decodeMeta(backup);
    if (recovered) return { progress: recovered };
    if ((raw == null || raw === '') && (backup == null || backup === '')) return { progress: normalizeMeta({}) };
    throw new Error('Invalid save file');
  }

  const meta = normalizeMeta({});
  function refreshMeta() {
    if (saving || pendingSave) return;
    try {
      Object.assign(meta, readMetaRecord().progress);
      saveError = '';
    } catch { saveError = 'read'; }
  }
  function updateMeta(change, onSaved) {
    if (pendingSave || saveError) return false;
    pendingSave = { id: `${saveSession}-${++saveSequence}`, change, onSaved };
    retrySave();
    return true;
  }
  function retrySave() {
    if (saving) return;
    if (!pendingSave) { refreshMeta(); return; }
    const op = pendingSave;
    let failure = 'write';
    saving = true;
    saveError = '';
    const write = () => {
      failure = 'read';
      const { progress, primary } = readMetaRecord();
      if (progress.savedOperations.includes(op.id)) return { progress, accepted: true };
      const accepted = op.change(progress) !== false;
      if (!accepted) return { progress, accepted };
      progress.savedOperations = [...progress.savedOperations.slice(-31), op.id];
      failure = 'write';
      if (primary) storage.write(META_BACKUP_KEY, primary);
      storage.write(META_KEY, JSON.stringify(progress));
      return { progress, accepted };
    };
    const failed = () => { saving = false; saveError = failure; };
    const saved = ({ progress, accepted }) => {
      Object.assign(meta, progress);
      saving = false;
      pendingSave = null;
      op.onSaved?.(accepted);
    };
    let result;
    try { result = storage.transaction ? storage.transaction(write) : write(); }
    catch { failed(); return; }
    if (result?.then) result.then(saved, failed);
    else saved(result);
  }
  refreshMeta();

  function missionAt(i) { return redesign?.chapters[Math.min(i, redesign.chapters.length - 1)]; }
  function currentMission() { return state.trial ? trial : missionAt(state.chapter); }
  function bossArrival() { return state.trial ? state.nextTrialBoss : (currentMission()?.arrival ?? tune.boss_time); }
  function campaignBossApproach() {
    const approach = redesign?.campaignBossApproach;
    return approach && !state.trial && currentMission()?.bossPattern && state.t >= bossArrival() - approach.lead ? approach : null;
  }
  function trialUnlocked() { return trialChapter >= 0 && meta.completed > trialChapter; }
  function campaignTideAvailable(chapter) { return Boolean(missionAt(chapter)?.tide && redesign.campaignTide); }
  function trialGroupSize() { return 2 ** state.trialRounds; }
  const trialAttackOrders = {
    hybrid: ['cake', 'charge', 'fan', 'slam', 'ring', 'syrup'],
    melee: ['charge', 'slam'],
    ranged: ['cake', 'fan', 'ring', 'syrup'],
  };
  const bossDashSpeed = () => state.trial ? trial.bossCombat.chargeSpeed : currentMission()?.bossPattern ? tune.boss_dash_speed * 1.32 : tune.boss_dash_speed;
  const bossDashTime = () => state.trial ? trial.bossCombat.chargeTime : 0.65;
  const bossWarningLength = () => state.trial || currentMission()?.bossPattern ? bossDashSpeed() * bossDashTime() : 560;
  const trialDamageBonus = level => Math.min(1.8, Math.log1p(level / 8) * 8 * trial.masteryDamage);
  const focusBonus = level => 0.1 * Math.log1p(level || 0);
  const focus = weapon => focusBonus(state.trialPowers?.[`${weapon}-focus`]);
  function nextExperience(lvl, playingTrial) {
    if (!redesign) return tune.xp_base + tune.xp_growth * (lvl - 1);
    const costs = playingTrial ? trial.experienceCosts : redesign.experienceCosts;
    if (playingTrial) return costs[lvl - 1] ?? Math.min(trial.experienceCap, costs[costs.length - 1] + (lvl - costs.length) * 10);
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
  const shopCost = (k, progress = meta) => Math.round(tune.meta_cost_base * (1 + progress[k]) * (1 + progress[k] * 0.5));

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
    const minute = state.t / 60, grow = (1 + tune.enemy_hp_growth * minute) * (state.trial ? 1 + trial.enemyGrowthPerBoss * state.trialRounds : 1);
    const base = { jelly: [tune.jelly_hp, tune.jelly_speed, tune.jelly_dmg], lollipop: [tune.lollipop_hp, tune.lollipop_speed, tune.lollipop_dmg], mint: [tune.mint_hp, tune.mint_speed, tune.mint_dmg], boss: [tune.boss_hp, tune.boss_speed, tune.boss_dmg] }[kind];
    const k = KINDS[kind], scale = elite ? 1.6 : 1;
    // A chapter toughens mints, elites and the boss; jellies and lollipops stay one star hit
    const ch = chapterAt(state.chapter), toughen = kind === 'mint' || elite ? ch.hp : 1;
    const mission = currentMission();
    let hp = base[0] * grow * toughen * (elite ? tune.elite_hp_mult : 1);
    const trialBoss = state.trial && kind === 'boss';
    if (kind === 'boss') {
      const afterFourKings = state.trial ? Math.max(0, state.trialRounds - 2) : 0;
      const bossScale = state.trial ? (trial.boss + (state.trialRounds + afterFourKings ** 1.35) * trial.bossGrowth) / Math.min(trialGroupSize(), trial.bossActiveLimit) ** 0.35
        : (mission?.boss ?? ch.boss);
      hp = (redesign?.bossHealth ?? base[0]) * bossScale * (trialBoss ? trial.bossCombat.healthScale : 1);
    }
    const speed = trialBoss ? trial.bossCombat.chaseSpeed : base[1];
    const dmg = trialBoss ? trial.bossCombat.contactDamage : base[2] * (elite ? 1.5 : 1);
    return { id: nextId++, kind, x, y, hp, maxHp: hp, speed, dmg, r: k.r * scale, h: k.h * scale, elite,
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
  const TRIAL_BOSS_PARTICLE_LIMIT = 155;
  function near(x, y, r, fn, padding = MAX_R) {
    r += padding;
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
  function reset(mode) {
    seed = fixedSeed || CONFIG.seed + meta.runs; // a new seed each run: no two runs alike
    const maxHp = baseStat('hp');
    const playingTrial = mode === 'trial' && trialUnlocked();
    state = {
      t: 0, score: 0, gained: '', kills: 0, won: false, goldEarned: 0,
      player: { x: 0, y: 0, hp: maxHp, maxHp, iframe: 0, face: 1, moving: 0, dirX: 1, dirY: 0, size: 1, lvl: 1, xp: 0, need: nextExperience(1, playingTrial) },
      weapons: { star: 1 }, evolved: false, timers: { star: 0.4, wave: 1, claw: 0.6, yarn: 1 }, fishAngle: 0,
      enemies: [], shots: [], gems: [], parts: [], rings: [], slashes: [], bombs: [], texts: [],
      heart: null, nextHeartAt: 0,
      spawnAcc: 0, nextSurround: tune.surround_every, eliteDone: false, boss: null, bossSpawned: false,
      bossStartedAt: 0, bossEndsAt: 0, killsAtBoss: 0, bossAttacks: [], nextBossSoundAt: 0,
      pendingLv: 0, nextLevelAt: 0, cards: null, sel: 0, shake: 0, endT: 0, chapter: playingTrial ? trialChapter : meta.cur,
      firstRun: meta.runs === 0, settled: false, adShown: false, adGold: 0, revived: false,
      banner: { text: meta.runs ? `第 ${meta.cur + 1} 关 · ${chapterAt(meta.cur).name}` : '按住屏幕拖动，攻击全自动', t: 3.5 },
    };
    if (redesign) Object.assign(state, { waveIndex: 0, forecast: null, cache: null, clawEvolved: false,
      meteorAt: 0, clawWind: null, damage: {}, bossDamage: {}, trial: playingTrial,
      rerolls: redesign.cards.rerolls, boostDrop: null, nextBoostAt: 24, boostUntil: 0,
    });
    if (playingTrial) {
      Object.assign(state, { nextTrialBoss: trial.arrival, nextTrialElite: trial.firstElite, trialBosses: 0,
        trialRounds: 0, trialBossGroup: [], trialBossPending: 0, trialPowers: Object.create(null), trialForm: 'normal',
        trialEntryAt: 0, trialEntryAngle: -Math.PI / 2, trialEntryAngles: [],
        surgeOfferAt: 0, masteryDamage: 0, masteryRate: 0, bankedGold: 0 });
      addBanner('糖潮试炼 · 拾取经验壮大技能', 2.1);
    }
  }
  function addBanner(s, t = 2.5) { state.banner = { text: s, t }; }
  function refreshTrialForm() {
    const form = state.bossSpawned ? (state.trialPowers.giant ? 'giant' : 'normal') : (state.trialPowers.tiny ? 'tiny' : 'normal');
    state.trialForm = form;
    const size = form === 'tiny' ? 0.68 : form === 'giant' ? 1.12 + state.giantSteps * 0.17 : 1;
    if (state.clawWind) state.clawWind.len *= size / state.player.size;
    state.player.size = size;
  }

  // ---- Damage, deaths, drops ---------------------------------------------------------------
  function hurtEnemy(e, dmg, kx = 0, ky = 0, source) {
    if (e.dead) return;
    if (redesign && source) {
      if (state.trial) dmg *= 1 + trialDamageBonus(state.masteryDamage);
      if (state.trial && source === 'star' && e.kind === 'boss') dmg *= 1 + focus('star');
      if (e.kind === 'boss' && e.ai.mode === 'rest') dmg *= 1.25;
      state.damage[source] = (state.damage[source] || 0) + Math.min(e.hp, dmg);
      if (e.kind === 'boss') state.bossDamage[source] = (state.bossDamage[source] || 0) + Math.min(e.hp, dmg);
    }
    e.hp -= dmg; e.flash = 0.08;
    if (e.kind !== 'boss') { e.kx += kx; e.ky += ky; }
    if (e.hp <= 0) killEnemy(e);
  }
  function burst(x, y, colors, n, speed = 260, size = 7) {
    const partLimit = state.trial ? (state.bossSpawned ? TRIAL_BOSS_PARTICLE_LIMIT : 230) : 500;
    if (state.trial) {
      n = Math.min(n, state.fxBudget ?? 48, Math.max(0, partLimit - state.parts.length));
      state.fxBudget = (state.fxBudget ?? 48) - n;
    }
    for (let i = 0; i < n && state.parts.length < partLimit; i++) {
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
    if (e.formation) state.formationEnemies--;
    const k = KINDS[e.kind];
    burst(e.x, e.y, k.colors, e.kind === 'boss' ? 120 : e.elite ? 30 : 9, e.kind === 'boss' ? 520 : 260);
    dropGem(e.x, e.y, e.elite ? 'gold' : k.gem);
    const p = state.player;
    if (e.kind !== 'boss') {
      if (state.trial) p.xp += trial.killXp;
      else if (state.t <= redesign?.openingKillXpUntil) p.xp++;
    }
    if (state.trialPowers?.giant && e.kind !== 'boss' && state.giantSteps < 4 && state.kills >= state.giantAt) {
      state.giantSteps++;
      state.giantAt += 60;
      if (state.trialForm === 'giant') {
        refreshTrialForm();
        addBanner(`巨猫成长 ${state.giantSteps}/4`, 1.3);
      }
    }
    if (state.trialPowers?.feast && e.elite) {
      p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.12));
      for (const gem of state.gems) if ((gem.x - p.x) ** 2 + (gem.y - p.y) ** 2 < 430 ** 2) gem.pull = true;
    }
    if (e.kind !== 'boss' && !state.heart && state.t >= state.nextHeartAt && p.hp <= p.maxHp * tune.heal_drop_threshold && rng() < tune.heal_drop_chance) {
      state.heart = { x: e.x, y: e.y, pull: false, v: 0, life: tune.heal_drop_lifetime };
      state.nextHeartAt = state.t + tune.heal_drop_cooldown;
    }
    const boost = redesign?.boost;
    const eliteBoost = !state.trial && !state.bossSpawned && e.elite && !state.eliteBoostDropped && currentMission()?.eliteReward === 'boost';
    if (boost && e.kind !== 'boss' && !state.boostDrop && (eliteBoost
      || (state.trial && state.t >= state.nextBoostAt && (e.elite || rng() < boost.chance)))) {
      if (eliteBoost) state.eliteBoostDropped = true;
      state.boostDrop = { x: e.x, y: e.y, life: eliteBoost ? boost.eliteLifetime : boost.lifetime, pull: false, v: 0 };
      state.nextBoostAt = state.t + boost.interval;
      events.push({ type: 'boost-drop' });
    }
    events.push({ type: 'kill', kind: e.kind });
    if (e.kind === 'boss') {
      state.shake = 1;
      retain(state.bossAttacks, attack => attack.boss !== e);
      if (state.trial) {
        state.trialBosses++;
        state.goldEarned += Math.round(tune.gold_boss / Math.sqrt(trialGroupSize()));
        retain(state.trialBossGroup, boss => !boss.dead);
        state.boss = state.trialBossGroup[0] || null;
        if (state.boss || state.trialBossPending) return;
        state.bossSpawned = false;
        refreshTrialForm();
        state.trialRounds++;
        state.nextTrialBoss = state.t + trial.bossInterval;
        state.rerolls = Math.min(redesign.cards.rerolls, state.rerolls + 1);
        p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * trial.bossHeal));
        p.xp += Math.ceil(p.need * 0.5);
        events.push({ type: 'trial-boss-clear', count: state.trialBosses, round: state.trialRounds });
        addBanner(state.trialRounds === 3 ? '四王同场已攻破！' : `第 ${state.trialRounds} 轮大魔王已清空`, 2.5);
        saveRunProgress(state, false);
        playEffect?.('clear');
      } else endRun(true);
    }
  }

  // ---- Weapons each step -----------------------------------------------------------------------
  function fireWeapons(dt) {
    const p = state.player, W_ = state.weapons, T = state.timers;
    const boost = state.t < state.boostUntil ? redesign.boost.rate : 1;
    const cooldownStep = dt * boost * (state.trial ? 1 + state.masteryRate * trial.masteryRate : 1);
    // Star volley at the nearest enemy; evolved: a meteor shower all around.
    T.star -= cooldownStep;
    if (T.star <= 0) {
      const s = lvStar(W_.star), target = preferredBoss(arsenal ? 570 : 0) || nearest(p.x, p.y, 700);
      if (arsenal) {
        const level = W_.star;
        const cd = arsenal.star.cooldown * (1 - 0.045 * (level - 1)) * (level >= 3 ? arsenal.star.highLevelCooldown : 1);
        const dmg = arsenal.star.damage * (1 + 0.21 * (level - 1));
        const meteorRange = tune.star_speed * 0.50;
        const closeTarget = state.evolved && state.t >= state.meteorAt
          && (preferredBoss(meteorRange) || nearest(p.x, p.y, meteorRange));
        if (closeTarget) {
          const hitCounts = new Map(), angle = Math.atan2(closeTarget.y - p.y, closeTarget.x - p.x);
          for (let i = 0; i < 6; i++) shoot(angle + i * Math.PI / 3, dmg * 1.15, 1, 21, true, hitCounts, 2, 0.56);
          state.meteorAt = state.t + arsenal.star.meteorCooldown;
        } else if (target) {
          const angle = Math.atan2(target.y - p.y, target.x - p.x);
          const count = level >= 3 ? 2 : 1;
          const hitCounts = new Map();
          const pierce = target.kind === 'boss' ? 1 : 0;
          shoot(angle, dmg, pierce, 15, false, hitCounts, 1);
          if (count === 2) {
            state.starSide = -(state.starSide || 1);
            shoot(angle + state.starSide * 0.18, dmg, pierce, 15, false, hitCounts, 1);
          }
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
      const dmg = fishDamage();
      const hitReach = state.trial ? 44 * Math.sqrt(p.size) : arsenal ? 30 : 20;
      const hitGap = state.trial ? 0.3 / (1 + focus('fish')) : arsenal ? 0.44 : 0.4;
      for (const { x, y } of fishPositions()) {
        near(x, y, 60, e => {
          if (e.fishCd > 0 || Math.hypot(e.x - x, e.y - y) >= e.r + hitReach) return;
          e.fishCd = hitGap;
          const d = Math.hypot(e.x - p.x, e.y - p.y) || 1;
          const push = state.trial ? 55 : arsenal ? 220 : 120;
          hurtEnemy(e, dmg, (e.x - p.x) / d * push, (e.y - p.y) / d * push, 'fish');
        });
      }
    }
    // Shockwave ring.
    if (W_.wave) {
      T.wave -= cooldownStep;
      if (T.wave <= 0) {
        const l = W_.wave;
        const radius = tune.wave_radius * (1 + 0.2 * (l - 1)) * (1 + focus('wave')) * p.size;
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
      T.claw -= cooldownStep * (1 + focus('claw'));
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
      T.yarn -= cooldownStep;
      if (T.yarn <= 0) {
        const l = W_.yarn, target = nearest(p.x, p.y, 450);
        if (arsenal && target) {
          T.yarn = arsenal.yarn.cooldown * (1 - 0.055 * (l - 1));
          const radius = arsenal.yarn.radius * (1 + 0.125 * (l - 1)) * (state.trialPowers?.bloom ? 1.3 : 1) * p.size;
          const targets = yarnTargets(p, radius, l >= 4);
          for (const point of targets) tossYarn(point, l, radius);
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
    const p = state.player;
    if (!state.trial) {
      const b = state.boss;
      return range > 0 && b && !b.dead && Math.hypot(b.x - p.x, b.y - p.y) <= range ? b : null;
    }
    let target = null, best = range ** 2;
    for (const boss of state.trialBossGroup) {
      const distance = (boss.x - p.x) ** 2 + (boss.y - p.y) ** 2;
      if (!boss.dead && distance <= best) { target = boss; best = distance; }
    }
    return target;
  }
  const fishDamage = () => (arsenal?.fish.damage ?? tune.fish_dmg) * (1 + (arsenal ? 0.23 : 0.2) * (state.weapons.fish - 1));
  const fishRadius = level => state.trial ? (98 + 13 * Math.min(3, level - 1)) * state.player.size
    : arsenal ? arsenal.fish.radius + 9 * Math.min(2, level - 1) : tune.fish_radius + 12 * (level - 1);
  function fishPositions() {
    const p = state.player, level = state.weapons.fish || 0;
    const count = arsenal ? Math.min(5, 1 + level) : level;
    const outerCount = state.trialPowers?.reef ? 3 : 0;
    return Array.from({ length: count + outerCount }, (_, i) => {
      const radius = fishRadius(level) + (i >= count ? 78 * p.size : 0);
      const angle = i < count ? state.fishAngle + i * 2 * Math.PI / count : -state.fishAngle + (i - count) * 2 * Math.PI / outerCount;
      return { x: p.x + Math.cos(angle) * radius, y: p.y + Math.sin(angle) * radius, angle };
    });
  }
  function updateClaw(dt) {
    const p = state.player, level = state.weapons.claw, spec = arsenal.claw;
    const len = spec.length * (1 + (level - 1) * 0.12) * p.size * (state.trialPowers?.fault ? 1.15 : 1);
    const dmg = spec.damage * (1 + (level - 1) * 0.28);
    const wind = state.clawWind;
    if (wind) {
      wind.left -= dt;
      if (wind.left > 0) return;
      state.clawWind = null;
      slash(wind.angle, len, wind.follow ? dmg * 0.58 : dmg, true);
      if (!wind.follow && level >= 3) {
        const angle = clawAim(len, wind.angle);
        state.clawWind = { angle: angle ?? wind.angle + (state.clawEvolved ? Math.PI : Math.PI / 3), len, left: spec.windup, follow: true };
      }
      cue('claw', 675, 0.07, 'sawtooth', 0.09);
      return;
    }
    if (state.timers.claw > 0) return;
    const angle = clawAim(len);
    if (angle === null) return;
    state.timers.claw = spec.cooldown * (1 - 0.07 * (level - 1));
    state.clawWind = { angle, len, left: spec.windup, follow: false };
  }
  const CLAW_FAN = 0.59;
  const CLAW_SLOPE = Math.tan(CLAW_FAN);
  function inClawFan(dx, dy, radius, cx, cy) {
    const along = dx * cx + dy * cy;
    return along >= 0 && Math.abs(dx * cy - dy * cx) < along * CLAW_SLOPE + radius;
  }
  function clawAim(len, prior) {
    const p = state.player, targets = [];
    near(p.x, p.y, len, e => {
      const dx = e.x - p.x, dy = e.y - p.y;
      if (dx * dx + dy * dy < (len + e.r) ** 2) targets.push({ dx, dy, radius: e.r, boss: e.kind === 'boss' });
    });
    let best = null, score = 0;
    const facing = Math.atan2(p.dirY, p.dirX);
    for (let i = 0; i < 16 && targets.length; i++) {
      const angle = facing + i * Math.PI / 8;
      const overlap = prior === undefined ? 0 : Math.cos(angle - prior);
      if (overlap > 0.5) continue;
      const cx = Math.cos(angle), cy = Math.sin(angle);
      let hits = 0;
      for (const t of targets) {
        if (inClawFan(t.dx, t.dy, t.radius, cx, cy)) hits += t.boss ? 3 : 1;
      }
      if (!hits) continue;
      const value = hits + 0.2 * Math.cos(angle - facing) - (state.clawEvolved ? overlap * 0.3 : 0);
      if (value > score) { score = value; best = angle; }
    }
    return best;
  }
  function yarnTargets(p, radius, double) {
    const targets = [];
    near(p.x, p.y, 450, e => {
      const dx = p.x - e.x, dy = p.y - e.y, distance = Math.hypot(dx, dy);
      if (distance > 450) return;
      const mode = e.ai?.mode;
      const lead = e.kind === 'boss' && mode !== 'walk' ? 0 : Math.min(52, e.speed * arsenal.yarn.fuse);
      const dash = e.kind === 'boss' && mode === 'dash' ? Math.min(120, bossDashSpeed() * Math.max(0, bossDashTime() - e.ai.t)) : 0;
      targets.push({ x: e.x + dx / (distance || 1) * lead + (dash ? e.ai.dx * dash : 0),
        y: e.y + dy / (distance || 1) * lead + (dash ? e.ai.dy * dash : 0), distance, rest: e.kind === 'boss' && mode === 'rest' });
    });
    targets.sort((a, b) => Number(b.rest) - Number(a.rest) || a.distance - b.distance);
    const centers = targets.slice(0, 32), out = [];
    const coverage = radius ** 2, separation = Math.max(150, radius) ** 2;
    for (let i = 0; i < (double ? 2 : 1); i++) {
      let best = null, score = -Infinity;
      for (const candidate of centers) {
        if (out.some(other => (candidate.x - other.x) ** 2 + (candidate.y - other.y) ** 2 < separation)) continue;
        let count = 0;
        for (const e of targets) if ((e.x - candidate.x) ** 2 + (e.y - candidate.y) ** 2 <= coverage) count++;
        const value = count * 70 - candidate.distance + (candidate.rest ? 500 : 0);
        if (value > score) { score = value; best = candidate; }
      }
      if (best) out.push(best);
    }
    return out;
  }
  function tossYarn(point, level, radius) {
    const p = state.player, spec = arsenal.yarn;
    state.bombs.push({ x0: p.x, y0: p.y, tx: point.x, ty: point.y, t: 0, dur: spec.fuse, r: radius,
      dmg: spec.damage * (1 + 0.28 * (level - 1)) * (1 + focus('yarn')) });
  }
  function shoot(a, dmg, pierce, size, followsPlayer = false, hitCounts, hitLimit, life = 1.4) {
    const p = state.player;
    state.shots.push({ x: p.x, y: p.y, vx: Math.cos(a) * tune.star_speed, vy: Math.sin(a) * tune.star_speed, dmg, pierce, life, hit: new Set(), size: size * p.size, rot: 0, followsPlayer, hitCounts, hitLimit });
  }
  function slash(a, len, dmg, fan = false) {
    const p = state.player, cx = Math.cos(a), cy = Math.sin(a);
    state.slashes.push({ x: p.x, y: p.y, a, len, life: 0.22, fan });
    near(p.x + cx * len / 2, p.y + cy * len / 2, len / 2 + 40, e => {
      const rx = e.x - p.x, ry = e.y - p.y, along = rx * cx + ry * cy, side = Math.abs(rx * cy - ry * cx);
      const hit = fan ? rx * rx + ry * ry < (len + e.r) ** 2 && inClawFan(rx, ry, e.r, cx, cy)
        : along > -10 && along < len && side < e.r + 34;
      if (!hit) return;
      if (state.frostClaw && e.kind !== 'boss' && state.t >= (e.nextFrostAt ?? 0)) {
        e.frostUntil = state.t + redesign.frost.duration;
        e.nextFrostAt = state.t + redesign.frost.cooldown;
      }
      const power = state.trialPowers?.fault && (e.elite || e.kind === 'boss') ? 1.45 : 1;
      hurtEnemy(e, dmg * power, cx * 160, cy * 160, 'claw');
    });
  }

  // ---- Level-up cards ------------------------------------------------------------------------
  function cardPool(formation) {
    const W_ = state.weapons, pool = [];
    if (!state.evolved && W_.star >= (arsenal?.star.evolutionLevel ?? MAX_LV) && W_.boots) pool.push({ id: 'meteor', w: 5 });
    if (arsenal && !state.clawEvolved && W_.claw >= arsenal.claw.evolutionLevel && W_.fish) pool.push({ id: 'claw-burst', w: 5 });
    for (const id of WEAPON_IDS) {
      if (arsenal && state.player.lvl <= 3 && id === 'boots') continue;
      const l = W_[id] || 0;
      if (l < MAX_LV) pool.push({ id, w: l ? 1.3 : 1 });
    }
    if (arsenal && W_.yarn && W_.wave && !state.chainBurst) pool.push({ id: 'chain-burst', w: 1.5 });
    if (!state.trial && campaignTideAvailable(state.chapter) && !state.tide && W_.fish && W_.wave
      && state.player.lvl >= redesign.campaignTide.level) pool.push({ id: 'tide', w: 2.2 });
    if (arsenal && meta.completed >= redesign.cards.frostUnlock && W_.claw && W_.wave && !state.frostClaw) {
      pool.push({ id: 'frost-claw', w: 1.5 });
    }
    if (arsenal && !formation && !state.tacticUsed && meta.completed >= redesign.cards.tacticalUnlock
      && state.player.lvl >= redesign.cards.tacticalLevel && bossArrival() - state.t >= redesign.cards.tacticalLead) {
      pool.push({ id: 'save-pick', w: 0.85 });
    }
    if (state.trial && WEAPON_IDS.every(id => id === 'boots' || W_[id] === MAX_LV)) {
      if (trialDamageBonus(state.masteryDamage) < 1.8) pool.push({ id: 'mastery-damage', w: 1 });
      if (state.masteryRate < trial.masteryLimit) pool.push({ id: 'mastery-rate', w: 1 });
    }
    if (state.trial) {
      for (const [id, card] of Object.entries(trial.cards)) {
        if (state.player.lvl < card.level || (state.trialPowers[id] && !card.repeat)) continue;
        if (id === 'surge' && (state.t < state.surgeOfferAt || state.t < state.boostUntil)) continue;
        if (id === 'remedy' && state.player.hp > state.player.maxHp * 0.75) continue;
        if (!card.requires || Object.entries(card.requires).every(([weapon, level]) => (W_[weapon] ?? 0) >= level)) pool.push({ id, w: id === 'surge' ? 0.45 : 2.2 });
      }
    }
    return pool;
  }
  const isEvolution = id => id === 'meteor' || id === 'claw-burst';
  function isTrialGrowth(id) {
    const card = trial.cards[id];
    return id.startsWith('mastery-') || (card && (!card.repeat || card.type === '专精'));
  }
  function drawCard(pool) {
    let weight = pool.reduce((sum, card) => sum + card.w, 0) * rng();
    let i = 0;
    for (; i < pool.length - 1; i++) { weight -= pool[i].w; if (weight <= 0) break; }
    return pool.splice(i, 1)[0].id;
  }
  function buildCards(formation = false) {
    const W_ = state.weapons, pool = cardPool(formation);
    const out = [];
    if (formation || (state.trial && state.player.lvl > 3)) {
      while (pool[0]?.w === 5) out.push(pool.shift().id);
      if (out.length < 3) {
        const owned = pool.filter(({ id }) => W_[id] && id !== 'boots').sort((a, b) => W_[b.id] - W_[a.id]);
        const pick = owned[0] || pool.find(({ id }) => id !== 'boots');
        if (pick) { out.push(pick.id); pool.splice(pool.indexOf(pick), 1); }
      }
      const prepareStar = W_.star >= arsenal.star.evolutionLevel - 1 && !W_.boots;
      const prepareClaw = W_.claw >= arsenal.claw.evolutionLevel - 1 && !W_.fish;
      const partner = pool.find(({ id }) => (prepareStar && id === 'boots') || (prepareClaw && id === 'fish'));
      if (partner && out.length < 3) { out.push(partner.id); pool.splice(pool.indexOf(partner), 1); }
      if (state.trial) {
        const growth = pool.filter(({ id }) => isTrialGrowth(id));
        const desired = state.player.lvl >= 13 ? 2 : 1;
        while (growth.length && out.length < 3 && out.filter(isTrialGrowth).length < desired) {
          const id = drawCard(growth);
          out.push(id);
          pool.splice(pool.findIndex(card => card.id === id), 1);
        }
      }
    } else if (arsenal && state.player.lvl <= 3) {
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
    if (!state.trial && out.length < 3) {
      const tide = pool.findIndex(card => card.id === 'tide');
      if (tide >= 0) out.push(pool.splice(tide, 1)[0].id);
    }
    while (out.length < 3 && pool.length) out.push(drawCard(pool));
    if (out.length < 3) out.push(arsenal && state.bossSpawned ? 'restock' : 'gold');
    if (arsenal && out.length < 3 && !out.includes('restock')) out.push('restock');
    return out;
  }

  function toggleCardPin(i) {
    if (scene !== 'levelup' || state.rerolls <= 0 || state.rolled || !state.cards[i] || isEvolution(state.cards[i])) return;
    state.pinnedCard = state.pinnedCard === i ? -1 : i;
  }
  function rollOptions() {
    return cardPool(state.formationChoice).filter(({ id }) => !state.cards.includes(id));
  }
  function canReroll() {
    return Boolean(arsenal && scene === 'levelup' && state.rerolls > 0 && !state.rolled && state.picksLeft === state.startingPicks
      && state.hasRerollOptions && state.cards.some((id, i) => i !== state.pinnedCard && !isEvolution(id)));
  }
  function rerollCards() {
    if (!canReroll()) return false;
    const pool = rollOptions();
    const guaranteed = pool.find(card => isEvolution(card.id)) || (state.trial && state.player.lvl >= 13 && pool.find(({ id }) => isTrialGrowth(id))) || pool.filter(({ id }) => state.weapons[id])
      .sort((a, b) => state.weapons[b.id] - state.weapons[a.id])[0];
    state.cards = state.cards.map((id, i) => {
      if (i === state.pinnedCard || isEvolution(id) || pool.length === 0) return id;
      if (guaranteed && pool.includes(guaranteed)) return pool.splice(pool.indexOf(guaranteed), 1)[0].id;
      return drawCard(pool);
    });
    recordTrialOffer();
    state.rerolls--;
    state.rolled = true;
    sfx.level();
    events.push({ type: 'reroll' });
    return true;
  }

  function pickCard(i) {
    if (scene !== 'levelup') return;
    const id = state.cards?.[i], p = state.player;
    if (!id) return;
    if (id === 'meteor') { state.evolved = true; state.timers.star = 0; }
    else if (id === 'claw-burst') { state.clawEvolved = true; state.timers.claw = 0; }
    else if (id === 'chain-burst') state.chainBurst = true;
    else if (id === 'frost-claw') state.frostClaw = true;
    else if (id === 'tide' && !state.trial) state.tide = true;
    else if (id === 'mastery-damage') state.masteryDamage++;
    else if (id === 'mastery-rate') state.masteryRate++;
    else if (state.trial && trial.cards[id]) {
      if (trial.cards[id].type === '专精') state.trialPowers[id] = (state.trialPowers[id] || 0) + 1;
      else state.trialPowers[id] = true;
      if (id === 'giant') { state.giantSteps = 0; state.giantAt = state.kills + 60; }
      if (id === 'giant' || id === 'tiny') refreshTrialForm();
      if (id === 'skyfall') state.skyfallAt = state.t + 2;
      if (id === 'shield') state.shieldAt = state.t;
      if (id === 'surge') state.boostUntil = Math.max(state.boostUntil, state.t + 14);
      if (id === 'remedy') p.hp = Math.min(p.maxHp, p.hp + Math.round(p.maxHp * 0.35));
    }
    else if (id === 'save-pick') {
      state.tacticUsed = true; state.doubleNext = true;
      addBanner('留糖待选 · 下次经验升级可选两张', 2);
    }
    else if (id === 'gold') state.goldEarned += 10;
    else if (id === 'restock') p.hp = Math.min(p.maxHp, p.hp + 30);
    else {
      if (arsenal && !state.weapons[id] && id in state.timers) state.timers[id] = id === 'wave' ? arsenal.wave.warning : 0;
      state.weapons[id] = (state.weapons[id] || 0) + 1;
    }
    events.push({ type: 'pick', id, lvl: p.lvl });
    if (--state.picksLeft > 0 && state.cards.length > 1) {
      state.cards = state.cards.filter((_, index) => index !== i);
      state.sel = Math.min(i, state.cards.length - 1);
      return;
    }
    state.cards = null;
    if (state.formationChoice) state.formationChoice = false;
    else state.pendingLv--;
    burst(p.x, p.y, ['#ffe25a', '#ffffff', '#ff8fb8'], 26, 320);
    if (state.pendingLv > 0) openCards(); else scene = 'play';
  }
  function recordTrialOffer() {
    if (state.trial && state.cards.includes('surge')) state.surgeOfferAt = state.t + 60;
  }
  function openCards(formation = false) {
    state.formationChoice = formation;
    state.cards = buildCards(formation); state.sel = Math.min(1, state.cards.length - 1);
    recordTrialOffer();
    if (arsenal) {
      state.startingPicks = state.picksLeft = !formation && state.doubleNext ? 2 : 1;
      if (!formation) state.doubleNext = false;
      if (state.startingPicks === 2 && state.cards.length === 1) state.cards.push('gold');
      state.pinnedCard = -1;
      state.rolled = false;
      state.hasRerollOptions = state.rerolls > 0 && rollOptions().length > 0;
    } else state.picksLeft = 1;
    scene = 'levelup'; sfx.level();
  }

  // ---- One step of play -------------------------------------------------------------------
  function hitPlayer(damage) {
    const p = state.player;
    if (p.iframe > 0) return false;
    p.iframe = tune.player_iframes;
    if (state.trialPowers?.shield && state.t >= state.shieldAt) {
      state.shieldAt = state.t + 16;
      addBanner('糖壳护盾挡下一击', 1.2);
      return false;
    }
    p.hp = Math.max(0, p.hp - damage);
    state.shake = Math.min(1, state.shake + 0.35); sfx.hurt();
    events.push({ type: 'hurt', hp: p.hp });
    if (p.hp > 0) return false;
    if (canOfferRevive()) {
      state.endT = 0;
      scene = 'revive';
    } else endRun(false);
    return true;
  }

  function updatePlay(dt, movement) {
    if (saving || saveError || scene === 'revive') return;
    const p = state.player;
    if (state.trial) state.fxBudget = state.bossSpawned ? 28 : 44;
    state.t += dt; popBudget -= dt; state.shake = Math.max(0, state.shake - dt * 2.5);
    if (state.banner.t > 0) state.banner.t -= dt;
    // Move.
    const m = movement, spd = baseStat('speed') * (1 + (state.weapons.boots || 0) * bootsBonus) * (state.trialForm === 'tiny' ? 1.16 : 1);
    const stepX = m.x * spd * dt, stepY = m.y * spd * dt;
    p.vx = m.x * spd; p.vy = m.y * spd;
    p.x += stepX; p.y += stepY;
    p.moving = Math.hypot(m.x, m.y);
    if (p.moving > 0.1) { p.dirX = m.x / p.moving; p.dirY = m.y / p.moving; if (Math.abs(m.x) > 0.05) p.face = m.x > 0 ? 1 : -1; }
    p.iframe -= dt;
    // Spawn: the horde thickens by the minute; surround rings; the elite wave; the boss.
    spawnHorde(dt);
    // Enemies chase, push apart, hit.
    const recycleDistance = state.trial ? 1050 : (campaignBossApproach()?.recycleDistance ?? 1600);
    buildGrid();
    for (const e of state.enemies) {
      if (e.dead) continue;
      const wasCharging = e.kind === 'boss' && e.ai.mode === 'dash';
      e.flash -= dt; e.fishCd -= dt; e.wob += dt * 8;
      if (e.kind === 'boss') {
        bossThink(e, dt);
        if (state.trial && state.t >= e.ai.entryUntil && (e.ai.mode === 'walk' || e.ai.mode === 'ready' || e.ai.mode === 'rest')) separateTrialBoss(e, dt);
      }
      else {
        const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
        const speed = state.t < e.frostUntil ? e.speed * redesign.frost.speed : e.speed;
        e.x += dx / d * speed * dt; e.y += dy / d * speed * dt; e.face = dx > 0 ? 1 : -1;
      }
      e.x += e.kx * dt; e.y += e.ky * dt; e.kx *= 0.88; e.ky *= 0.88;
      if (e.kind !== 'boss') near(e.x, e.y, (e.r + KINDS.mint.r * 1.6) * 0.8, o => { // all non-boss bodies that can overlap
        if (o === e || o.kind === 'boss') return;
        const dx = e.x - o.x, dy = e.y - o.y, min = (e.r + o.r) * 0.8;
        if (Math.abs(dx) >= min || Math.abs(dy) >= min) return;
        const d = Math.hypot(dx, dy);
        if (d > 0 && d < min) { const push = (min - d) * 0.25; e.x += dx / d * push; e.y += dy / d * push; }
      }, 24);
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < e.r + 20 * p.size && p.iframe <= 0 && !(state.t < e.ai?.entryUntil)) {
        const charging = e.kind === 'boss' && (wasCharging || e.ai.mode === 'dash');
        const campaign = charging && !state.trial && currentMission()?.bossPattern;
        if (campaign && e.ai.dashHit) continue;
        if (campaign) e.ai.dashHit = true;
        const damage = state.trial && charging ? trial.bossCombat.chargeDamage
          : campaign ? Math.round(48 * campaign.damage) : e.dmg;
        if (hitPlayer(damage)) return;
      }
      if (d > recycleDistance && e.kind !== 'boss') { e.dead = true; } // left far behind: recycled
    }
    if (state.bossAttacks.length) {
      for (const attack of state.bossAttacks) if (updateBossAttack(attack, dt)) return;
      retain(state.bossAttacks, attack => state.t < attack.endAt);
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
    const tide = state.trialPowers?.tide || state.tide;
    for (const r of state.rings) {
      if (r.blast && arsenal) continue;
      const previous = r.r;
      r.r += 650 * dt;
      if (!r.blast) near(r.x, r.y, r.r + 40, e => {
        const d = Math.hypot(e.x - r.x, e.y - r.y);
        if (r.hit.has(e.id) || Math.abs(d - r.r) >= e.r + 16) return;
        r.hit.add(e.id);
        const push = state.trial ? 100 : 420;
        if (tide && e.kind !== 'boss') {
          const reach = fishRadius(state.weapons.fish);
          const distance = Math.hypot(e.x - p.x, e.y - p.y) || 1;
          const impulse = Math.max(-280, Math.min(140, (reach - distance) * 4)) / distance;
          hurtEnemy(e, r.dmg, (e.x - p.x) * impulse, (e.y - p.y) * impulse, 'wave');
        } else hurtEnemy(e, r.dmg, (e.x - r.x) / (d || 1) * push, (e.y - r.y) / (d || 1) * push, 'wave');
        if (tide && (state.trial || e.kind !== 'boss') && !e.dead && (r.fishHits ?? 0) < (state.trial ? 6 : redesign.campaignTide.maxHits)) {
          r.fishHits = (r.fishHits ?? 0) + 1;
          hurtEnemy(e, fishDamage() * (state.trial ? 0.8 : redesign.campaignTide.damageRatio), 0, 0, 'fish');
        }
      });
      if (!r.blast && state.chainBurst) {
        for (const bomb of state.bombs) {
          if (bomb.t < 0.10 || bomb.linked) continue;
          const distance = Math.hypot(bomb.tx - r.x, bomb.ty - r.y);
          if (distance + 16 < previous || distance - 16 > Math.min(r.max, r.r)) continue;
          bomb.linked = true;
          events.push({ type: 'chain-burst' });
        }
      }
    }
    // Yarn bombs land.
    for (const b of state.bombs) {
      b.t += dt;
      if ((b.t >= b.dur || b.linked) && !b.done) {
        b.done = true; sfx.boom(); state.shake = Math.min(1, state.shake + 0.15);
        burst(b.tx, b.ty, ['#ff8fb8', '#ffd1e3', '#ffffff'], 18, 300);
        state.rings.push({ x: b.tx, y: b.ty, r: b.r, max: b.r, dmg: 0, hit: new Set(), fade: 0.25, blast: true, linked: b.linked });
        near(b.tx, b.ty, b.r + 40, e => {
          const d = Math.hypot(e.x - b.tx, e.y - b.ty);
          if (d >= b.r + e.r) return;
          if (state.trialPowers?.bloom && e.kind !== 'boss') e.frostUntil = Math.max(e.frostUntil ?? 0, state.t + 1.4);
          hurtEnemy(e, b.dmg, (e.x - b.tx) / (d || 1) * 300, (e.y - b.ty) / (d || 1) * 300, 'yarn');
        });
      }
    }
    if (state.trialPowers?.skyfall && state.t >= state.skyfallAt) {
      state.skyfallAt = state.t + 12;
      state.skyfallFlashUntil = state.t + 0.45;
      for (const e of state.enemies) {
        const x = e.x - p.x + W / 2, y = e.y - p.y + H * 0.52;
        if (x < view.left - e.r || x > view.right + e.r || y < view.top - e.r || y > view.bottom + e.r) continue;
        hurtEnemy(e, e.kind === 'boss' ? 56 : 95, 0, 0, 'star');
      }
      cue('burst', 850, 0.14, 'sine', 0.18);
    }
    // Candies fly to the cat.
    const magnet = state.trial ? Math.max(trial.magnet, baseStat('magnet')) : baseStat('magnet');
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
    if (state.boostDrop && scene === 'play') {
      state.boostDrop.life -= dt;
      if (state.boostDrop.life <= 0) state.boostDrop = null;
      else if (pullPickup(state.boostDrop, state.trial ? 60 : redesign.boost.eliteMagnet, dt)) {
        state.boostUntil = Math.max(state.boostUntil, state.t + redesign.boost.duration);
        state.boostDrop = null;
        sfx.gem();
        events.push({ type: 'boost-pickup' });
        addBanner(`疾攻糖 · ${redesign.boost.duration} 秒内冷却加快`, 2);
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
    if (state.trial && events.length > 4096) events.splice(0, 1024);
    if (scene === 'play' && !state.trial && state.bossSpawned && state.t >= state.bossEndsAt) endRun(false, '超时未击败大魔王');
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
    const gap = state.trial ? trial.upgradeGap : tune.xp_upgrade_gap;
    if (p.xp >= p.need && state.t >= state.nextLevelAt) {
      p.xp -= p.need;
      p.lvl++;
      p.need = nextExperience(p.lvl, state.trial);
      state.nextLevelAt = state.t + gap;
      state.pendingLv++;
      events.push({ type: 'levelup', lvl: p.lvl });
    }
    if (state.pendingLv > 0) { openCards(); return; }
    if (state.t < state.nextLevelAt || (!state.trial && state.bossSpawned)) return;
    const formationLead = currentMission()?.formationLead;
    if (state.trial && state.trialRewardAt && (state.formationEnemies === 0 || state.t >= state.trialRewardAt)) {
      state.trialRewardAt = 0;
    } else if (formationLead && !state.formationOffered && (state.formationEnemies === 0 || state.t >= bossArrival() - formationLead)) {
      state.formationOffered = true;
    } else return;
    state.nextLevelAt = state.t + gap;
    events.push({ type: 'formation', time: state.t });
    openCards(true);
  }
  function spawnHorde(dt) {
    const mission = currentMission(), t = state.t, arrival = bossArrival();
    if (state.trial) { spawnTrial(dt); return; }
    if (!state.opened) {
      state.opened = true;
      const count = mission ? 13 : tune.opening_jellies;
      for (let i = 0; i < count; i++) {
        const distance = mission ? 185 + rng() * 105 : 360 + rng() * 120;
        const angle = mission && i < 6 ? (i - 2.5) * 0.28 : i * 6.283 / count + rng() * 0.4;
        spawnAround('jelly', distance, angle);
      }
    }
    const frac = Math.min(1, t / (mission?.rampUntil ?? arrival));
    let rate = tune.spawn_rate_start + (tune.spawn_rate_end - tune.spawn_rate_start) * Math.pow(frac, tune.spawn_ramp_power);
    rate *= chapterAt(state.chapter).spawn;
    if (mission) rate *= mission.rate;
    if (state.bossSpawned) rate *= mission ? 0.14 : 0.5;
    const enemyLimit = campaignBossApproach()?.enemyLimit ?? redesign?.regularEnemyLimit ?? tune.enemy_cap;
    state.spawnAcc += rate * dt;
    while (state.spawnAcc >= 1) {
      state.spawnAcc--;
      if (state.enemies.length < enemyLimit) {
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
    if (t >= arrival && !state.bossSpawned) spawnBoss(mission);
  }
  function spawnTrial(dt) {
    const { t, player: p } = state;
    if (!state.opened) {
      state.opened = true;
      for (let i = 0; i < trial.openingCount; i++) {
        const angle = i * Math.PI * 2 / trial.openingCount;
        spawnAround('jelly', 175 + rng() * 150, angle);
      }
    }
    const pace = Math.min(1, t / trial.rampTime);
    state.spawnAcc += (trial.spawnStart + (trial.spawnMax - trial.spawnStart) * pace) * (state.bossSpawned ? 0.7 : 1) * dt;
    while (state.spawnAcc >= 1) {
      state.spawnAcc--;
      if (state.enemies.length >= trial.regularLimit) continue;
      const angle = state.trialBossPending ? state.trialEntryAngle + (rng() - 0.5) * 2.5 : rng() * Math.PI * 2;
      const r = 345 + rng() * 215;
      const kind = rng();
      spawnAround(t >= 52 && kind < 0.22 ? 'mint' : t >= 15 && kind < 0.5 ? 'lollipop' : 'jelly', r, angle);
    }
    if (t >= state.nextTrialElite && !state.trialRewardAt && !state.bossSpawned) {
      state.nextTrialElite = t + trial.eliteInterval;
      state.formationEnemies = 0;
      state.trialRewardAt = t + trial.eliteRewardDelay;
      const angle = Math.atan2(p.dirY, p.dirX) + 1.1;
      for (let i = 0; i < trial.eliteCount && state.enemies.length < trial.enemyLimit - 1; i++) {
        spawnAround('mint', 390 + 40 * i, angle + i * 0.25, true);
        state.enemies[state.enemies.length - 1].formation = true;
        state.formationEnemies++;
      }
      addBanner('精英来袭 · 击败后可选强化');
      events.push({ type: 'trial-elite', count: state.formationEnemies });
    }
    if (t >= state.nextTrialBoss && !state.bossSpawned) spawnBoss(trial);
    else if (state.bossSpawned && state.trialBossPending > 0 && t >= state.trialEntryAt) spawnTrialBossBatch();
  }
  function spawnTrialBossBatch() {
    const entry = trial.bossEntry, total = trialGroupSize();
    const count = Math.min(state.trialBossPending, trial.bossActiveLimit - state.trialBossGroup.length, trial.enemyLimit - state.enemies.length);
    if (count <= 0) return;
    const p = state.player;
    for (let i = 0; i < count; i++) {
      const ordinal = total - state.trialBossPending + i;
      const role = total === 1 ? 'hybrid' : ordinal % 2 === 0 ? 'melee' : 'ranged';
      const lanes = state.trialEntryAngles.length, row = Math.floor(ordinal / lanes);
      const offset = row === 0 ? 0 : (row % 2 ? 1 : -1) * entry.spread;
      const angle = state.trialEntryAngles[ordinal % lanes] + offset;
      const dist = total === 1 ? H * 0.29 : entry.distance + (role === 'ranged' ? 135 : 0) + row % 4 * 54;
      const boss = makeEnemy('boss', p.x + Math.cos(angle) * dist, p.y + Math.sin(angle) * dist);
      boss.ai.summon = -i * 1.1;
      boss.ai.rushes = 0;
      boss.ai.role = role;
      boss.ai.orbit = ordinal % 4 < 2 ? 1 : -1;
      boss.ai.attackIndex = Math.floor(ordinal / 2) % trialAttackOrders[role].length;
      boss.ai.entryUntil = state.t + (role === 'hybrid' ? 0 : entry.grace);
      state.enemies.push(boss);
      state.trialBossGroup.push(boss);
    }
    state.trialBossPending -= count;
    state.boss = state.trialBossGroup[0];
    events.push({ type: 'trial-boss-entry', count });
  }
  function spawnBoss(mission) {
    state.bossSpawned = true;
    state.bossStartedAt = state.t;
    state.bossEndsAt = state.trial ? 0 : state.t + (mission?.limit ?? tune.boss_timeout * Math.sqrt(chapterAt(state.chapter).boss));
    state.killsAtBoss = state.kills;
    sfx.boss(); state.shake = 0.8;
    const p = state.player;
    if (state.trial) {
      const count = trialGroupSize();
      state.parts.length = Math.min(state.parts.length, TRIAL_BOSS_PARTICLE_LIMIT);
      state.trialBossPending = count;
      state.trialEntryAngle = count > 1 && p.moving > 0.1 ? Math.atan2(-p.dirY, -p.dirX) : -Math.PI / 2;
      state.trialEntryAngles = [0, -Math.PI / 2, Math.PI / 2].slice(0, Math.min(3, count)).map(offset => state.trialEntryAngle + offset);
      state.trialEntryAt = state.t + (count > 1 ? trial.bossEntry.warning : 0);
      if (count === 1) spawnTrialBossBatch();
      refreshTrialForm();
      addBanner(`第 ${state.trialRounds + 1} 轮 · ${count} 只大魔王！`, 3);
    } else {
      addBanner('蛋糕大魔王来了！', 3);
      const boss = makeEnemy('boss', p.x, p.y - H * (mission ? 0.36 : 0.55));
      state.enemies.push(boss); state.boss = boss;
    }
    events.push({ type: 'boss' });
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
    if (wave.formation) state.formationEnemies = 0;
    const place = (px, py) => {
      if (state.enemies.length >= redesign.enemyLimit - 1) return;
      const dx = px - p.x, dy = py - p.y, d = Math.hypot(dx, dy);
      if (d < 150) {
        px = p.x + (d ? dx / d : Math.cos(angle)) * 150;
        py = p.y + (d ? dy / d : Math.sin(angle)) * 150;
      }
      const enemy = makeEnemy(wave.kind, px, py, wave.elite);
      if (wave.formation) { enemy.formation = true; state.formationEnemies++; }
      state.enemies.push(enemy);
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
    events.push({ type: 'wave', mode: wave.mode, count: wave.count, elite: Boolean(wave.elite) });
  }
  /** Update the boss's movement, attacks and jelly summons. */
  function bossThink(e, dt) {
    const p = state.player, ai = e.ai, dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
    if (state.trial && state.t < ai.entryUntil) return;
    const mission = currentMission();
    ai.t += dt; ai.summon += dt;
    if (state.trial) moveTrialBoss(e, dt, dx, dy, d);
    else if (mission?.bossPattern) moveCampaignBoss(e, dt, dx, dy, d, mission.bossPattern);
    else if (ai.mode === 'walk') {
      e.x += dx / d * e.speed * dt; e.y += dy / d * e.speed * dt; e.face = dx > 0 ? 1 : -1;
      if (ai.t >= chapterAt(state.chapter).dash) { ai.mode = 'wind'; ai.t = 0; ai.dx = dx / d; ai.dy = dy / d; }
    } else if (ai.mode === 'wind') {
      if (ai.t >= 0.8) { ai.mode = 'dash'; ai.t = 0; state.shake = Math.min(1, state.shake + 0.3); cue('boss', 80, 0.3, 'sawtooth', 0.25); }
    } else if (ai.mode === 'dash') {
      e.x += ai.dx * tune.boss_dash_speed * dt; e.y += ai.dy * tune.boss_dash_speed * dt;
      if (ai.t >= 0.65) { ai.mode = 'walk'; ai.t = 0; }
    } else if (ai.mode === 'rest' && ai.t >= (mission?.rest ?? 1.2)) {
      ai.mode = 'walk'; ai.t = 0;
    }
    const bossCount = state.trial ? state.trialBossGroup.length : 1;
    if (ai.summon >= chapterAt(state.chapter).summon * (mission ? 1.4 : 1) * Math.sqrt(bossCount)) {
      ai.summon = 0;
      const enemyLimit = state.trial ? trial.enemyLimit : (campaignBossApproach()?.enemyLimit ?? redesign?.enemyLimit);
      const n = mission ? Math.min(Math.ceil(tune.boss_summon_count / (2 * bossCount)), enemyLimit - state.enemies.length)
        : tune.boss_summon_count;
      for (let i = 0; i < n; i++) { const a = i * 6.283 / n; state.enemies.push(makeEnemy('jelly', e.x + Math.cos(a) * 130, e.y + Math.sin(a) * 130)); }
      burst(e.x, e.y, KINDS.boss.colors, 20, 300);
    }
  }
  function moveCampaignBoss(boss, dt, dx, dy, distance, pattern) {
    const ai = boss.ai, frenzy = boss.hp <= boss.maxHp * 0.5;
    if (ai.mode === 'walk') {
      const speed = distance > 480 ? 380 : 155;
      boss.x += dx / distance * speed * dt;
      boss.y += dy / distance * speed * dt;
      boss.face = dx > 0 ? 1 : -1;
      const order = frenzy ? pattern.frenzy : pattern.opening;
      const followUp = ai.frenzy === frenzy && frenzy && order[ai.attackIndex] === ai.lastAttack;
      if (ai.t < (followUp ? 0.35 : pattern.pursue * (frenzy ? 0.68 : 1))) return;
      if (ai.frenzy !== frenzy) {
        ai.frenzy = frenzy;
        ai.attackIndex = 0;
        if (frenzy) addBanner('大魔王变招了！', 1.4);
      }
      for (let offset = 0; offset < order.length; offset++) {
        const index = (ai.attackIndex + offset) % order.length, kind = order[index];
        const spec = bossMoves[kind];
        const reach = kind === 'charge' ? bossWarningLength() + boss.r
          : kind === 'cake' ? 650 : kind === 'fan' ? spec.speed * spec.duration
          : kind === 'syrup' ? spec.length + 95 : spec.radius + (kind === 'slam' ? 24 : 0);
        if (distance > reach || (kind === 'syrup' && distance < 105)) continue;
        ai.attackIndex = (index + 1) % order.length;
        ai.lastAttack = kind;
        if (kind === 'charge') {
          ai.dx = dx / distance; ai.dy = dy / distance;
          if (!dx && !dy) ai.dy = 1;
          ai.mode = 'wind'; ai.t = 0; ai.dashHit = false;
          events.push({ type: 'boss-attack', kind, boss: boss.id });
        } else beginBossAttack(boss, kind, { ...spec, damage: Math.round(spec.damage * pattern.damage) });
        return;
      }
    } else if (ai.mode === 'wind' && ai.t >= (frenzy ? 0.62 : 0.86)) {
      ai.mode = 'dash'; ai.t = 0;
      state.shake = Math.max(state.shake, 0.25);
      bossAttackCue(80, 0.3, 'sawtooth', 0.25);
    } else if (ai.mode === 'dash') {
      const step = Math.max(0, Math.min(dt, bossDashTime() - (ai.t - dt)));
      boss.x += ai.dx * bossDashSpeed() * step;
      boss.y += ai.dy * bossDashSpeed() * step;
      if (ai.t >= bossDashTime()) { ai.mode = 'rest'; ai.t = 0; }
    } else if (ai.mode === 'rest' && ai.t >= pattern.rest) {
      ai.mode = 'walk'; ai.t = 0;
    }
  }
  function moveTrialBoss(e, dt, dx, dy, distance) {
    const ai = e.ai, spec = trial.bossCombat;
    const frenzy = e.hp <= e.maxHp * 0.5;
    const far = distance > spec.catchUpDistance;
    const pack = Math.min(trialGroupSize(), trial.bossActiveLimit);
    if (ai.mode === 'walk') {
      const pace = ai.role === 'ranged' ? Math.max(-0.8, Math.min(1, (distance - spec.rangedDistance) / 95)) : 1;
      const speed = (far ? spec.catchUpSpeed : e.speed) * pace;
      const strafe = (ai.role === 'ranged' && !far ? spec.rangedStrafe : ai.role === 'melee' && distance > 200 ? spec.meleeStrafe : 0) * ai.orbit;
      e.x += (dx * speed - dy * strafe) / distance * dt;
      e.y += (dy * speed + dx * strafe) / distance * dt;
      e.face = dx > 0 ? 1 : -1;
      const chase = (far ? spec.farPursueTime : spec.pursueTime) * (frenzy ? 0.78 : 1);
      if (ai.t < chase) return;
      ai.mode = 'ready';
    }
    if (ai.mode === 'ready') {
      const attack = selectTrialAttack(e, distance);
      if (!attack) { ai.mode = 'walk'; ai.rushes = 0; return; }
      if (attack !== 'charge') { beginBossAttack(e, attack); return; }
      ai.dx = dx / distance || 0; ai.dy = dy / distance || 0;
      if (!ai.dx && !ai.dy) ai.dy = 1;
      ai.mode = 'wind'; ai.t = 0;
    } else if (ai.mode === 'wind' && ai.t >= (frenzy ? spec.frenzyWarning : spec.warning)) {
      ai.mode = 'dash'; ai.t = 0; state.shake = Math.min(1, state.shake + 0.3);
      bossAttackCue(80, 0.3, 'sawtooth', 0.25);
    } else if (ai.mode === 'dash') {
      const step = Math.max(0, Math.min(dt, bossDashTime() - (ai.t - dt)));
      e.x += ai.dx * bossDashSpeed() * step; e.y += ai.dy * bossDashSpeed() * step;
      if (ai.t < bossDashTime()) return;
      ai.rushes++;
      const maxRushes = frenzy ? (e.hp <= e.maxHp * 0.2 && pack <= 4 ? 3 : 2) : 1;
      ai.mode = ai.rushes < maxRushes ? 'ready' : 'rest';
      ai.t = 0;
    } else if (ai.mode === 'rest' && ai.t >= (frenzy ? spec.frenzyRecovery : spec.recovery)) {
      ai.mode = 'walk'; ai.t = 0; ai.rushes = 0;
    }
  }
  function separateTrialBoss(e, dt) {
    const spacing = trial.bossCombat.spacing;
    let forceX = 0, forceY = 0;
    for (const other of state.trialBossGroup) {
      if (other === e || other.dead) continue;
      let dx = e.x - other.x, dy = e.y - other.y;
      if (Math.abs(dx) >= spacing || Math.abs(dy) >= spacing) continue;
      if (!dx && !dy) dx = e.id < other.id ? -1 : 1;
      const distance = Math.hypot(dx, dy);
      if (distance >= spacing) continue;
      const push = (spacing - distance) * 2.6 / distance;
      forceX += dx * push; forceY += dy * push;
    }
    const damping = Math.min(1, 135 / (Math.hypot(forceX, forceY) || 1));
    e.x += forceX * damping * dt; e.y += forceY * damping * dt;
  }
  function selectTrialAttack(boss, distance) {
    const ai = boss.ai, spec = trial.bossCombat;
    const chargeReach = ai.role === 'melee' && !ai.rushes ? spec.meleeChargeReach : bossWarningLength() + boss.r;
    if (ai.rushes) return distance <= chargeReach ? 'charge' : null;
    const order = trialAttackOrders[ai.role];
    for (let i = 0; i < order.length; i++) {
      const index = (ai.attackIndex + i) % order.length, kind = order[index];
      const reach = kind === 'charge' ? chargeReach : kind === 'slam' ? bossMoves.slam.radius + 30
        : kind === 'ring' ? bossMoves.ring.radius : spec.rangedReach;
      if (distance > reach || (kind === 'syrup' && distance < 115)) continue;
      ai.attackIndex = (index + 1) % order.length;
      return kind;
    }
    return null;
  }
  function beginBossAttack(boss, kind, spec = bossMoves[kind]) {
    const p = state.player, ai = boss.ai;
    const lead = Math.min(spec.lead ?? 0, 185 / (Math.hypot(p.vx, p.vy) || 1));
    const aimX = p.x + p.vx * lead, aimY = p.y + p.vy * lead;
    const angle = Math.atan2(aimY - boss.y, aimX - boss.x), fireAt = state.t + spec.warn;
    const x = kind === 'cake' ? aimX : boss.x;
    const y = kind === 'cake' ? aimY : boss.y;
    state.bossAttacks.push({ boss, kind, spec, x, y, angle, fireAt, endAt: fireAt + spec.duration, spent: false });
    ai.mode = 'special'; ai.t = 0;
    events.push({ type: state.trial ? 'trial-attack' : 'boss-attack', kind, boss: boss.id });
  }
  function bossAttackCue(freq, duration, wave, volume) {
    if (state.t < state.nextBossSoundAt) return;
    state.nextBossSoundAt = state.t + 0.25;
    cue('boss', freq, duration, wave, volume);
  }
  function updateBossAttack(atk, dt) {
    const { spec } = atk;
    const life = state.t - atk.fireAt;
    if (life < 0) return false;
    if (state.t >= atk.endAt) {
      atk.boss.ai.mode = 'rest'; atk.boss.ai.t = 0;
      return false;
    }
    if (!atk.fired) { atk.fired = true; bossAttackCue(115, 0.16, 'sine', 0.13); }
    if (atk.spent) return false;
    const p = state.player, dx = p.x - atk.x, dy = p.y - atk.y, radius = 20 * p.size;
    const distance = Math.hypot(dx, dy);
    let hit;
    if (atk.kind === 'cake' || atk.kind === 'slam') {
      hit = distance < spec.radius + radius;
      atk.spent = true;
    } else if (atk.kind === 'fan') {
      hit = [-1, 0, 1].some(lane => {
        const angle = atk.angle + lane * spec.spread, range = life * spec.speed;
        return Math.hypot(dx - Math.cos(angle) * range, dy - Math.sin(angle) * range) < spec.radius + radius;
      });
    } else if (atk.kind === 'ring') {
      const reach = spec.start + (spec.radius - spec.start) * life / spec.duration;
      const prior = reach - (spec.radius - spec.start) * dt / spec.duration;
      const gap = Math.cos(Math.atan2(dy, dx) - atk.angle - Math.PI / 2) > Math.cos(spec.gap);
      hit = !gap && distance >= prior - spec.thickness / 2 - radius && distance <= reach + spec.thickness / 2 + radius;
    } else {
      const forward = dx * Math.cos(atk.angle) + dy * Math.sin(atk.angle);
      const side = dx * Math.sin(atk.angle) - dy * Math.cos(atk.angle);
      hit = forward >= 115 - radius && forward <= 115 + spec.length + radius && Math.abs(side) <= spec.halfWidth + radius;
    }
    if (!hit) return false;
    atk.spent = true;
    return hitPlayer(spec.damage);
  }
  function settleTrial() {
    if (state.trial && scene === 'pause') endRun(true);
  }
  function adDay(now) { return Math.floor((now + 8 * 3600000) / 86400000); }
  function canOfferAd(now) {
    if (!adRules || state.adShown || saving || saveError || !rewardedAdReady?.()) return false;
    if (meta.rewardedAdAt && now - meta.rewardedAdAt < adRules.cooldownMs) return false;
    return meta.rewardedAdDay !== adDay(now) || meta.rewardedAdCount < adRules.dailyLimit;
  }
  function canOfferRevive() {
    if (!canOfferAd(Date.now())) return false;
    const s = state, rules = adRules.chapterRevive;
    if (s.trial) return s.trialRounds >= adRules.trialRevive.minRounds;
    return s.chapter + 1 >= rules.firstChapter && s.t >= rules.minTime
      && (!s.bossSpawned || s.bossEndsAt - s.t >= rules.minBossTimeLeft);
  }
  function settlementAdGold() {
    const s = state;
    if (!s.settled || s.trial || s.firstRun || !canOfferAd(Date.now())) return 0;
    const rules = adRules.settlement;
    if ((!s.won && s.t < rules.minTime) || s.goldEarned < rules.minGold) return 0;
    return Math.min(rules.cap, Math.floor(s.goldEarned * rules.rate));
  }
  function beginRewardedAd(placement) {
    const s = state, offerScene = scene;
    const revive = placement === 'revive';
    const gold = placement === 'settlement' && (scene === 'over' || scene === 'results') ? settlementAdGold() : 0;
    if (revive ? scene !== 'revive' || !canOfferRevive() : !gold) return null;
    let handled = false;
    return outcome => {
      if (handled || state !== s || scene !== offerScene || s.adShown) return;
      handled = true;
      if (outcome !== 'completed' && outcome !== 'closed') return;
      s.adShown = true;
      if (outcome === 'closed') return;
      const now = Date.now(), day = adDay(now);
      // This operation and its existing retry ID commit the reward and frequency limit together.
      updateMeta(progress => {
        progress.gold += gold;
        progress.rewardedAdCount = progress.rewardedAdDay === day ? progress.rewardedAdCount + 1 : 1;
        progress.rewardedAdDay = day;
        progress.rewardedAdAt = now;
      }, () => {
        if (revive) {
          const rules = s.trial ? adRules.trialRevive : adRules.chapterRevive;
          s.player.hp = Math.ceil(s.player.maxHp * rules.health);
          s.player.iframe = rules.protection;
          s.player.moving = 0;
          s.revived = true;
          s.endT = 0;
          s.shake = 0;
        } else s.adGold = gold;
      });
    };
  }
  function continueRevivedRun() {
    if (scene !== 'revive' || !state.revived || saving || saveError) return;
    scene = 'play';
    addBanner(`复活保护 · ${state.player.iframe} 秒`, state.player.iframe);
  }
  function declineRevive() {
    if (scene === 'revive' && !state.revived) endRun(false);
  }
  function endRun(won, lossMessage = '小猫被糖果淹没了…') {
    if (scene === 'results' || scene === 'over') return;
    const s = state; s.won = won;
    s.endT = 0;
    s.gained = won ? (s.trial ? '本次试炼结束' : `第 ${s.chapter + 1} 关通关！`) : lossMessage;
    scene = won ? 'results' : 'over';
    saveRunProgress(s, true);
    if (won) playEffect?.('clear');
  }
  function saveRunProgress(s, final) {
    const ch = chapterAt(s.chapter);
    const capAtBoss = !s.trial && s.bossSpawned;
    const rewardedTime = capAtBoss ? s.bossStartedAt : s.t;
    const rewardedKills = capAtBoss ? s.killsAtBoss : s.kills;
    const bossBonus = s.won && !s.trial ? tune.gold_boss : 0;
    const gold = Math.round((Math.floor(rewardedTime / 10) * tune.gold_per_10s + Math.floor(rewardedKills / 10) * tune.gold_per_10kills + bossBonus) * ch.gold) + s.goldEarned;
    const credit = Math.max(0, gold - (s.bankedGold || 0));
    const recordTime = Math.floor(s.t), bossCount = s.trialBosses, rounds = s.trialRounds;
    updateMeta(progress => {
      progress.gold += credit;
      if (final) progress.runs++;
      if (s.trial && !s.revived) {
        progress.trialSurvival = Math.max(progress.trialSurvival, recordTime);
        progress.trialBossRecord = Math.max(progress.trialBossRecord, bossCount);
        progress.trialRoundRecord = Math.max(progress.trialRoundRecord, rounds);
      } else if (!s.trial) {
        progress.best = Math.max(progress.best, recordTime);
        if (s.won) progress.unlocked = Math.min(maxChapter, Math.max(progress.unlocked, s.chapter + 1));
        if (s.won && redesign) progress.completed = Math.min(CHAPTERS.length, Math.max(progress.completed, s.chapter + 1));
      }
    }, () => {
      if (s.trial) s.bankedGold = gold;
      if (final) {
        s.goldEarned = gold;
        s.settled = true;
        events.push({ type: 'end', won: s.won, gold });
      } else events.push({ type: 'trial-checkpoint', round: rounds, gold: credit });
    });
  }

  function buy(k) {
    updateMeta(progress => {
      const cost = shopCost(k, progress);
      if (progress.gold < cost) return false;
      progress.gold -= cost;
      progress[k]++;
    }, accepted => {
      if (!accepted) { tone(140, 0.12, 'square', 0.15); return; }
      sfx.level(); events.push({ type: 'buy', k });
    });
  }

  reset();
  scene = initialScene;

  return {
    tune, meta, KINDS, GEM, SHOP, events, fishPositions, bossArrival, bossWarningLength, bootsBonus, trialDamageBonus, trialGroupSize, focusBonus,
    get scene() { return scene; },
    set scene(value) { scene = value; },
    get state() { return state; },
    get saveStatus() { return saving ? 'saving' : saveError; },
    get hasNextChapter() { return !state.trial && state.chapter < maxChapter; },
    reset, updatePlay, chapterAt, pickCard, toggleCardPin, canReroll, rerollCards, trialUnlocked, campaignTideAvailable, settleTrial, baseStat, shopCost, buy, updateMeta, retrySave, refreshMeta,
    canOfferRevive, settlementAdGold, beginRewardedAd, continueRevivedRun, declineRevive,
  };
}

if (typeof module !== 'undefined' && module.exports) module.exports = createMeowRun;
