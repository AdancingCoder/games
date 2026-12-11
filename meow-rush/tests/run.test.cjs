'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const createRun = require('../prototypes/meow-rush/run.js');
const { CONFIG, CHAPTERS, REDESIGN } = require('../prototypes/meow-rush/config.js');
const { W, H } = require('../prototypes/meow-rush/field.js');

const STEP = 1 / 60;
const idle = { x: 0, y: 0 };

function start(overrides = {}, options = {}) {
  const config = JSON.parse(JSON.stringify(CONFIG));
  const data = new Map();
  for (const [key, value] of Object.entries({ opening_jellies: 0, spawn_rate_start: 0, spawn_rate_end: 0, ...overrides })) {
    config[key].value = value;
  }
  return createRun({
    CONFIG: config, CHAPTERS, W, H, tone() {}, initialScene: 'play', fixedSeed: 1,
    storage: { read: key => data.get(key), write: (key, value) => { data.set(key, value); } },
    ...options,
  });
}

function fireTestShot(game, x = 0, y = 0) {
  game.state.shots.push({ x, y, vx: 0, vy: 0, dmg: 100000, pierce: 0, life: 1, hit: new Set(), size: 10, rot: 0 });
}

test('permanent upgrade previews match the purchased values and next run', () => {
  const data = new Map([['meow-rush-meta', '{"gold":80}']]);
  const game = start({}, { storage: { read: key => data.get(key), write: (key, value) => { data.set(key, value); } } });
  const preview = Object.fromEntries(game.SHOP.map(({ key }) => [key, game.baseStat(key, game.meta[key] + 1)]));
  assert.deepEqual(preview, { hp: 160, speed: 420, magnet: 204 });

  for (const { key } of game.SHOP) game.buy(key);
  for (const { key } of game.SHOP) assert.equal(game.baseStat(key), preview[key]);

  game.reset();
  assert.equal(game.state.player.maxHp, preview.hp);
  game.updatePlay(STEP, { x: 1, y: 0 });
  assert.equal(game.state.player.x, preview.speed * STEP);
});

test('an old explorer hat migrates to a separate slot and can be worn with the raincoat', () => {
  let saved = JSON.stringify({ completed: 4, unlocked: 4, skin: 3, effect: 1 });
  const options = {
    redesign: REDESIGN, campaignOnly: true,
    storage: { read: () => saved, write: (_, value) => { saved = value; } },
  };
  const game = start({}, options);
  assert.equal(game.meta.skin, 0);
  assert.equal(game.meta.hat, 1);
  assert.equal(game.meta.effect, 1);

  game.updateMeta(progress => { progress.skin = 2; });
  const reopened = start({}, options);
  assert.equal(reopened.meta.skin, 2);
  assert.equal(reopened.meta.hat, 1);
});

const META_KEY = 'meow-rush-meta';

function lethalContact(game) {
  const { state } = game;
  state.player.hp = 1;
  state.player.iframe = 0;
  state.enemies.unshift({ id: 'test-contact', kind: 'jelly', x: state.player.x, y: state.player.y, r: 26,
    hp: 100, dmg: 10, speed: 0, kx: 0, ky: 0, wob: 0, flash: 0, fishCd: 0 });
  game.updatePlay(STEP, idle);
}

test('a rewarded chapter revive freezes the boss and can retry the same write after an uncertain commit', () => {
  const data = new Map([[META_KEY, '{"gold":30,"unlocked":1,"cur":1,"runs":1}']]);
  let failWrite = true;
  const game = start({}, { redesign: REDESIGN, rewardedAdReady: () => true, storage: {
    read: key => data.get(key),
    write(key, value) {
      data.set(key, value);
      if (key === META_KEY && failWrite) throw new Error('Missing write acknowledgement');
    },
  } });
  game.state.t = game.bossArrival();
  game.updatePlay(STEP, idle);
  lethalContact(game);
  assert.equal(game.scene, 'revive');
  const { t, bossEndsAt, boss, weapons } = game.state;
  game.updatePlay(3, idle);
  assert.equal(game.state.t, t);
  assert.deepEqual([game.meta.gold, game.meta.runs], [30, 1]);

  const reward = game.beginRewardedAd('revive');
  reward('completed');
  reward('completed');
  assert.equal(game.saveStatus, 'write');
  assert.equal(game.state.player.hp, 0);
  assert.equal(JSON.parse(data.get(META_KEY)).rewardedAdCount, 1);
  failWrite = false;
  game.retrySave();
  assert.equal(game.meta.rewardedAdCount, 1);
  assert.equal(game.state.player.hp, Math.ceil(game.state.player.maxHp * 0.4));
  assert.equal(game.state.player.iframe, 2);
  assert.equal(game.state.boss, boss);
  assert.equal(game.state.weapons, weapons);
  assert.equal(game.state.bossEndsAt, bossEndsAt);
  assert.equal(game.state.t, t);

  game.continueRevivedRun();
  assert.equal(game.scene, 'play');
  game.updatePlay(STEP, idle);
  assert.equal(game.state.player.hp, Math.ceil(game.state.player.maxHp * 0.4));
  lethalContact(game);
  assert.equal(game.scene, 'over');
  assert.equal(game.meta.runs, 2);
  assert.equal(game.settlementAdGold(), 0);
});

test('an interrupted revive can be skipped and the following reward callback cannot settle it twice', () => {
  const startChapter = (chapter, ready = true) => start({}, { redesign: REDESIGN,
    rewardedAdReady: () => ready,
    storage: { read: () => JSON.stringify({ cur: chapter, unlocked: chapter, runs: 1 }), write() {} },
  });
  for (const game of [startChapter(0), startChapter(1, false)]) {
    game.state.t = 65;
    lethalContact(game);
    assert.equal(game.scene, 'over');
  }
  const timedOut = startChapter(1);
  timedOut.state.t = timedOut.bossArrival();
  timedOut.updatePlay(STEP, idle);
  timedOut.state.t = timedOut.state.bossEndsAt;
  timedOut.state.player.iframe = 1;
  timedOut.updatePlay(STEP, idle);
  assert.equal(timedOut.scene, 'over');

  const game = startChapter(1);
  game.state.t = 100;
  lethalContact(game);
  assert.equal(game.scene, 'revive');
  game.beginRewardedAd('revive')('unavailable');
  const reward = game.beginRewardedAd('revive');
  reward('closed');
  reward('completed');
  assert.equal(game.state.player.hp, 0);
  assert.equal(game.beginRewardedAd('revive'), null);
  game.declineRevive();
  game.declineRevive();
  assert.equal(game.scene, 'over');
  assert.equal(game.meta.runs, 2);
  assert.equal(game.settlementAdGold(), 0);
});

