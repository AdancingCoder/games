import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BOOST_LEVELS, MATERIALS, MAX_PULL, judge, rightPush, shotTimeline, simulate, starsFor } from '../src/rules.mjs';
import { LEVELS, FINAL_POOL, customPool, drawPuzzle } from '../src/puzzles.mjs';

function verifyPuzzle(puzzle) {
  const { pull, push, start, end } = puzzle.solution;
  assert.ok(end - start >= 4, puzzle.id);
  for (let angle = start; angle <= end; angle++) {
    const shot = simulate(puzzle.balls, angle, push);
    assert.ok(judge(puzzle.target, shot.height).points, `${puzzle.id} at ${angle}°`);
  }
  const shot = simulate(puzzle.balls, pull, push);
  const last = puzzle.balls.at(-1);
  assert.deepEqual(shot, simulate(puzzle.balls, pull, push));
  assert.ok(Math.abs(last.length * (1 - Math.cos(shot.peakAngle)) - shot.height) < 1e-8);
  const timeline = shotTimeline(puzzle.balls, shot);
  assert.ok(timeline.impact < timeline.launch && timeline.launch < timeline.peak && timeline.peak < timeline.settle);
}

test('六关的每道题都能通过连续拉球档位命中', () => {
  assert.equal(LEVELS.length, 6);
  for (const puzzle of [...LEVELS.slice(0, -1).flatMap(level => level.rounds), ...FINAL_POOL]) {
    verifyPuzzle(puzzle);
  }
});

test('等高靶能看出材质顺序和绳长的影响，加力题高于自然极限', () => {
  for (const level of [LEVELS[2], LEVELS[3]]) {
    const [first, second] = level.rounds;
    assert.equal(first.target.center, second.target.center);
    assert.ok(first.solution.pull > second.solution.pull);
  }
  const boosted = LEVELS[4].rounds[1];
  assert.equal(judge(boosted.target, simulate(boosted.balls, MAX_PULL).height).kind, 'low');
  const firstPush = MAX_PULL - BOOST_LEVELS[1].travel;
  assert.equal(rightPush(MAX_PULL, firstPush + 1), 0);
  assert.equal(boosted.solution.push, 1);
  assert.ok(judge(boosted.target, simulate(boosted.balls, firstPush, 1).height).points);
});

test('加力有五档，每次升档都能提高测试球列的峰值', () => {
  const { balls } = LEVELS[4].rounds[1];
  let lastHeight = simulate(balls, MAX_PULL).height;
  assert.equal(BOOST_LEVELS.length, 6);
  for (const [level, { travel }] of BOOST_LEVELS.entries()) {
    if (!level) continue;
    const angle = MAX_PULL - travel;
    assert.equal(rightPush(MAX_PULL, angle + 1), level - 1);
    assert.equal(rightPush(MAX_PULL, angle), level);
    const { height } = simulate(balls, angle, level);
    assert.ok(height > lastHeight);
    lastHeight = height;
  }
});

test('同距离的上下擦边等分，按 90 和 95 分划分星级', () => {
  const target = { center: 50, inner: 5, outer: 10 };
  for (const offset of [0, 2, 5, 7, 10, 11]) {
    assert.equal(judge(target, 50 - offset).points, judge(target, 50 + offset).points);
  }
  assert.equal(judge(target, 40).points, 85);
  assert.deepEqual([0, 85, 89, 90, 94, 95, 100].map(starsFor), [0, 1, 1, 2, 2, 3, 3]);
});
test('靶带边缘与长短拖的判定', () => {
  const target = { center: 50, inner: 5, outer: 10 };
  assert.deepEqual([39, 40, 45, 50, 55, 60, 61].map(height => judge(target, height).kind),
    ['low', 'hit', 'precise', 'precise', 'precise', 'hit', 'high']);
  assert.equal(judge(target, 50).points, 100);
  const puzzle = LEVELS[0].rounds[0];
  assert.equal(simulate(puzzle.balls, -1).height, 0);
  assert.deepEqual(simulate(puzzle.balls, 150), simulate(puzzle.balls, MAX_PULL));
  assert.equal(judge(puzzle.target, simulate(puzzle.balls, MAX_PULL).height).kind, 'high');
});

test('第六关按种子重现题目并可换题', () => {
  const puzzle = drawPuzzle(FINAL_POOL, 42);
  assert.strictEqual(puzzle, drawPuzzle(FINAL_POOL, 42));
  assert.notEqual(drawPuzzle(FINAL_POOL, 43, puzzle.id).id, puzzle.id);
  assert.deepEqual([...new Set(FINAL_POOL.map(puzzle => puzzle.balls.length))], [4, 5]);
});

test('所有合法的自选材质和球数组合都有可解题', t => {
  t.mock.method(console, 'warn', () => {});
  const names = Object.keys(MATERIALS);
  for (let mask = 1; mask < 1 << names.length; mask++) {
    const materials = names.filter((_, index) => mask & (1 << index));
    if (materials.length < 2) continue;
    for (let count = 2; count <= 5; count++) {
      const pool = customPool(materials, count);
      assert.ok(pool.length);
      for (const puzzle of pool) {
        assert.equal(puzzle.balls.length, count);
        assert.ok(puzzle.balls.every(ball => materials.includes(ball.material)));
        assert.ok(new Set(puzzle.balls.map(ball => ball.material)).size >= 2);
        verifyPuzzle(puzzle);
      }
    }
  }
  assert.deepEqual(customPool(['glass'], 2), []);
});
