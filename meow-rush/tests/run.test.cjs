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
  for (const [key, value] of Object.entries({ opening_jellies: 0, spawn_rate_start: 0, spawn_rate_end: 0, ...overrides })) {
    config[key].value = value;
  }
  return createRun({
    CONFIG: config, CHAPTERS, W, H, tone() {}, initialScene: 'play', fixedSeed: 1,
    storage: { read() {}, write() {} },
    ...options,
  });
}

function fireTestShot(game, x = 0, y = 0) {
  game.state.shots.push({ x, y, vx: 0, vy: 0, dmg: 100000, pierce: 0, life: 1, hit: new Set(), size: 10, rot: 0 });
}

test('permanent upgrade previews match the purchased values and next run', () => {
  const game = start({}, { storage: { read: () => '{"gold":80}', write() {} } });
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

  game.meta.skin = 2;
  game.saveMeta();
  const reopened = start({}, options);
  assert.equal(reopened.meta.skin, 2);
  assert.equal(reopened.meta.hat, 1);
});

function killJelly(game, id) {
  game.state.enemies.push({
    id, kind: 'jelly', x: 350, y: 0, hp: 10, r: 26, speed: 0, kx: 0, ky: 0,
    wob: 0, flash: 0, fishCd: 0, dead: false,
  });
  fireTestShot(game, 350, 0);
  game.updatePlay(STEP, idle);
}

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
      game.meta.cur = chapter + 1;
      game.saveMeta();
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