test('a trial revive preserves checkpoints, pays final gold once and leaves the unassisted record intact', () => {
  const data = new Map([[META_KEY, '{"completed":5,"gold":12}']]);
  const game = start({}, { redesign: REDESIGN, campaignOnly: true, rewardedAdReady: () => true,
    storage: { read: key => data.get(key), write: (key, value) => data.set(key, value) },
  });
  game.reset('trial');
  assert.equal(game.canOfferRevive(), false);
  const s = game.state;
  s.player.iframe = 1000;
  s.t = game.bossArrival();
  game.updatePlay(STEP, idle);
  fireTestShot(game, s.boss.x, s.boss.y);
  game.updatePlay(STEP, idle);
  if (game.scene === 'levelup') game.pickCard(0);
  const record = game.meta.trialSurvival, banked = s.bankedGold;
  assert.equal(s.trialRounds, 1);
  assert.equal(game.meta.gold, 12 + banked);

  s.t = s.nextTrialBoss;
  game.updatePlay(STEP, idle);
  s.t = s.trialEntryAt;
  game.updatePlay(STEP, idle);
  if (game.scene === 'levelup') game.pickCard(0);
  lethalContact(game);
  assert.equal(game.scene, 'revive');
  game.beginRewardedAd('revive')('completed');
  assert.equal(s.bankedGold, banked);
  assert.equal(s.player.hp, Math.ceil(s.player.maxHp * 0.5));
  assert.equal(s.player.iframe, 3);
  game.continueRevivedRun();
  for (const boss of [...s.trialBossGroup]) {
    fireTestShot(game, boss.x, boss.y);
    game.updatePlay(STEP, idle);
    if (game.scene === 'levelup') game.pickCard(0);
  }
  assert.equal(s.trialRounds, 2);
  assert(game.meta.gold > 12 + banked);
  game.scene = 'pause';
  game.settleTrial();
  game.settleTrial();
  const saved = JSON.parse(data.get(META_KEY));
  assert.equal(saved.gold, 12 + s.goldEarned);
  assert.equal(saved.runs, 1);
  assert.equal(saved.trialSurvival, record);
  assert.deepEqual([saved.trialRoundRecord, saved.trialBossRecord], [1, 1]);
  assert.equal(game.settlementAdGold(), 0);
});

test('settlement rewards add capped gold once and share persistent day and cooldown limits', t => {
  let now = Date.UTC(2026, 11, 10, 9);
  t.mock.method(Date, 'now', () => now);
  const data = new Map([[META_KEY, '{"unlocked":1,"cur":1,"runs":1}']]);
  const options = { redesign: REDESIGN, rewardedAdReady: () => true,
    storage: { read: key => data.get(key), write: (key, value) => data.set(key, value) },
  };
  function win() {
    const game = start({}, options);
    game.state.t = game.bossArrival();
    game.updatePlay(STEP, idle);
    fireTestShot(game, game.state.boss.x, game.state.boss.y);
    game.updatePlay(STEP, idle);
    assert.equal(game.scene, 'results');
    return game;
  }
  for (let view = 1; view <= 3; view++) {
    const game = win();
    const balance = game.meta.gold;
    assert.equal(game.settlementAdGold(), 40);
    const reward = game.beginRewardedAd('settlement');
    reward('completed');
    reward('completed');
    assert.equal(game.meta.gold, balance + 40);
    assert.equal(game.meta.rewardedAdCount, view);
    assert.equal(game.state.adGold, 40);
    assert.equal(win().settlementAdGold(), 0);
    now += 5 * 60 * 1000;
  }
  assert.equal(win().settlementAdGold(), 0);
  const chapter = start({}, options);
  chapter.state.t = 100;
  lethalContact(chapter);
  assert.equal(chapter.scene, 'over');
  now = Date.UTC(2026, 11, 10, 16);
  assert.equal(win().settlementAdGold(), 40);
});

test('a transient read failure protects the original save until a successful retry', () => {
  const original = '{"gold":120,"unlocked":4,"completed":5}';
  const data = new Map([[META_KEY, original]]);
  let failRead = true;
  const storage = {
    read(key) { if (failRead) throw new Error('read failure'); return data.get(key); },
    write(key, value) { data.set(key, value); },
  };
  const game = start({}, { redesign: REDESIGN, storage });
  assert.equal(game.saveStatus, 'read');
  assert.equal(game.updateMeta(progress => { progress.sensitivity = 4; }), false);
  assert.equal(data.get(META_KEY), original);
  failRead = false;
  game.retrySave();
  assert.equal(game.saveStatus, '');
  game.updateMeta(progress => { progress.sensitivity = 4; });
  assert.equal(game.meta.gold, 120);
  assert.equal(game.meta.completed, 5);
  assert.equal(JSON.parse(data.get(META_KEY)).sensitivity, 4);
});

test('a purchase stays pending on write failure and the same retry cannot charge twice', () => {
  const data = new Map([[META_KEY, '{"gold":100}']]);
  let failure = 'before';
  const storage = {
    read: key => data.get(key),
    write(key, value) {
      if (key === META_KEY && failure === 'before') throw new Error('write failure');
      data.set(key, value);
      if (key === META_KEY && failure === 'after') throw new Error('missing acknowledgement');
    },
  };
  const game = start({}, { storage });
  game.buy('hp');
  assert.equal(game.saveStatus, 'write');
  assert.equal(game.meta.gold, 100);
  assert.equal(game.meta.hp, 0);
  assert.equal(game.events.filter(event => event.type === 'buy').length, 0);
  failure = 'after';
  game.retrySave();
  assert.equal(game.saveStatus, 'write');
  assert.equal(JSON.parse(data.get(META_KEY)).gold, 85);
  failure = '';
  game.retrySave();
  game.retrySave();
  assert.equal(game.meta.gold, 85);
  assert.equal(game.meta.hp, 1);
  assert.equal(game.events.filter(event => event.type === 'buy').length, 1);
});

test('valid backup protects progress when the primary JSON is corrupt', () => {
  const backup = '{"gold":80,"completed":5,"muted":1}';
  const data = new Map([[META_KEY, '{broken'], [`${META_KEY}-backup`, backup]]);
  const storage = { read: key => data.get(key), write: (key, value) => { data.set(key, value); } };
  const game = start({}, { redesign: REDESIGN, storage });
  assert.equal(game.meta.gold, 80);
  assert.equal(game.meta.muted, 1);
  game.buy('speed');
  assert.equal(data.get(`${META_KEY}-backup`), backup);
  assert.equal(start({}, { redesign: REDESIGN, storage }).meta.speed, 1);
  data.set(META_KEY, '{broken');
  data.set(`${META_KEY}-backup`, '[]');
  const locked = start({}, { redesign: REDESIGN, storage });
  assert.equal(locked.saveStatus, 'read');
  locked.buy('hp');
  assert.equal(data.get(META_KEY), '{broken');
});

test('the same store rebases purchases from two loaded instances before writing', () => {
  const data = new Map([[META_KEY, '{"gold":100}']]);
  const storage = { read: key => data.get(key), write: (key, value) => { data.set(key, value); } };
  const a = start({}, { storage }), b = start({}, { storage });
  a.buy('hp');
  b.buy('speed');
  assert.deepEqual([b.meta.hp, b.meta.speed, b.meta.gold], [1, 1, 70]);
});

function killJelly(game, id) {
  game.state.enemies.push({
    id, kind: 'jelly', x: 350, y: 0, hp: 10, r: 26, speed: 0, kx: 0, ky: 0,
    wob: 0, flash: 0, fishCd: 0, dead: false,
  });
  fireTestShot(game, 350, 0);
  game.updatePlay(STEP, idle);
}

function offerUpgrade(game) {
  game.state.player.xp = game.state.player.need;
  game.state.nextLevelAt = 0;
  game.updatePlay(STEP, idle);
  assert.equal(game.scene, 'levelup');
}

test('a reroll preserves the pinned card and evolution and cannot repeat in the same offer', () => {
  const game = start({}, { redesign: REDESIGN });
  const s = game.state;
  s.opened = true;
  s.player.lvl = 4;
  s.weapons = { star: 4, boots: 1 };
  offerUpgrade(game);
  assert.equal(s.cards[0], 'meteor');
  const before = s.cards.slice();
  game.toggleCardPin(1);
  assert.equal(game.rerollCards(), true);
  assert.deepEqual(s.cards.slice(0, 2), before.slice(0, 2));
  assert(!before.includes(s.cards[2]));
  assert.equal(s.rerolls, 1);
  assert.equal(game.rerollCards(), false);
  game.pickCard(0);
  offerUpgrade(game);
  assert.equal(game.rerollCards(), true);
  assert.equal(s.rerolls, 0);
  game.pickCard(0);
  offerUpgrade(game);
  assert.equal(game.rerollCards(), false);
});

test('saving a pick lets the next experience upgrade award two distinct cards', () => {
  const game = start({}, { redesign: REDESIGN });
  const s = game.state;
  s.opened = true;
  offerUpgrade(game);
  s.cards[0] = 'save-pick';
  game.pickCard(0);
  assert.deepEqual(s.weapons, { star: 1 });
  offerUpgrade(game);
  const [first, second] = s.cards;
  assert.equal(s.picksLeft, 2);
  game.pickCard(0);
  assert.equal(game.scene, 'levelup');
  assert.equal(s.picksLeft, 1);
  assert(!s.cards.includes(first));
  assert.equal(game.rerollCards(), false);
  game.pickCard(0);
  assert.equal(game.scene, 'play');
  assert.equal(s.pendingLv, 0);
  assert(s.weapons[first] && s.weapons[second]);
  offerUpgrade(game);
  assert.equal(s.picksLeft, 1);
});

test('frost claw slows ordinary enemies and applies its per-target cooldown', () => {
  const game = start({}, { redesign: REDESIGN });
  const s = game.state;
  s.opened = true;
  s.weapons.claw = 1;
  s.frostClaw = true;
  const enemy = { id: 1, kind: 'jelly', x: 150, y: 0, hp: 500, r: 20, speed: 100, kx: 0, ky: 0, wob: 0 };
  s.enemies.push(enemy);
  s.clawWind = { angle: 0, left: 0 };
  game.updatePlay(STEP, idle);
  const until = enemy.frostUntil;
  assert.equal(until, s.t + REDESIGN.frost.duration);
  enemy.kx = 0;
  const before = enemy.x;
  s.clawWind = { angle: 0, left: 0 };
  game.updatePlay(STEP, idle);
  assert(Math.abs(before - enemy.x - 100 * REDESIGN.frost.speed * STEP) < 1e-6);
  assert.equal(enemy.frostUntil, until);
});

test('trial starts with an active horde and only advances after clearing a full boss group', () => {
  let saved = '{"cur":3,"unlocked":4,"completed":4,"trialWave":15,"trialBest":282}';
  const options = { redesign: REDESIGN, campaignOnly: true, storage: { read: () => saved, write: (_, value) => { saved = value; } } };
  const game = start({}, options);
  assert.equal(game.trialUnlocked(), false);
  game.reset('trial');
  assert.equal(game.state.trial, false);
  game.updateMeta(progress => { progress.completed = 5; });
  game.reset('trial');
  const s = game.state;
  assert.equal(s.trial, true);
  assert.equal(game.hasNextChapter, false);
  game.updatePlay(STEP, idle);
  assert.equal(s.enemies.length, REDESIGN.trial.openingCount);
  for (let frame = 0; frame < 60; frame++) game.updatePlay(STEP, idle);
  assert(s.enemies.length > REDESIGN.trial.openingCount);
  s.t = REDESIGN.trial.arrival;
  s.player.iframe = 900;
  game.updatePlay(STEP, idle);
  const firstHp = s.boss.maxHp;
  s.weapons.star = 5;
  s.player.x = s.boss.x;
  s.player.y = s.boss.y;
  fireTestShot(game, s.boss.x, s.boss.y);
  game.updatePlay(STEP, idle);
  if (game.scene === 'levelup') game.pickCard(0);
  assert.equal(game.scene, 'play');
  assert.equal(s.boss, null);
  assert.equal(s.trialBosses, 1);
  assert.equal(s.weapons.star, 5);
  const firstCheckpoint = start({}, options).meta;
  assert(firstCheckpoint.gold > 0);
  assert.equal(firstCheckpoint.trialBossRecord, 1);
  assert.equal(firstCheckpoint.trialRoundRecord, 1);
  assert.equal(firstCheckpoint.runs, 0);
  s.t = s.nextTrialBoss;
  game.updatePlay(STEP, idle);
  assert.equal(s.trialBossPending, 2);
  s.t = s.trialEntryAt;
  game.updatePlay(STEP, idle);
  assert.equal(s.trialBossGroup.length, 2);
  assert(s.trialBossGroup.reduce((hp, boss) => hp + boss.maxHp, 0) > firstHp);
  if (game.scene === 'levelup') game.pickCard(0);
  assert.equal(game.scene, 'play');
  const [melee, ranged] = s.trialBossGroup;
  assert.equal(melee.ai.role, 'melee');
  assert.equal(ranged.ai.role, 'ranged');
  melee.x = s.player.x - 270; melee.y = s.player.y;
  ranged.x = s.player.x + 350; ranged.y = s.player.y;
  for (const boss of s.trialBossGroup) Object.assign(boss.ai, { mode: 'ready', entryUntil: 0 });
  game.updatePlay(STEP, idle);
  assert.equal(melee.ai.mode, 'wind');
  assert.equal(ranged.ai.mode, 'special');
  assert.equal(s.bossAttacks[0].kind, 'cake');
  for (const boss of [...s.trialBossGroup]) {
    fireTestShot(game, boss.x, boss.y);
    game.updatePlay(STEP, idle);
    if (game.scene === 'levelup') game.pickCard(0);
    if (s.trialBosses === 2) assert.equal(s.trialRounds, 1);
  }
  assert.equal(s.trialBosses, 3);
  assert.equal(s.trialRounds, 2);
  assert.equal(s.bossAttacks.length, 0);
  const secondCheckpoint = start({}, options).meta;
  assert(secondCheckpoint.gold > firstCheckpoint.gold);
  assert.equal(secondCheckpoint.trialBossRecord, 3);
  s.t = s.nextTrialBoss;
  game.updatePlay(STEP, idle);
  assert.equal(s.trialBossPending, 4);
  game.scene = 'pause';
  game.settleTrial();
  assert.equal(game.scene, 'results');
  const gold = game.meta.gold;
  game.settleTrial();
  assert.equal(game.meta.gold, gold);
  assert.equal(gold, s.goldEarned);
  const reloaded = start({}, options);
  assert.equal(reloaded.meta.trialBossRecord, 3);
  assert.equal(reloaded.meta.trialRoundRecord, 2);
  assert(reloaded.meta.trialSurvival > REDESIGN.trial.arrival);
  assert.equal(reloaded.meta.trialWave, 15);
  assert.equal(reloaded.meta.trialBest, 282);
  assert.equal(reloaded.meta.cur, 3);
  assert.equal(reloaded.meta.best, 0);
});

test('the trial boost expires on the ground and accelerates weapon cooldown after pickup', () => {
  const redesign = { ...REDESIGN, boost: { ...REDESIGN.boost, chance: 1 } };
  const game = start({}, { redesign, storage: { read: () => '{"completed":5}', write() {} } });
  game.reset('trial');
  const s = game.state;
  s.opened = true;
  s.t = 25;
  killJelly(game, 10);
  assert(s.boostDrop);
  s.boostDrop.life = STEP / 2;
  game.updatePlay(STEP, idle);
  assert.equal(s.boostDrop, null);
  assert.equal(s.boostUntil, 0);
  s.t = s.nextBoostAt;
  killJelly(game, 11);
  assert(s.boostDrop);
  s.player.x = s.boostDrop.x;
  s.player.y = s.boostDrop.y;
  game.updatePlay(STEP, idle);
  assert.equal(s.boostUntil, s.t + redesign.boost.duration);
  s.timers.star = 1;
  game.updatePlay(STEP, idle);
  assert.equal(s.timers.star, 1 - STEP * redesign.boost.rate);
});

test('five maxed attack skills unlock trial mastery even with level-one boots', () => {
  const redesign = { ...REDESIGN, trial: { ...REDESIGN.trial, cards: {} } };
  const game = start({}, { redesign, storage: { read: () => '{"completed":5}', write() {} } });
  game.reset('trial');
  const s = game.state;
  s.player.lvl = 31;
  s.weapons = { star: 5, fish: 5, wave: 5, claw: 5, yarn: 5, boots: 1 };
  s.evolved = s.clawEvolved = s.chainBurst = s.frostClaw = s.tacticUsed = true;
  Object.assign(s.trialPowers, Object.fromEntries(Object.keys(REDESIGN.trial.cards).map(id => [id, true])));
  offerUpgrade(game);
  assert(s.cards.includes('mastery-damage'));
  assert(s.cards.includes('mastery-rate'));
  game.pickCard(s.cards.indexOf('mastery-rate'));
  assert.equal(s.masteryRate, 1);
  s.timers.star = 1;
  game.updatePlay(STEP, idle);
  assert.equal(s.timers.star, 1 - STEP * (1 + REDESIGN.trial.masteryRate));
});

test('trial tide damages enemies and moves them toward the fish orbit', () => {
  const game = start({}, { redesign: REDESIGN, storage: { read: () => '{"completed":5}', write() {} } });
  game.reset('trial');
  const s = game.state;
  s.opened = true;
  s.weapons.fish = s.weapons.wave = 1;
  s.trialPowers.tide = true;
  const enemy = { id: 1, kind: 'jelly', x: 150, y: 0, hp: 500, r: 20, speed: 0, kx: 0, ky: 0, wob: 0, fishCd: 1 };
  s.enemies.push(enemy);
  s.rings.push({ x: 0, y: 0, r: 145, max: 220, dmg: 13, hit: new Set() });
  game.updatePlay(STEP, idle);
  assert(enemy.kx < 0);
  assert(s.damage.fish > 0);
  assert(s.damage.wave > 0);
});

test('trial forms swap automatically at boss transitions and carry over giant growth', () => {
  const game = start({}, { redesign: REDESIGN, storage: { read: () => '{"completed":5}', write() {} } });
  game.reset('trial');
  const s = game.state;
  s.opened = true;
  s.kills = 100;
  offerUpgrade(game);
  s.cards[0] = 'giant';
  game.pickCard(0);
  assert.equal(s.giantAt, 160);
  s.weapons.fish = 3;
  assert.equal(s.player.size, 1);
  s.kills = 159;
  killJelly(game, 18);
  assert.equal(s.giantSteps, 1);
  assert.equal(s.player.size, 1);
  offerUpgrade(game);
  s.cards[0] = 'tiny';
  const reach = () => { const fish = game.fishPositions()[0]; return Math.hypot(fish.x - s.player.x, fish.y - s.player.y); };
  const normal = reach();
  game.pickCard(0);
  assert.equal(s.player.size, 0.68);
  const reduced = reach();
  assert(reduced < normal);
  s.t = s.nextTrialBoss;
  s.player.iframe = 900;
  game.updatePlay(STEP, idle);
  assert.equal(s.trialForm, 'giant');
  assert.equal(s.player.size, 1.12 + 0.17);
  assert(reach() > normal);
  fireTestShot(game, s.boss.x, s.boss.y);
  game.updatePlay(STEP, idle);
  assert.equal(s.trialForm, 'tiny');
  assert(Math.abs(reach() - reduced) < 1e-8);
});

test('trial round quotas double and batches respect the active boss budget', () => {
  const redesign = { ...REDESIGN, trial: { ...REDESIGN.trial, spawnStart: 0, spawnMax: 0 } };
  const game = start({}, { redesign, storage: { read: () => '{"completed":5}', write() {} } });
  game.reset('trial');
  const s = game.state;
  assert.deepEqual(Array.from({ length: 7 }, (_, i) => { s.trialRounds = i; return game.trialGroupSize(); }), [1, 2, 4, 8, 16, 32, 64]);
  s.trialRounds = 5;
  s.trialPowers.giant = true;
  s.giantSteps = 0;
  s.opened = true;
  s.nextTrialElite = Infinity;
  s.player.iframe = 600;
  s.t = s.nextTrialBoss;
  game.updatePlay(STEP, { x: 1, y: 0 });
  assert.equal(s.trialBossPending, 32);
  assert.equal(s.trialBossGroup.length, 0);
  let cleared = 0;
  while (cleared < 32) {
    if (cleared === 0) s.t = s.trialEntryAt;
    game.updatePlay(STEP, idle);
    const batch = Math.min(32 - cleared, redesign.trial.bossActiveLimit);
    assert.equal(s.trialBossGroup.length, batch);
    assert.equal(s.trialEntryAngles.length, 3);
    assert(s.trialBossGroup.some(boss => boss.x < s.player.x - 350));
    assert(s.trialBossGroup.some(boss => boss.y > s.player.y + 350));
    assert(s.trialBossGroup.some(boss => boss.y < s.player.y - 350));
    assert(s.trialBossGroup.every(boss => boss.x - s.player.x < 0.5 * Math.hypot(boss.x - s.player.x, boss.y - s.player.y)));
    for (const boss of s.trialBossGroup) fireTestShot(game, boss.x, boss.y);
    game.updatePlay(STEP, idle);
    if (game.scene === 'levelup') game.pickCard(0);
    cleared += batch;
    assert.equal(s.trialBosses, cleared);
    if (cleared < 32) {
      assert.equal(s.trialBossPending, 32 - cleared);
      assert.equal(s.trialRounds, 5);
      assert.equal(s.trialForm, 'giant');
    }
  }
  assert.equal(s.trialRounds, 6);
  assert.equal(s.trialBossPending, 0);
  assert.equal(s.trialForm, 'normal');
});

test('trial bosses have double health, catch up from range, and warn before each low-health rush', () => {
  const redesign = { ...REDESIGN, trial: { ...REDESIGN.trial, spawnStart: 0, spawnMax: 0 } };
  const game = start({}, { redesign, storage: { read: () => '{"completed":5}', write() {} } });
  game.reset('trial');
  const s = game.state, spec = redesign.trial.bossCombat;
  s.opened = true;
  s.nextTrialElite = Infinity;
  s.t = s.nextTrialBoss;
  s.player.iframe = 900;
  s.timers.star = 900;
  game.updatePlay(STEP, idle);
  const boss = s.boss;
  assert.equal(boss.maxHp, redesign.bossHealth * redesign.trial.boss * 2);
  assert.equal(boss.dmg, spec.contactDamage);
  boss.y = -500;
  game.updatePlay(STEP, idle);
  assert(boss.y > -500 + 250 * STEP);

  boss.hp = boss.maxHp * 0.19;
  boss.ai.attackIndex = 1;
  boss.ai.mode = 'ready';
  let warnings = 0, charges = 0, last = boss.ai.mode;
  for (let frame = 0; frame < 300 && boss.ai.mode !== 'rest'; frame++) {
    game.updatePlay(STEP, idle);
    const mode = boss.ai.mode;
    if (mode === 'wind' && last !== mode) warnings++;
    if (mode === 'dash' && last !== mode) charges++;
    last = mode;
  }
  assert.equal(warnings, 3);
  assert.equal(charges, 3);
  assert.equal(boss.ai.mode, 'rest');
  assert.equal(game.bossWarningLength(), spec.chargeSpeed * spec.chargeTime);

  Object.assign(boss, { x: -110, y: 0 });
  Object.assign(boss.ai, { mode: 'dash', t: spec.chargeTime - STEP / 2, dx: 1, dy: 0 });
  s.player.iframe = 0;
  game.updatePlay(STEP, idle);
  assert.equal(s.player.hp, s.player.maxHp - spec.chargeDamage);
});

test('all five trial boss attacks warn first and damage only inside their own area', () => {
  const redesign = { ...REDESIGN, trial: { ...REDESIGN.trial, spawnStart: 0, spawnMax: 0 } };
  const setup = (index, range) => {
    const game = start({}, { redesign, storage: { read: () => '{"completed":5}', write() {} } });
    game.reset('trial');
    const s = game.state;
    s.opened = true;
    s.nextTrialElite = Infinity;
    s.player.x = range;
    s.t = s.nextTrialBoss;
    s.timers.star = 900;
    game.updatePlay(STEP, idle);
    Object.assign(s.boss, { x: 0, y: 0 });
    s.boss.ai.mode = 'ready';
    s.boss.ai.summon = -100;
    s.boss.ai.attackIndex = index;
    game.updatePlay(STEP, idle);
    return game;
  };
  const scenarios = [[0, 'cake', 175], [2, 'fan', 225], [3, 'slam', 150], [4, 'ring', 230], [5, 'syrup', 230]];
  for (const [index, kind, range] of scenarios) {
    const game = setup(index, range);
    const s = game.state, hp = s.player.hp;
    assert.equal(s.bossAttacks[0].kind, kind);
    assert(s.bossAttacks[0].fireAt > s.t);
    assert.equal(s.player.hp, hp);
    while (s.bossAttacks.length) game.updatePlay(STEP, idle);
    assert.equal(s.player.hp, hp - redesign.bossAttacks[kind].damage);
    assert.equal(s.boss.ai.mode, 'rest');

    const dodge = setup(index, range);
    const dodged = dodge.state;
    if (kind === 'ring') { dodged.player.x = 0; dodged.player.y = range; }
    else dodged.player.y = 500;
    while (dodged.bossAttacks.length) dodge.updatePlay(STEP, idle);
    assert.equal(dodged.player.hp, dodged.player.maxHp);
  }
});

test('ranged bosses close large gaps and lock in a predicted cake landing spot', () => {
  const redesign = { ...REDESIGN, trial: { ...REDESIGN.trial, spawnStart: 0, spawnMax: 0 } };
  const game = start({}, { redesign, storage: { read: () => '{"completed":5}', write() {} } });
  game.reset('trial');
  const s = game.state;
  s.opened = true;
  s.nextTrialElite = Infinity;
  s.trialRounds = 1;
  s.t = s.nextTrialBoss;
  game.updatePlay(STEP, idle);
  s.t = s.trialEntryAt;
  game.updatePlay(STEP, idle);
  const boss = s.trialBossGroup.find(boss => boss.ai.role === 'ranged');
  Object.assign(boss, { x: -650, y: 0 });
  Object.assign(boss.ai, { mode: 'ready', entryUntil: 0 });
  game.updatePlay(STEP, idle);
  assert.equal(boss.ai.mode, 'walk');
  assert.equal(s.bossAttacks.length, 0);
  game.updatePlay(STEP, idle);
  assert(boss.x > -650);
  boss.x = -330;
  boss.ai.mode = 'ready';
  game.updatePlay(STEP, { x: 1, y: 0 });
  const cast = s.bossAttacks[0];
  assert.equal(cast.boss, boss);
  assert(cast.x > s.player.x + 50);
  const target = cast.x;
  game.updatePlay(STEP, { x: -1, y: 0 });
  assert.equal(cast.x, target);
});

test('trial boss rounds trim existing effects and separate overlapping boss bodies', () => {
  const redesign = { ...REDESIGN, trial: { ...REDESIGN.trial, spawnStart: 0, spawnMax: 0 } };
  const game = start({}, { redesign, storage: { read: () => '{"completed":5}', write() {} } });
  game.reset('trial');
  const s = game.state;
  s.opened = true;
  s.nextTrialElite = Infinity;
  s.trialRounds = 1;
  s.parts = Array.from({ length: 220 }, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 1, rot: 0 }));
  s.t = s.nextTrialBoss;
  game.updatePlay(STEP, idle);
  assert.equal(s.parts.length, 155);
  s.t = s.trialEntryAt;
  game.updatePlay(STEP, idle);
  const [melee, ranged] = s.trialBossGroup;
  for (const boss of [melee, ranged]) {
    Object.assign(boss, { x: 275, y: 0 });
    Object.assign(boss.ai, { mode: 'rest', t: 0, entryUntil: 0 });
  }
  game.updatePlay(STEP, idle);
  assert(melee.x < ranged.x);
  assert(ranged.x - melee.x > 3);
});

test('the level-45 trial hand keeps two lasting upgrades even with an active boost and level-one boots', () => {
  const game = start({}, { redesign: REDESIGN, storage: { read: () => '{"completed":5}', write() {} } });
  game.reset('trial');
  const s = game.state;
  s.player.lvl = 44;
  s.weapons = { star: 5, fish: 5, wave: 5, claw: 5, yarn: 5, boots: 1 };
  s.evolved = s.clawEvolved = s.chainBurst = s.frostClaw = s.tacticUsed = true;
  for (const [id, info] of Object.entries(REDESIGN.trial.cards)) if (!info.repeat) s.trialPowers[id] = true;
  s.boostUntil = 7;
  offerUpgrade(game);
  const wasLasting = id => id.startsWith('mastery-') || id.endsWith('-focus');
  assert(s.cards.filter(wasLasting).length >= 2);
  assert(!s.cards.includes('surge'));
  const available = s.cards.findIndex(id => id.endsWith('-focus'));
  assert(available >= 0);
  const picked = s.cards[available];
  game.pickCard(available);
  assert.equal(s.trialPowers[picked], 1);
});

test('redesigned stars keep their central long-range shot when the meteor volley is ready', () => {
  const game = start({}, { redesign: REDESIGN });
  const { state } = game;
  state.opened = true;
  state.weapons.star = 4;
  state.evolved = true;
  state.timers.star = 0;
  state.enemies.push({ id: 1, kind: 'jelly', x: 500, y: 0, hp: 100, r: 26, speed: 0, kx: 0, ky: 0, wob: 0, flash: 0, fishCd: 0 });
  game.updatePlay(STEP, idle);
  assert.equal(state.meteorAt, 0);
  assert.equal(state.shots.length, 2);
  assert.equal(state.shots[0].vy, 0);
  assert(state.shots.every(shot => !shot.followsPlayer));
});

test('chapters three through five each offer one formation card without spending experience', () => {
  for (const [cur, t] of [[2, 97], [3, 107], [4, 125]]) {
    const game = start({}, {
      redesign: REDESIGN, campaignOnly: true,
      storage: { read: () => JSON.stringify({ unlocked: cur, cur }), write() {} },
    });
    const { state } = game;
    state.t = t;
    state.player.lvl = 6;
    state.player.xp = 3;
    state.weapons = { star: 4, boots: 1 };
    game.updatePlay(STEP, idle);
    assert.equal(game.scene, 'levelup');
    assert.equal(state.formationChoice, true);
    assert.equal(state.cards[0], 'meteor');
    game.pickCard(0);
    assert.equal(state.player.lvl, 6);
    assert.equal(state.player.xp, 3);
    assert.equal(state.pendingLv, 0);
    assert.equal(state.evolved, true);
    state.t += 5;
    game.updatePlay(STEP, idle);
    assert.equal(game.scene, 'play');
    assert.equal(game.events.filter(event => event.type === 'formation').length, 1);
  }
});

test('a later campaign chapter leaves the trial gate and trial map at Rainbow Castle', () => {
  const chapters = [...CHAPTERS, { ...CHAPTERS[0], id: 'bonus-stage' }];
  let completed = 4;
  const game = start({}, {
    CHAPTERS: chapters, redesign: REDESIGN, campaignOnly: true,
    storage: { read: () => JSON.stringify({ cur: 4, unlocked: 4, completed }), write() {} },
  });
  game.reset('trial');
  assert.equal(game.state.trial, false);
  completed++;
  game.refreshMeta();
  game.reset('trial');
  assert.equal(game.meta.unlocked, 5);
  assert.equal(game.trialUnlocked(), true);
  assert.equal(chapters[game.state.chapter].id, REDESIGN.trial.chapterId);
});

test('each campaign boss opens with a distinct attack that warns before it hits', () => {
  for (const [cur, kind] of ['charge', 'cake', 'fan', 'syrup', 'ring'].entries()) {
    const mission = REDESIGN.chapters[cur];
    const game = start({}, {
      redesign: REDESIGN, campaignOnly: true,
      storage: { read: () => JSON.stringify({ unlocked: cur, cur }), write() {} },
    });
    const { state } = game;
    state.t = game.bossArrival();
    state.opened = true;
    state.waveIndex = mission.waves.length;
    state.timers.star = 999;
    game.updatePlay(STEP, idle);
    const { boss, player } = state;
    boss.x = -225;
    boss.y = 0;
    boss.ai.t = mission.bossPattern.pursue;
    game.updatePlay(STEP, idle);
    assert.equal(game.events.find(event => event.type === 'boss-attack')?.kind, kind);
    assert.equal(player.hp, player.maxHp);
    assert.equal(boss.ai.mode, kind === 'charge' ? 'wind' : 'special');
    for (let i = 0; i < 180 && boss.ai.mode !== 'rest'; i++) game.updatePlay(STEP, idle);
    const baseDamage = kind === 'charge' ? 48 : REDESIGN.bossAttacks[kind].damage;
    assert.equal(player.hp, player.maxHp - Math.round(baseDamage * mission.bossPattern.damage), kind);
    assert.equal(boss.ai.mode, 'rest');
    const hp = boss.hp;
    state.shots.push({ x: boss.x, y: boss.y, vx: 0, vy: 0, dmg: 100, pierce: 0, life: 1, hit: new Set(), size: 10, rot: 0 });
    game.updatePlay(STEP, idle);
    assert.equal(boss.hp, hp - 125);
  }
});

test('the first two chapters reward only one elite boost per run', () => {
  for (const cur of [0, 1]) {
    const mission = REDESIGN.chapters[cur];
    const game = start({}, {
      redesign: REDESIGN, campaignOnly: true,
      storage: { read: () => JSON.stringify({ unlocked: cur, cur }), write() {} },
    });
    const { state } = game;
    state.opened = true;
    state.waveIndex = mission.waves.findIndex(wave => wave.elite);
    state.t = mission.waves[state.waveIndex].at;
    game.updatePlay(STEP, idle);
    state.t = state.forecast.ends;
    game.updatePlay(STEP, idle);
    for (const elite of state.enemies) {
      elite.x = state.player.x + 110;
      elite.y = state.player.y;
      elite.speed = 0;
    }
    assert.equal(state.enemies.length, 2);
    fireTestShot(game, state.enemies[0].x);
    game.updatePlay(STEP, idle);
    assert.equal(game.events.filter(event => event.type === 'boost-drop').length, 1);
    for (let i = 0; i < 60 && state.boostDrop; i++) game.updatePlay(STEP, idle);
    assert(state.boostUntil > state.t);
    fireTestShot(game, state.enemies[0].x);
    game.updatePlay(STEP, idle);
    assert.equal(game.events.filter(event => event.type === 'boost-drop').length, 1);
  }
});

test('fish and wave guarantee a campaign tide card from chapter three onward', () => {
  for (const cur of [1, 2, 3, 4]) {
    const game = start({}, {
      redesign: REDESIGN, campaignOnly: true,
      storage: { read: () => JSON.stringify({ unlocked: cur, cur }), write() {} },
    });
    const { state } = game;
    state.weapons = { star: 1, fish: 1, wave: 1 };
    state.player.lvl = REDESIGN.campaignTide.level - 1;
    state.player.xp = state.player.need;
    game.updatePlay(STEP, idle);
    assert.equal(game.scene, 'levelup');
    const tide = state.cards.indexOf('tide');
    assert.equal(tide >= 0, cur >= 2);
    if (tide >= 0) {
      game.pickCard(tide);
      assert.equal(state.tide, true);
      assert.equal(state.trial, false);
    }
  }
});

test('a shockwave triggers a linked yarn bomb once at its marked radius', () => {
  const game = start({}, { redesign: REDESIGN });
  const { state } = game;
  state.opened = true;
  state.chainBurst = true;
  state.bombs.push({ tx: 30, ty: 0, x0: 0, y0: 0, t: 0.15, dur: 0.32, r: 106, dmg: 28 });
  state.rings.push({ x: 0, y: 0, r: 13, max: 220, dmg: 13, hit: new Set() });
  game.updatePlay(STEP, idle);
  assert.equal(state.bombs.length, 0);
  const blast = state.rings.find(ring => ring.blast);
  assert.equal(blast.r, 106);
  assert.equal(blast.linked, true);
  game.updatePlay(STEP, idle);
  assert.equal(blast.r, 106);
  assert.equal(game.events.filter(event => event.type === 'chain-burst').length, 1);
});

test('the redesigned star evolution alternates radial and aimed volleys', () => {
  const game = start({}, { redesign: REDESIGN });
  const s = game.state;
  s.weapons.star = 4;
  s.weapons.boots = 1;
  s.evolved = true;
  s.timers.star = 0;

  game.updatePlay(STEP, idle);
  assert.equal(s.shots.filter(shot => shot.followsPlayer).length, 6);
  assert(s.meteorAt > s.t);
  s.shots.length = 0;
  s.timers.star = 0;

  game.updatePlay(STEP, idle);
  assert.equal(s.shots.length, 2);
  assert(s.shots.every(shot => !shot.followsPlayer));
});

test('the redesigned campaign carries forward old progress and unlocks its first outfit', () => {
  let saved = JSON.stringify({ cur: 1, unlocked: 1, gold: 39, sensitivity: 4 });
  const game = start({}, {
    redesign: REDESIGN, campaignOnly: true,
    storage: { read: () => saved, write: (_, value) => { saved = value; } },
  });
  assert.equal(game.meta.completed, 1);
  assert.equal(game.state.chapter, 1);
  assert.equal(game.meta.gold, 39);
  assert.equal(game.meta.sensitivity, 4);
  assert.equal(game.meta.skin, 0);

  game.state.t = game.bossArrival();
  game.updatePlay(STEP, idle);
  fireTestShot(game, game.state.boss.x, game.state.boss.y);
  game.updatePlay(STEP, idle);

  assert.equal(game.scene, 'results');
  const result = JSON.parse(saved);
  assert.equal(result.completed, 2);
  assert.equal(result.unlocked, 2);
  assert.equal(result.version, 2);
});

test('evolved star volleys stay centered when the cat sprints and changes direction', () => {
  const game = start();
  const { state } = game;
  state.weapons.star = 5;
  state.weapons.boots = 5;
  state.evolved = true;
  state.timers.star = 0;
  fireTestShot(game, -500, 0);

  for (const movement of [{ x: 1, y: 0 }, { x: 0, y: -1 }, { x: -1, y: 0 }, idle]) {
    game.updatePlay(STEP, movement);
    const stars = state.shots.filter(shot => shot.followsPlayer);
    assert.equal(stars.length, 10);
    const sum = stars.reduce((pos, shot) => ({ x: pos.x + shot.x, y: pos.y + shot.y }), idle);
    assert(Math.abs(sum.x / stars.length - state.player.x) < 0.02);
    assert(Math.abs(sum.y / stars.length - state.player.y) < 0.02);
    assert.equal(state.shots[0].x, -500);
  }
});

test('dragging out the Boss fight ends in defeat and adds no farming coins', () => {
  const game = start({ boss_time: 20, boss_timeout: 2 });
  game.state.t = 20;
  game.state.kills = 26;
  game.state.timers.star = 1000;
  game.updatePlay(STEP, idle);
  assert.equal(game.state.boss.kind, 'boss');
  assert.equal(game.state.killsAtBoss, 26);

  game.state.kills += 100;
  game.state.t = game.state.bossEndsAt - STEP / 2;
  game.updatePlay(STEP, idle);
  assert.equal(game.scene, 'over');
  assert.equal(game.state.gained, '超时未击败大魔王');
  assert.equal(game.meta.gold, 4);
});

test('defeating the Boss on the last step still pays the Boss bonus', () => {
  const clips = [];
  const game = start({ boss_time: 20, boss_timeout: 2 }, { playEffect: name => clips.push(name) });
  game.state.t = 20;
  game.updatePlay(STEP, idle);
  const boss = game.state.boss;
  game.state.t = game.state.bossEndsAt - STEP / 2;
  fireTestShot(game, boss.x, boss.y);
  game.updatePlay(STEP, idle);
  assert.equal(game.scene, 'results');
  assert.equal(game.meta.gold, 52);
  assert.equal(clips.at(-1), 'clear');
  assert.equal(clips.filter(name => name === 'clear').length, 1);
});

test('ordinary enemies only drop healing at low health, with one heart and a cooldown', () => {
  const game = start({ heal_drop_chance: 1 });
  const { state } = game;
  state.player.hp = state.player.maxHp / 2 + 1;
  killJelly(game, 100);
  assert.equal(state.heart, null);

  state.player.hp = state.player.maxHp / 2;
  killJelly(game, 101);
  const heart = state.heart;
  assert.ok(heart);
  killJelly(game, 102);
  assert.equal(state.heart, heart);

  Object.assign(heart, { x: state.player.x, y: state.player.y });
  game.updatePlay(STEP, idle);
  assert.equal(state.player.hp, state.player.maxHp / 2 + 30);
  assert.equal(state.heart, null);
  state.player.hp = state.player.maxHp / 2;
  killJelly(game, 103);
  assert.equal(state.heart, null);
  state.t = state.nextHeartAt;
  killJelly(game, 104);
  assert.ok(state.heart);
});

test('a full field of experience candy never upgrades ordinary drops into gold candy', () => {
  const game = start();
  const { state } = game;
  for (let i = 0; i < 350; i++) state.gems.push({ x: 600, y: 0, kind: 'blue', pull: false, v: 0 });
  killJelly(game, 101);
  assert.equal(state.gems.length, 350);
  assert(state.gems.every(gem => gem.kind === 'blue'));
  assert(state.gems.some(gem => gem.x === 350));
});

test('a large experience pickup leaves the next level banked until the upgrade gap expires', () => {
  const game = start();
  const { state } = game;
  state.gems.push({ x: 0, y: 0, kind: 'gold', pull: false, v: 0 });
  state.gems.push({ x: 0, y: 0, kind: 'gold', pull: false, v: 0 });
  game.updatePlay(STEP, idle);
  assert.equal(game.scene, 'levelup');
  assert.equal(state.player.lvl, 2);
  assert.equal(state.player.xp, 38);
  game.pickCard(0);

  state.t = state.nextLevelAt - 2 * STEP;
  game.updatePlay(STEP, idle);
  assert.equal(game.scene, 'play');
  assert.equal(state.player.xp, 38);

  state.t = state.nextLevelAt;
  game.updatePlay(STEP, idle);
  assert.equal(game.scene, 'levelup');
  assert.equal(state.player.lvl, 3);
  assert.equal(state.player.xp, 13);
});

test('the mini-game campaign unlocks and saves five chapters without extending past the finale', () => {
  // Save created by the single-chapter build.
  let saved = JSON.stringify({ cur: 0, unlocked: 0, gold: 12, sensitivity: 4, runs: 1 });
  const options = {
    campaignOnly: true,
    storage: { read: () => saved, write: (_, value) => { saved = value; } },
  };
  const config = { boss_time: 20 };
  const game = start(config, options);
  const last = CHAPTERS.length - 1;
  assert.equal(last, 4);
  assert.equal(game.meta.gold, 12);
  assert.equal(game.meta.sensitivity, 4);

  for (let chapter = 0; chapter <= last; chapter++) {
    assert.equal(game.state.chapter, chapter);
    assert.equal(game.hasNextChapter, chapter < last);
    game.state.t = 20;
    game.updatePlay(STEP, idle);
    const boss = game.state.boss;
    assert.ok(boss);
    fireTestShot(game, boss.x, boss.y);
    game.updatePlay(STEP, idle);
    assert.equal(game.scene, 'results');
    assert.equal(game.meta.unlocked, Math.min(chapter + 1, last));
    if (game.hasNextChapter) {
      game.updateMeta(progress => { progress.cur = chapter + 1; });
      game.reset();
      game.scene = 'play';
    }
  }

  const reopened = start(config, options);
  assert.equal(reopened.state.chapter, last);
  assert.equal(reopened.meta.unlocked, last);
  assert.equal(reopened.meta.gold, game.meta.gold);
  assert.equal(reopened.meta.sensitivity, 4);
  assert.equal(reopened.hasNextChapter, false);

  const h5 = start(config, { storage: options.storage });
  assert.equal(h5.state.chapter, last);
  assert.equal(h5.hasNextChapter, true);
});
